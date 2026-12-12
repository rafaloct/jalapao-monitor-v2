"""Gera hub/src/data/place-municipio.json: município (IBGE) de cada local ativo.

Uso (rode com python -I; os arquivos baixados ficam fora do repositório):

    python -I ops/geo/build_place_municipios.py PLACES_JSON MALHA_TO_GEOJSON NOMES_TO_JSON SAIDA_JSON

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
import sys
from collections import Counter

# Correções com fonte pública (ponto real ou registro oficial).
CORRECOES = {
    # OSM/Nominatim: tourism=attraction "Cachoeira Buritis" em -10.7373,-47.5318.
    'Cachoeira Buritis': ('1717909', 'OpenStreetMap (Nominatim): atrativo com ponto real'),
    # Cadastur (MTur, dados abertos 4º tri 2022): "Fervedouro e Pousada Bela Vista", São Félix.
    'Pousada Bela Vista': ('1720150', 'Cadastur (dados abertos MTur, 4º tri 2022)'),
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


def main(places_path, mesh_path, names_path, out_path):
    places = json.load(open(places_path, encoding='utf-8'))['items']
    mesh = json.load(open(mesh_path, encoding='utf-8'))
    names = {str(m['id']): m['nome'] for m in json.load(open(names_path, encoding='utf-8'))}
    shared = Counter((round(p['latitude'], 3), round(p['longitude'], 3)) for p in places)

    out = {}
    for p in sorted(places, key=lambda p: p['name']):
        x, y = p['longitude'], p['latitude']
        code = next((f['properties']['codarea'] for f in mesh['features'] if _inside(x, y, f['geometry'])), None)
        generic = shared[(round(y, 3), round(x, 3))] >= 3
        entry = {
            'nome': p['name'],
            'ibge': code,
            'municipio': names.get(code) if code else None,
            'confianca': 'aproximada' if generic else 'coordenada',
            'fonte': 'IBGE (malha municipal) sobre coordenada do cadastro',
        }
        if p['name'] in CORRECOES:
            code, fonte = CORRECOES[p['name']]
            entry.update(ibge=code, municipio=names[code], confianca='fonte_publica', fonte=fonte)
        elif p['name'] in CONFIRMADOS:
            entry.update(confianca='fonte_publica', fonte=entry['fonte'] + '; confirmado: ' + CONFIRMADOS[p['name']])
        if p['name'] in CONFLITOS:
            entry.update(confianca='conflito', revisar=CONFLITOS[p['name']])
        out[p['id']] = entry

    with open(out_path, 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1, sort_keys=True)
        fh.write('\n')
    c = Counter(v['confianca'] for v in out.values())
    m = Counter(v['municipio'] for v in out.values())
    print(json.dumps({'locais': len(out), 'confianca': c, 'municipios': m}, ensure_ascii=False))


if __name__ == '__main__':
    main(*sys.argv[1:5])
