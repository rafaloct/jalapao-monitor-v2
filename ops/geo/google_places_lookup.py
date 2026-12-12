"""Busca a posição real de cada local no Google Places (Text Search, API New).

A chave vem de GOOGLE_MAPS_KEY no ambiente e nunca é impressa nem gravada.

    python -I ops/geo/google_places_lookup.py PLACES_JSON SAIDA_JSON [--limit N] [--only NOME]

PLACES_JSON: GET {PB}/api/collections/places/records?perPage=500&filter=status="active"
             &fields=id,name,type,latitude,longitude
SAIDA_JSON:  placeId -> {nome, consulta, candidatos:[{nome, endereco, lat, lon, municipio, tipos}]}

Só consulta; não altera o cadastro. A decisão de usar a posição é de quem revisa
(ver build_place_municipios.py).
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

ENDPOINT = 'https://places.googleapis.com/v1/places:searchText'
FIELDS = 'places.displayName,places.formattedAddress,places.location,places.addressComponents,places.types'
# Retângulo do Jalapão e entorno (viés de busca, não filtro rígido).
BIAS = {'rectangle': {'low': {'latitude': -11.6, 'longitude': -48.3},
                      'high': {'latitude': -9.0, 'longitude': -45.6}}}


def municipio(components):
    for c in components or []:
        if 'administrative_area_level_2' in c.get('types', []):
            return c.get('longText')
    return None


def search(key, text):
    body = json.dumps({'textQuery': text, 'languageCode': 'pt-BR', 'regionCode': 'BR',
                       'maxResultCount': 3, 'locationBias': BIAS}).encode()
    req = urllib.request.Request(ENDPOINT, data=body, method='POST', headers={
        'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r), None
    except urllib.error.HTTPError as e:
        # Mensagem de erro do Google não contém a chave.
        return None, f'HTTP {e.code}: {e.read()[:300].decode(errors="replace")}'


def main():
    args = sys.argv[1:]
    limit = int(args[args.index('--limit') + 1]) if '--limit' in args else None
    only = args[args.index('--only') + 1] if '--only' in args else None
    key = os.environ.get('GOOGLE_MAPS_KEY')
    if not key:
        sys.exit('GOOGLE_MAPS_KEY não definida')
    places = json.load(open(args[0], encoding='utf-8'))['items']
    if only:
        places = [p for p in places if p['name'] == only]
    if limit:
        places = places[:limit]
    out = {}
    for p in places:
        text = f"{p['name']}, Tocantins"
        data, err = search(key, text)
        if err:
            out[p['id']] = {'nome': p['name'], 'consulta': text, 'erro': err}
            print(p['name'], '->', err, flush=True)
            if err.startswith('HTTP 4'):
                break
            continue
        cands = [{
            'nome': (pl.get('displayName') or {}).get('text'),
            'endereco': pl.get('formattedAddress'),
            'lat': pl['location']['latitude'], 'lon': pl['location']['longitude'],
            'municipio': municipio(pl.get('addressComponents')),
            'tipos': pl.get('types', [])[:4],
        } for pl in (data or {}).get('places', [])]
        out[p['id']] = {'nome': p['name'], 'consulta': text, 'candidatos': cands}
        top = cands[0] if cands else None
        print(p['name'], '->', (top['nome'], top['municipio'], round(top['lat'], 4), round(top['lon'], 4)) if top else 'nada',
              flush=True)
        time.sleep(0.15)
    with open(args[1], 'w', encoding='utf-8', newline='\n') as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
