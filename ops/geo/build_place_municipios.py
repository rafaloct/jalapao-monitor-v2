"""Gera hub/src/data/place-municipio.json: município (IBGE) de cada local ativo.

Uso (rode com python -I; os arquivos baixados ficam fora do repositório):

    python -I ops/geo/build_place_municipios.py PLACES_JSON MALHA_TO_GEOJSON NOMES_TO_JSON SAIDA_JSON \
        [GOOGLE_JSON PROPOSTAS_JSON]

GOOGLE_JSON (opcional) é a saída de google_places_lookup.py. Com ele, o ponto do Google
(nome batendo, dentro da região) substitui a coordenada do cadastro no cálculo do
município, e PROPOSTAS_JSON lista as coordenadas a corrigir no cadastro (revisão humana).

Entradas públicas:
- PLACES_JSON: GET {PB}/api/collections/places/records?perPage=500&filter=status="active"
  &fields=id,name,type,latitude,longitude  (leitura pública de `places`).
- MALHA_TO_GEOJSON: IBGE, malha municipal do Tocantins
  https://servicodados.ibge.gov.br/api/v3/malhas/estados/17?intrarregiao=municipio&formato=application/vnd.geo%2Bjson&qualidade=intermediaria
- NOMES_TO_JSON: IBGE, https://servicodados.ibge.gov.br/api/v1/localidades/estados/17/municipios

Regra:
1. Município = polígono IBGE que contém a coordenada cadastrada.
2. Coordenada repetida em 3+ locais é a "coordenada de centro de cidade" usada no
   cadastro inicial, não a posição real: o município sai com confiança "aproximada".
3. CORRECOES (abaixo) substituem o resultado quando uma base pública dá o ponto real
   ou o registro oficial do estabelecimento. Cada uma cita a fonte.
4. CONFLITOS ficam com o município do cadastro e vão marcados para revisão humana.

Sem dependências além da biblioteca padrão.
"""
import json
import math
import re
import sys
import unicodedata
from collections import Counter

# Correções com fonte pública (ponto real ou registro oficial).
CORRECOES = {
    # OSM/Nominatim: tourism=attraction "Cachoeira Buritis" em -10.7373,-47.5318.
    'Cachoeira Buritis': ('1717909', 'OpenStreetMap (Nominatim): atrativo com ponto real'),
    # Cadastur (MTur, dados abertos 4º tri 2022): "Fervedouro e Pousada Bela Vista", São Félix.
    'Pousada Bela Vista': ('1720150', 'Cadastur (dados abertos MTur, 4º tri 2022)'),
    # Ponto do Google na divisa (malha IBGE dava Mateiros, endereço dizia São Félix).
    'Cachoeira da Jalapinha': ('1720150', 'Decisão do coordenador (12/12/2026): São Félix do Tocantins'),
}

# Fontes que confirmaram o município calculado (só documentação/confiança).
CONFIRMADOS = {
    'Fervedouro Jatobá': 'OpenStreetMap (Nominatim): ponto real em São Félix do Tocantins',
    'Fervedouro Por Enquanto': 'OpenStreetMap (Nominatim): ponto real em São Félix do Tocantins',
    'Fervedouro Recanto do Salto': 'OpenStreetMap (Nominatim): nascente em Mateiros',
    'Cachoeira do Vicente': 'OpenStreetMap (Nominatim): queda d’água em Mateiros',
    'Gruta da Sussuapara': 'OpenStreetMap (Nominatim): entrada de caverna em Ponte Alta do Tocantins',
    'Fervedouro e Prainha Mumbuca': 'OpenStreetMap: Comunidade Mumbuca, Mateiros',
    'Comunidade Quilombola Rio Novo': 'OpenStreetMap: lugarejo Rio Novo, Mateiros',
    'Povoado do Prata': 'OpenStreetMap: lugarejo Prata, São Félix do Tocantins',
    'Pousada Primus': 'Cadastur 2022',
    'Pousada Aguas Do Jalapao': 'Cadastur 2022',
    'Pousada Da Praca': 'Cadastur 2022',
    'Pousada Jalapao Sunset': 'Cadastur 2022',
    'Pousada Rancho Grande': 'Cadastur 2022',
    'Hotel Sousa': 'Cadastur 2022',
    'Restaurante E Petiscaria Recanto Do Sabor': 'Cadastur 2022',
    'Recanto Das Dunas Jalapao': 'Cadastur 2022',
}

# Divergências entre bases: mantém o cadastro, marca para revisão.
CONFLITOS = {
    'Cachoeira da Jalapinha': 'Cadastro: São Félix; OSM põe o lugarejo Jalapinha em Mateiros (-10.189,-46.737).',
    'Morro do Jacurutu': 'Cadastro: Mateiros; OSM tem o lugarejo Jacurutu em Ponte Alta do Tocantins (-10.634,-47.511).',
    'Pousada E Restaurante Encanto Do Jalapao': 'Cadastro: São Félix; Cadastur 2022 registra o CNPJ em Rio Sono.',
}


def _rings(geom):
    return [geom['coordinates']] if geom['type'] == 'Polygon' else geom['coordinates']


def _in_ring(x, y, ring):
    c = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def _inside(x, y, geom):
    for poly in _rings(geom):
        if _in_ring(x, y, poly[0]) and not any(_in_ring(x, y, h) for h in poly[1:]):
            return True
    return False


STOP = {'de', 'do', 'da', 'dos', 'das', 'e', 'o', 'a', 'pousada', 'restaurante', 'hotel',
        'jalapao', 'tocantins', 'to', 'bar', 'lanchonete'}
REGIAO = {'Mateiros', 'São Félix do Tocantins', 'Ponte Alta do Tocantins', 'Novo Acordo', 'Lizarda',
          'Rio Sono', 'Santa Tereza do Tocantins', 'Rio da Conceição', 'Almas', 'Lagoa do Tocantins'}

# Mesmo lugar cadastrado duas vezes (Google Places devolve o mesmo estabelecimento).
DUPLICATAS = {
    'Fervedouro Beija-Flor': 'Mesmo lugar que "Fervedouro Beija Flor" (Mateiros); consolidar o cadastro.',
}


def _tokens(s):
    s = unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower()
    return {t for t in re.split(r'[^a-z0-9]+', s) if t and t not in STOP}


def google_match(name, entry):
    """Candidato do Google aceito só com nome batendo (>=75% dos termos) e dentro da região."""
    want = _tokens(name)
    best = None
    for c in (entry or {}).get('candidatos', []):
        if not want:
            break
        score = len(want & _tokens(c['nome'])) / len(want)
        if (score >= 0.75 and c.get('municipio') in REGIAO
                and -11.6 <= c['lat'] <= -9.0 and -48.3 <= c['lon'] <= -45.6
                and (best is None or score > best[0])):
            best = (score, c)
    return best[1] if best else None


def main(places_path, mesh_path, names_path, out_path, google_path=None, proposals_path=None):
    places = json.load(open(places_path, encoding='utf-8'))['items']
    mesh = json.load(open(mesh_path, encoding='utf-8'))
    names = {str(m['id']): m['nome'] for m in json.load(open(names_path, encoding='utf-8'))}
    google = json.load(open(google_path, encoding='utf-8')) if google_path else {}
    shared = Counter((round(p['latitude'], 3), round(p['longitude'], 3)) for p in places)

    def ibge_at(x, y):
        return next((f['properties']['codarea'] for f in mesh['features'] if _inside(x, y, f['geometry'])), None)

    out = {}
    proposals = []
    for p in sorted(places, key=lambda p: p['name']):
        x, y = p['longitude'], p['latitude']
        code = ibge_at(x, y)
        generic = shared[(round(y, 3), round(x, 3))] >= 3
        entry = {
            'nome': p['name'],
            'ibge': code,
            'municipio': names.get(code) if code else None,
            'confianca': 'aproximada' if generic else 'coordenada',
            'fonte': 'IBGE (malha municipal) sobre coordenada do cadastro',
        }
        g = google_match(p['name'], google.get(p['id']))
        conflito = CONFLITOS.get(p['name'])
        if g:
            gcode = ibge_at(g['lon'], g['lat'])
            entry.update(ibge=gcode, municipio=names.get(gcode), confianca='google_places',
                         fonte=f"IBGE (malha municipal) sobre o ponto do Google Places ('{g['nome']}')")
            if g.get('municipio') and g['municipio'] != names.get(gcode):
                conflito = (f"Ponto do Google cai em {names.get(gcode)} pela malha IBGE, mas o endereço "
                            f"do Google diz {g['municipio']} (divisa).")
            else:
                conflito = None  # Google resolveu a divergência anterior.
            dist = math.hypot((y - g['lat']) * 111, (x - g['lon']) * 111 * math.cos(math.radians(y)))
            if dist >= 0.5:
                proposals.append({'id': p['id'], 'nome': p['name'], 'tipo': p['type'],
                                  'atual': [round(y, 6), round(x, 6)], 'proposta': [g['lat'], g['lon']],
                                  'deslocamento_km': round(dist, 1), 'google_nome': g['nome'],
                                  'municipio': names.get(gcode)})
        if p['name'] in CORRECOES:
            c, fonte = CORRECOES[p['name']]
            entry.update(ibge=c, municipio=names[c], confianca='fonte_publica', fonte=fonte)
            conflito = None  # a correção registrada resolve a divergência
        elif p['name'] in CONFIRMADOS and entry['confianca'] != 'google_places':
            entry.update(confianca='fonte_publica', fonte=entry['fonte'] + '; confirmado: ' + CONFIRMADOS[p['name']])
        if conflito:
            entry.update(confianca='conflito', revisar=conflito)
        if p['name'] in DUPLICATAS:
            entry['duplicata'] = DUPLICATAS[p['name']]
        out[p['id']] = entry

    with open(out_path, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1, sort_keys=True)
        fh.write('\n')
    if proposals_path:
        proposals.sort(key=lambda r: -r['deslocamento_km'])
        with open(proposals_path, 'w', encoding='utf-8', newline='\n') as fh:
            json.dump(proposals, fh, ensure_ascii=False, indent=1)
    c = Counter(v['confianca'] for v in out.values())
    m = Counter(v['municipio'] for v in out.values())
    print(json.dumps({'locais': len(out), 'confianca': c, 'municipios': m,
                      'propostas_de_coordenada': len(proposals)}, ensure_ascii=False))


if __name__ == '__main__':
    main(*sys.argv[1:7])
