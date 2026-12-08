#!/usr/bin/env python3
"""Aplica o dataset `atrativos_jalapao_seed_v1.json` a um PocketBase
(staging/producao) de forma idempotente:

  - UPDATE em places existentes que casam por nome normalizado (ou alias
    conhecido) com registro tier1/tier2: atualiza coordenadas/capacidade/
    descricao PRESERVANDO owner_name/contact_phone reais de campo.
  - CREATE para registros ausentes.
  - Places de teste (`*Teste*`) e fora do dataset nao sao tocados.
  - Opcionalmente configura pagamentos opt-in (payments_mode + produtos)
    nos atrativos-piloto do PAY-8.

Uso:
  python ops/pocketbase/seed_atrativos.py \
      --pb https://pb-jalapao-staging.ipexdesenvolvimento.cloud \
      --dataset data/catalog/atrativos_jalapao_seed_v1.json [--dry-run]
"""
import argparse
import json
import sys
import unicodedata
import urllib.request
import urllib.error

# aliases: nome normalizado existente em campo -> nome normalizado no dataset
ALIASES = {
    'fervedouro buritis': 'fervedouro dos buritis',
    'fervedouro macaubas': 'fervedouro das macaubas',
    'cachoeira do formiga': 'cachoeira do formiga',
}

# atrativos-piloto PAY-8: cobranca de entrada opt-in external
# (place match por nome normalizado, [(produto, preco_cents, valid_hours)])
PAYMENT_PILOTS = {
    'fervedouro do ceica': [('Entrada adulto', 2500, 12)],
    'cachoeira do formiga': [('Entrada', 3500, 12)],
}


def norm(s):
    s = ''.join(c for c in unicodedata.normalize('NFD', (s or '').lower())
                if unicodedata.category(c) != 'Mn')
    return ' '.join(s.split())


TOKEN = None

def api(pb, method, path, body=None):
    url = f'{pb}/api/{path}'
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header('Content-Type', 'application/json')
    if TOKEN:
        req.add_header('Authorization', TOKEN)
    # Cloudflare 1010 bloqueia o UA padrao Python-urllib — usar assinatura
    # de navegador (o endpoint e publico por desenho do baseline).
    req.add_header('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
                   'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')
    if data is None and method == 'GET':
        pass
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            raw = res.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        detail = e.read()[:300]
        raise RuntimeError(f'{method} {path} -> {e.code}: {detail}')


def fetch_all_places(pb):
    out = []
    page = 1
    while True:
        d = api(pb, 'GET', f'collections/places/records?perPage=200&page={page}')
        out.extend(d.get('items', []))
        if page >= d.get('totalPages', 1):
            return out
        page += 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pb', required=True)
    ap.add_argument('--dataset', required=True)
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--admin-email', default='')
    ap.add_argument('--admin-password', default='')
    args = ap.parse_args()

    if args.admin_email and not args.dry_run:
        global TOKEN
        auth = api(args.pb, 'POST', 'collections/_superusers/auth-with-password',
                   {'identity': args.admin_email, 'password': args.admin_password})
        TOKEN = auth.get('token')
        print('[seed] superuser autenticado')

    ds = json.load(open(args.dataset, encoding='utf-8'))
    records = ds['records']
    by_norm = {}
    for r in records:
        by_norm.setdefault(norm(r['name']), r)

    existing = fetch_all_places(args.pb)
    print(f'[seed] dataset: {len(records)} records | existentes no PB: {len(existing)}')

    created = updated = skipped = payments = 0
    errors = []

    # mapa de existentes por nome normalizado (com alias)
    existing_by_norm = {}
    for p in existing:
        n = norm(p.get('name'))
        existing_by_norm.setdefault(n, []).append(p)
        alias = ALIASES.get(n)
        if alias:
            existing_by_norm.setdefault(alias, []).append(p)

    for r in records:
        n = norm(r['name'])
        matches = existing_by_norm.get(n, [])
        comunidade = any(k in n for k in ('mumbuca', 'prata', 'rio novo'))
        body = {
            'name': r['name'],
            'type': r['type'],
            'latitude': r['latitude'],
            'longitude': r['longitude'],
            'capacity_total': r['capacity_total'],
            'status': r['status'],
            'description': r['description'],
        }
        if comunidade:
            body['requires_community_approval'] = True
            body['community_approval_status'] = 'pending'
        if matches:
            # UPDATE: preserva owner/contato/ids reais de campo
            target = sorted(matches, key=lambda p: 0 if p.get('status') == 'active' else 1)[0]
            patch = dict(body)
            if not target.get('owner_name') or target['owner_name'] in ('', 'Teste'):
                patch['owner_name'] = r['owner_name']
            if target.get('contact_phone'):
                pass  # preserva telefone real
            elif r.get('contact_phone'):
                patch['contact_phone'] = r['contact_phone']
            # nao rebaixa payments_mode ja configurado
            if target.get('payments_mode'):
                patch.pop('payments_mode', None)
            if args.dry_run:
                print(f'  [dry] UPDATE {target["id"]} {r["name"]!r} ({r["seed_tier"]})')
                updated += 1
            else:
                try:
                    api(args.pb, 'PATCH', f'collections/places/records/{target["id"]}', patch)
                    print(f'  UPDATE {target["id"]} {r["name"]}')
                    updated += 1
                except RuntimeError as e:
                    errors.append(f'update {r["name"]}: {e}')
            place_id = target['id']
        else:
            body['owner_name'] = r['owner_name']
            body['contact_phone'] = r.get('contact_phone', '')
            body['created_at_v2'] = '2026-12-15 00:00:00.000Z'
            if args.dry_run:
                print(f'  [dry] CREATE {r["name"]!r} ({r["type"]}, {r["seed_tier"]})')
                created += 1
                place_id = None
            else:
                try:
                    res = api(args.pb, 'POST', 'collections/places/records', body)
                    place_id = res['id']
                    print(f'  CREATE {place_id} {r["name"]}')
                    created += 1
                except RuntimeError as e:
                    errors.append(f'create {r["name"]}: {e}')
                    continue

        # piloto PAY-8: payments_mode=external + produtos
        pilot = PAYMENT_PILOTS.get(n)
        if pilot and place_id and not args.dry_run:
            try:
                api(args.pb, 'PATCH', f'collections/places/records/{place_id}',
                    {'payments_mode': 'external'})
                for (pname, cents, vh) in pilot:
                    existing_tp = api(args.pb, 'GET',
                        f'collections/ticket_products/records?perPage=10'
                        f'&filter=(place_id%3D%22{place_id}%22)')
                    if not existing_tp.get('items'):
                        api(args.pb, 'POST', 'collections/ticket_products/records', {
                            'place_id': place_id,
                            'name': pname,
                            'price_cents': cents,
                            'valid_hours': vh,
                            'active': True,
                            'sort_order': 1,
                        })
                print(f'    + payments_mode=external + {len(pilot)} produto(s)')
                payments += 1
            except RuntimeError as e:
                errors.append(f'payments {r["name"]}: {e}')
        elif pilot and args.dry_run:
            print(f'  [dry]   + payments piloto em {r["name"]!r}')
            payments += 1

    print(f'\n[seed] created={created} updated={updated} payments_pilots={payments} errors={len(errors)}')
    for e in errors:
        print('  ERR', e)
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
