"""Pré-cadastra preços de REFERÊNCIA no catálogo (ticket_products), inativos.

Uso (na VM, com a credencial de automação; `--dry-run` primeiro):

    sudo python3 import_precos_referencia.py precos-referencia.json [--dry-run]

Entrada: lista gerada pela pesquisa (ops/places-media/precos-referencia.json),
com fonte e data de cada valor. Regras:

- Só `status` "referencia" ou "faixa" com valor viram produto. Gratuito/controle
  de acesso (Naturatins), pacote de agência, comunidade tradicional e
  "sem_referencia" NÃO viram produto: preço de comunidade se define com a
  comunidade, e área pública não presume bilheteria.
- Produto entra com `active=false` e o nome terminando em "(referência a
  confirmar)": aparece para o gestor no CATÁLOGO, mas a cobrança só o oferece
  depois que o gestor confirmar o valor em campo e ativar.
- Idempotente: se o local já tem QUALQUER produto, não cria nada (o gestor já
  cuidou do catálogo daquele local).
- Credencial lida de /opt/jalapao/ops/gcp/vm/.superuser; nunca impressa.
"""
import json
import sys
import urllib.parse
import urllib.request

PB = "https://pb-jalapao.ipexdesenvolvimento.cloud"
SUFIXO = "(referência a confirmar)"


def call(method, path, body=None, token=None):
    req = urllib.request.Request(
        PB + path,
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json", **({"Authorization": token} if token else {})},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def reais(c):
    return f"R$ {c / 100:.2f}".replace(".", ",")


def produtos_para(item):
    """Lista de (nome, preço em centavos) a criar para um atrativo."""
    if item.get("comunidade") or item.get("status") not in ("referencia", "faixa"):
        return []
    out = []
    inteira = item.get("inteira_centavos")
    faixa = item.get("faixa_centavos")
    if inteira:
        out.append((f"Entrada inteira {SUFIXO}", int(inteira)))
    elif faixa and faixa[0]:
        lo, hi = int(faixa[0]), int(faixa[1] or faixa[0])
        nome = f"Entrada {reais(lo)}–{reais(hi)} {SUFIXO}" if hi != lo else f"Entrada inteira {SUFIXO}"
        out.append((nome, lo))
    meia = item.get("meia_centavos")
    if out and meia:
        out.append((f"Meia-entrada {SUFIXO}", int(meia)))
    return out


def main():
    path = sys.argv[1]
    dry = "--dry-run" in sys.argv
    items = json.load(open(path, encoding="utf-8"))
    email, password = open("/opt/jalapao/ops/gcp/vm/.superuser").read().split()[:2]
    token = call("POST", "/api/collections/_superusers/auth-with-password",
                 {"identity": email, "password": password})["token"]
    del password
    criados = pulados_existente = sem_produto = 0
    for it in items:
        novos = produtos_para(it)
        if not novos:
            sem_produto += 1
            continue
        flt = urllib.parse.quote(f'place_id = "{it["place_id"]}"')
        existentes = call("GET", f"/api/collections/ticket_products/records?perPage=1&filter={flt}", token=token)
        if existentes.get("totalItems", 0) > 0:
            pulados_existente += 1
            continue
        for ordem, (nome, centavos) in enumerate(novos):
            print(("SIMULA " if dry else "CRIA   ") + f"{it['nome']}: {nome} = {reais(centavos)}")
            if not dry:
                call("POST", "/api/collections/ticket_products/records", {
                    "place_id": it["place_id"], "name": nome, "price_cents": centavos,
                    "active": False, "sort_order": ordem,
                }, token=token)
            criados += 1
    print(json.dumps({"modo": "simulacao" if dry else "aplicado", "produtos": criados,
                      "locais_com_catalogo_existente": pulados_existente,
                      "locais_sem_produto_de_referencia": sem_produto}, ensure_ascii=False))


if __name__ == "__main__":
    main()
