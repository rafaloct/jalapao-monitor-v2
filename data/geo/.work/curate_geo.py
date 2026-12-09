# Curadoria MAP-01 — gera os GeoJSON versionados de data/geo/ a partir das
# fontes OSM baixadas em .work/. Simplificacao Douglas-Peucker + classificacao
# de superficie + arredondamento de precisao (5 casas ~1.1m).
import json
import math
import os

WORK = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(WORK)

def dp_simplify(points, tol):
    """Douglas-Peucker em graus (distorcao desprezivel em lat -10)."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        i0, i1 = stack.pop()
        x0, y0 = points[i0]
        x1, y1 = points[i1]
        dx, dy = x1 - x0, y1 - y0
        seg_len2 = dx * dx + dy * dy
        dmax, imax = 0.0, -1
        for i in range(i0 + 1, i1):
            x, y = points[i]
            if seg_len2 == 0:
                d = math.hypot(x - x0, y - y0)
            else:
                t = ((x - x0) * dx + (y - y0) * dy) / seg_len2
                t = max(0.0, min(1.0, t))
                d = math.hypot(x - (x0 + t * dx), y - (y0 + t * dy))
            if d > dmax:
                dmax, imax = d, i
        if dmax > tol:
            keep[imax] = True
            stack.append((i0, imax))
            stack.append((imax, i1))
    return [p for p, k in zip(points, keep) if k]

def rnd(coords):
    return [[round(x, 5), round(y, 5)] for x, y in coords]

def classify_surface(tags):
    s = tags.get('surface', '')
    hw = tags.get('highway', '')
    if s in ('asphalt', 'paved', 'concrete'):
        return 'asfalto'
    if s == 'sand':
        return 'areia'
    if s in ('dirt', 'ground', 'compacted', 'unpaved', 'gravel', 'earth'):
        return 'terra'
    # desconhecida: inferir pelo tipo de via
    if hw == 'track':
        return 'terra'
    return 'desconhecida'

def load(name):
    return json.load(open(os.path.join(WORK, name), encoding='utf-8'))

# ── 1. Divisa do PEJ ────────────────────────────────────────────────────────
nom = load('pej_nominatim.json')
feat = nom['features'][0]
ring = feat['geometry']['coordinates'][0]  # [lon, lat]
print('PEJ pts brutos:', len(ring))
simp = dp_simplify(ring, 0.0004)
print('PEJ pts simplificados:', len(simp))
# fechar o anel se necessario
if simp[0] != simp[-1]:
    simp.append(simp[0])

pej = {
    'type': 'FeatureCollection',
    'schema_version': 'geo.pej_boundary.v1',
    'source': 'OpenStreetMap way 1500950960 via Nominatim (ODbL)',
    'curated_at': '2026-12-09',
    'name': 'Parque Estadual do Jalapao',
    'features': [{
        'type': 'Feature',
        'properties': {
            'name': 'Parque Estadual do Jalapao',
            'kind': 'parque_estadual',
            'osm_id': 1500950960,
        },
        'geometry': {'type': 'Polygon', 'coordinates': [rnd(simp)]},
    }],
}

# ── 2. Estradas ─────────────────────────────────────────────────────────────
roads_features = []

def add_ways(osm_json, default_ref=None):
    for w in osm_json.get('elements', []):
        geom = w.get('geometry', [])
        if len(geom) < 2:
            continue
        tags = w.get('tags', {})
        coords = [(g['lon'], g['lat']) for g in geom]
        simp_c = dp_simplify(coords, 0.0003)
        roads_features.append({
            'type': 'Feature',
            'properties': {
                'ref': tags.get('ref') or default_ref,
                'name': tags.get('name'),
                'highway': tags.get('highway'),
                'surface_class': classify_surface(tags),
                'osm_id': w['id'],
            },
            'geometry': {'type': 'LineString', 'coordinates': rnd(simp_c)},
        })

refs = load('roads_to_refs.json')
add_ways(refs)
n_refs = len(roads_features)
tracks = load('tracks_core.json')
add_ways(tracks)
print('features rodovias ref:', n_refs, '| vicinais:', len(roads_features) - n_refs)

roads = {
    'type': 'FeatureCollection',
    'schema_version': 'geo.jalapao_roads.v1',
    'source': 'OpenStreetMap via Overpass API (ODbL) — ways ref TO-* + highway track/unclassified no nucleo',
    'curated_at': '2026-12-09',
    'features': roads_features,
}

# ── grava ───────────────────────────────────────────────────────────────────
def write(name, obj):
    path = os.path.join(OUT, name)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    size = os.path.getsize(path)
    print(name, '->', size, 'bytes (', round(size / 1024, 1), 'KB )')

write('pej_boundary_v1.geojson', pej)
write('jalapao_roads_v1.geojson', roads)
