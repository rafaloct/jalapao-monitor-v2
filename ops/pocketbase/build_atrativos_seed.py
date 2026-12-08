#!/usr/bin/env python3
"""Constroi `data/catalog/atrativos_jalapao_seed_v1.json` — dataset de
pre-cadastro operacional dos atrativos do Jalapao, fundindo:

  tier1 — atrativos naturais/culturais georreferenciados (OSM/Wikidata/
          portais oficiais; confianca A/B da pesquisa 2026-12-15)
  tier2 — atrativos verificados em fonte oficial SEM coordenada publica
          (fallback: sede municipal + flag `coords_aproximadas`)
  tier3 — CADASTUR/MTur 3o trimestre 2026 (datasets oficiais
          meios-de-hospedagem + restaurantes-cafeterias-e-bares, licenca
          ODbL), filtrado aos 7 municipios da regiao turistica Encantos
          do Jalapao

Uso:
  python ops/pocketbase/build_atrativos_seed.py \
      --cadastur C:/path/cadastur_jalapao.json \
      --out data/catalog/atrativos_jalapao_seed_v1.json

O runner de seed (seed_atrativos.py) consome o JSON gerado. Multi-type:
negocios que sao simultaneamente fervedouro+hospedagem+restaurante entram
UMA vez com o tipo primario do atrativo e os servicos na descricao.
"""
import argparse
import json
import unicodedata

SEATS = {
    'Mateiros': (-10.5462254, -46.4174230),
    'São Félix do Tocantins': (-10.1614650, -46.6617860),
    'Ponte Alta do Tocantins': (-10.7454591, -47.5374479),
    'Novo Acordo': (-9.9646580, -47.6762804),
    'Rio Sono': (-9.6433185, -47.4894990),
    'Lizarda': (-9.4955000, -46.8266190),
    'Santa Tereza do Tocantins': (-10.2816205, -47.8091871),
}

APPROX_NOTE = ('Coordenadas aproximadas da sede municipal — corrigir via GPS '
               'no primeiro uso em campo. ')

# ── tier1: georreferenciados (confianca A/B) ─────────────────────────
TIER1 = [
    ('Fervedouro do Ceiça', 'fervedouro', 'Mateiros', -10.37213, -46.52358, 10, 'OSM/supertur', ''),
    ('Fervedouro dos Buritis', 'fervedouro', 'Mateiros', -10.41473, -46.51584, 10, 'OSM/supertur', ''),
    ('Fervedouro do Buritizinho', 'fervedouro', 'Mateiros', -10.33675, -46.51950, 10, 'OSM', 'Camping Rota 110 no local.'),
    ('Fervedouro das Macaúbas', 'fervedouro', 'Mateiros', -10.31356, -46.55574, 10, 'OSM/supertur', 'Fazenda Santa Luzia.'),
    ('Fervedouro Encontro das Águas', 'fervedouro', 'Mateiros', -10.34116, -46.54757, 10, 'OSM/supertur', 'Camping Encontro das Águas e margem do Rio Sono no local.'),
    ('Fervedouro do Soninho', 'fervedouro', 'Mateiros', -10.41038, -46.52520, 10, 'OSM/supertur', ''),
    ('Fervedouro Rio Sono', 'fervedouro', 'Mateiros', -10.42835, -46.50732, 10, 'outdooractive', 'Restaurante e redário no local.'),
    ('Fervedouro Bela Vista', 'fervedouro', 'São Félix do Tocantins', -10.19120, -46.64174, 10, 'OSM convergente', 'Complexo com pousada, restaurante e loja de souvenirs.'),
    ('Fervedouro do Alecrim', 'fervedouro', 'São Félix do Tocantins', -10.18384, -46.66694, 10, 'OSM way 955166219', 'Fazenda Barra do Alecrim; restaurante no local.'),
    ('Poço Encantado', 'fervedouro', 'Mateiros', -10.33705, -46.51428, 10, 'exa.ai/PEJ', 'Piscina natural profunda dentro do PEJ.'),
    ('Poço Azul', 'fervedouro', 'Novo Acordo', -10.34728, -47.07426, 10, 'exa.ai', 'Ressurgência com efeito borbulhante; acesso por propriedade particular.'),
    ('Cachoeira do Formiga', 'cachoeira', 'Mateiros', -10.33366, -46.47050, 25, 'OSM convergente', 'Fazenda Alto Brasil km30. Entrada oficial R$35 (turismo.to.gov.br).'),
    ('Cachoeira da Velha', 'cachoeira', 'Mateiros', -10.26108, -46.88379, 25, 'Wikidata Q124393182/OSM', 'Prainha do Rio Novo adjacente. Uma das maiores quedas do estado.'),
    ('Cachoeira da Fumaça', 'cachoeira', 'Ponte Alta do Tocantins', -11.15621, -47.01166, 25, 'Wikimedia Commons geotag + OSM', ''),
    ('Cachoeira do Lajeado', 'cachoeira', 'Ponte Alta do Tocantins', -10.65400, -47.28400, 25, 'OSM node 3552773070', ''),
    ('Cânion Suçuapara', 'cachoeira', 'Ponte Alta do Tocantins', -10.65213, -47.44583, 25, 'outdooractive/exa', 'Fenda com cascata no fundo. Fazenda Sussuapara, TO-255 16km. Entrada R$20.'),
    ('Praia do Alecrim', 'praia_fluvial', 'São Félix do Tocantins', -10.17766, -46.66763, 30, 'OSM way 354606075', ''),
    ('Pedra Furada', 'atrativo_cultural', 'Ponte Alta do Tocantins', -10.87760, -47.38597, 30, 'OSM node 2978426209', 'Formação rochosa. TO-476 km7,5, 35km da sede.'),
    ('Dunas do Jalapão', 'atrativo_cultural', 'Mateiros', -10.56434, -46.66147, 50, 'OSM node 2463111591', 'Dunas de areia do PEJ. Visitação com guia obrigatório.'),
    ('Serra do Espírito Santo', 'atrativo_cultural', 'Mateiros', -10.60105, -46.59754, 40, 'outdooractive trailhead', 'Trilha de subida ao maciço; saída habitual para nascer do sol.'),
    ('Memorial Quilombo Mumbuca — Capim Dourado', 'atrativo_cultural', 'Mateiros', -10.34464, -46.57181, 30, 'MuseusBr/Ibram oficial', 'Museu comunitário (nome oficial MuseusBr) na Comunidade Quilombola Mumbuca; artesanato de capim dourado e loja no local.'),
    ('Recepção e Controle às Dunas — Naturatins', 'barreira_controle', 'Mateiros', -10.60237, -46.66174, 999, 'exa.ai/Naturatins', 'Controle oficial de visitação do PEJ; ingresso via aplicativo, guia obrigatório.'),
]

# ── tier2: verificados sem coordenada publica ────────────────────────
TIER2 = [
    ('Fervedouro Beija-Flor', 'fervedouro', 'São Félix do Tocantins', 10, 'CADASTUR Fazenda Mundo Novo/vivala', 'TO-110, 41km de Mateiros + 4km vicinal. Capacidade documentada ~10 pessoas/20min.'),
    ('Fervedouro Veredas', 'fervedouro', 'São Félix do Tocantins', 10, 'turismo.to.gov.br', 'TO-110 km8 + vicinal 3km. Entrada oficial R$25.'),
    ('Fervedouro Jatobá', 'fervedouro', 'São Félix do Tocantins', 10, 'CADASTUR/portal estadual', 'Pousada e restaurante no local (CADASTUR).'),
    ('Fervedouro Por Enquanto', 'fervedouro', 'São Félix do Tocantins', 10, 'Mapa do Turismo Brasileiro/prefeitura', 'Pousada, restaurante e bar no local.'),
    ('Fervedouro Recanto do Salto', 'fervedouro', 'Mateiros', 20, 'turismo.to.gov.br', 'Chalés e camping. 20 pessoas/hora documentado. Entrada R$20. Ribeirão Brejão, TO-110 km4.'),
    ('Fervedouro e Prainha Mumbuca', 'fervedouro', 'Mateiros', 10, 'turismo.to.gov.br', 'Fazenda Extrema, 4,5km da comunidade Mumbuca. Entrada R$20.'),
    ('Fervedouro Paraíso', 'fervedouro', 'Mateiros', 10, 'CADASTUR 2026T3', 'CADASTUR registra hotel e bar no local.'),
    ('Fervedouro do Encanto', 'fervedouro', 'São Félix do Tocantins', 10, 'blogs de operadoras — NÃO verificado oficialmente', 'Verificar existência/operação em campo antes de uso.'),
    ('Cachoeira do Vicente', 'cachoeira', 'Mateiros', 25, 'Plano de Manejo PEJ 2003/OSM', ''),
    ('Cachoeira Buritis', 'cachoeira', 'Mateiros', 25, 'turismo.mateiros.to.gov.br', ''),
    ('Cachoeira da Jalapinha', 'cachoeira', 'São Félix do Tocantins', 25, 'turismo.to.gov.br', ''),
    ('Morro do Jacurutu', 'atrativo_cultural', 'Mateiros', 30, 'turismo.to.gov.br', '600m, vista 360º. Entrada R$180 com café documentada. 4km de Mateiros.'),
    ('Morro do Sereno', 'atrativo_cultural', 'Mateiros', 30, 'turismo.mateiros.to.gov.br', 'Tirolesa no local.'),
    ('Povoado do Prata', 'atrativo_cultural', 'São Félix do Tocantins', 40, 'turismo.to.gov.br/SECOM', 'Comunidade quilombola; artesanato de capim dourado.'),
    ('Comunidade Quilombola Rio Novo', 'atrativo_cultural', 'Mateiros', 40, 'viagensecaminhos/OSM', 'Próxima à ponte do Rio Novo na TO-255.'),
    ('Gruta da Sussuapara', 'atrativo_cultural', 'Ponte Alta do Tocantins', 20, 'OSM/supertur', ''),
    ('Serra da Catedral', 'atrativo_cultural', 'São Félix do Tocantins', 30, 'turismo.to.gov.br/SECOM', ''),
    ('Prainha do Rio Novo', 'praia_fluvial', 'Mateiros', 30, 'viagensecaminhos', '200m da ponte da TO-255; restaurante a 800m.'),
    ('Prainha do Coração', 'praia_fluvial', 'Mateiros', 30, 'turismo.mateiros.to.gov.br', ''),
    ('Prainha do Caju', 'praia_fluvial', 'Mateiros', 30, 'turismo.mateiros.to.gov.br', ''),
]

def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s.lower())
                   if unicodedata.category(c) != 'Mn').strip()

# CADASTUR entries cobertas por seeds tier1/2 (multi-type) — skip
CADASTUR_COVERED = {
    'fervedouro jatoba',
    'fervedouro paraiso',
}

def build(cadastur_path):
    records = []

    def rec(name, tipo, mun, lat, lng, cap, fonte, notas, tier, approx, phone='', extra=''):
        desc_parts = []
        if approx:
            desc_parts.append(APPROX_NOTE)
        if notas:
            desc_parts.append(notas)
        if extra:
            desc_parts.append(extra)
        desc_parts.append(f'Fonte: {fonte}. Município: {mun}.')
        return {
            'name': name,
            'type': tipo,
            'municipality': mun,
            'latitude': round(lat, 6),
            'longitude': round(lng, 6),
            'capacity_total': cap,
            'owner_name': 'A confirmar em campo',
            'contact_phone': phone,
            'status': 'active',
            'description': ' '.join(desc_parts),
            'seed_tier': tier,
            'coords_aproximadas': approx,
            'fonte': fonte,
        }

    for (name, tipo, mun, lat, lng, cap, fonte, notas) in TIER1:
        records.append(rec(name, tipo, mun, lat, lng, cap, fonte, notas, 'tier1_georreferenciado', False))

    for (name, tipo, mun, cap, fonte, notas) in TIER2:
        lat, lng = SEATS[mun]
        records.append(rec(name, tipo, mun, lat, lng, cap, fonte, notas, 'tier2_sem_coord_publica', True))

    data = json.load(open(cadastur_path, encoding='utf-8'))
    for key, tipo in [('hospedagens', 'pousada'), ('restaurantes', 'restaurante')]:
        for m in data[key]:
            n = norm(m['nome'])
            if n in CADASTUR_COVERED:
                continue
            mun = m['municipio']
            lat, lng = SEATS[mun]
            if tipo == 'pousada':
                try:
                    cap = int(m.get('leitos') or 0) or int(m.get('uhs') or 0) * 2 or 12
                except (ValueError, TypeError):
                    cap = 12
                cap = max(cap, 4)
            else:
                cap = 30
            extra = f"CADASTUR 2026T3 — {m.get('tipo_estab','')}; endereço: {m.get('endereco','')}"
            records.append(rec(
                m['nome'], tipo, mun, lat, lng, cap,
                'CADASTUR/MTur 3º trimestre 2026 (ODbL)', '', 'tier3_cadastur', True,
                phone=m.get('telefone', ''), extra=extra,
            ))

    # dedupe por (nome normalizado, municipio) — primeiro vence (tier1>tier2>tier3)
    seen = {}
    out = []
    for r in records:
        k = (norm(r['name']), norm(r['municipality']))
        if k in seen:
            continue
        seen[k] = True
        out.append(r)

    return {
        'dataset': 'atrativos_jalapao_seed',
        'dataset_version': 'v1',
        'generated_by': 'ops/pocketbase/build_atrativos_seed.py',
        'provenance': {
            'tier1': 'OSM/Wikidata/portais oficiais turismo.to.gov.br — pesquisa 2026-12-15',
            'tier2': 'fontes oficiais sem coordenada publica — fallback sede municipal',
            'tier3': 'CADASTUR/MTur datasets meios-de-hospedagem + restaurantes-cafeterias-e-bares, 3º trimestre 2026, licença ODbL',
        },
        'counts': {
            'total': len(out),
            'tier1': sum(1 for r in out if r['seed_tier'] == 'tier1_georreferenciado'),
            'tier2': sum(1 for r in out if r['seed_tier'] == 'tier2_sem_coord_publica'),
            'tier3': sum(1 for r in out if r['seed_tier'] == 'tier3_cadastur'),
        },
        'records': out,
    }

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--cadastur', required=True)
    ap.add_argument('--out', required=True)
    args = ap.parse_args()
    ds = build(args.cadastur)
    with open(args.out, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(ds, f, ensure_ascii=False, indent=1)
    print('records:', ds['counts'])
