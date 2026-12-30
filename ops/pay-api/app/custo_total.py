"""Simulacao do custo total TrioVia para um atrativo (#160).

    python -m app.custo_total

Volumes sao cenarios SINTETICOS, nao dados de atrativo real. Mensalidade e
aluguel de tablet: PLANO-PAGAMENTOS-SPLIT.md §7.4. A tarifa do Mercado Pago
fica fora (varia por conta e meio); nao ha teto agregado decidido, entao o
modulo so calcula — nao aprova nem reprova.
"""
from dataclasses import dataclass

from .settlement import platform_fee_cents

MENSALIDADE_CENTS = 60_000
TABLET_MES_CENTS = 25_000


@dataclass(frozen=True)
class Cenario:
    nome: str
    bruto_cents: int
    tablets: int


CENARIOS = (
    Cenario("pequeno", 500_000, 1),
    Cenario("medio", 2_000_000, 1),
    Cenario("grande", 8_000_000, 2),
)


def custo_mensal(bruto_cents: int, *, tablets: int, fee_bps: int, checkout_pct: int = 100) -> dict:
    """`checkout_pct`: parte do bruto que passa pelo checkout. O resto e
    recebido por fora (external), sempre com taxa zero."""
    if bruto_cents <= 0 or tablets < 0 or not 0 <= checkout_pct <= 100:
        raise ValueError("bruto > 0, tablets >= 0 e checkout_pct entre 0 e 100")
    taxa = platform_fee_cents(bruto_cents * checkout_pct // 100, fee_bps)
    fixo = MENSALIDADE_CENTS + tablets * TABLET_MES_CENTS
    total = fixo + taxa
    return {
        "fixo_cents": fixo,
        "taxa_cents": taxa,
        "total_cents": total,
        "pct_do_bruto": round(total * 100 / bruto_cents, 1),
    }


def _brl(cents: int) -> str:
    return f"R$ {cents / 100:,.0f}".replace(",", ".")


def tabela() -> str:
    out = [
        "| Cenário sintético | Bruto/mês | Fixo | Só external | 30 dias (1%) | 15 dias (1,75%) | 7 dias (2,5%) |",
        "|---|---|---|---|---|---|---|",
    ]
    for c in CENARIOS:
        cols = []
        for bps in (0, 100, 175, 250):
            r = custo_mensal(c.bruto_cents, tablets=c.tablets, fee_bps=bps)
            pct = str(r["pct_do_bruto"]).replace(".", ",")
            cols.append(f"{_brl(r['total_cents'])} ({pct}%)")
        fixo = _brl(MENSALIDADE_CENTS + c.tablets * TABLET_MES_CENTS)
        out.append(f"| {c.nome}, {c.tablets} tablet(s) | {_brl(c.bruto_cents)} | {fixo} | " + " | ".join(cols) + " |")
    return "\n".join(out)


if __name__ == "__main__":
    print(tabela())
