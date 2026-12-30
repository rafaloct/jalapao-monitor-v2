# DESIGN.md — Jalapão Monitor, visual TrioVia predominante

Leitura do brief: portais do Jalapão para atrativo, turista e operador de campo, sob sol e conexão ruim, linguagem Swiss Mineral TrioVia sobre base Cerrado, provando com screenshot real e número com fonte+data+escala.

Estado: rascunho da onda sem gate, 30/12/2026. Trocar identidade visível em produção é gate de Rafael.

## Tokens únicos (fonte: hub/src/lib/triovia-palette.ts)
| Papel | Token | Valor |
|---|---|---|
| Tinta | mineral | #161D22 |
| Fundo | alabaster | #FBF9F5 |
| Superfície | surface | #F1ECE2 |
| Papel | paper | #FFFDF8 |
| Ação/dado vivo | teal | #0B4F59 |
| Ação profunda | tealDeep | #073840 |
| Acento terra | copper | #C85A17 |
| Livre | sage | #1F7A5C |
| Atenção | quartz | #D99B26 |
| Texto secundário | muted | #667069 |

Regras: componente consome token semântico, hex solto é defeito; estado livre/atenção/lotado nunca só por cor, sempre ícone+rótulo; contraste AA ≥4,5:1 texto; toque ≥44px; mapa subordinado ao veredito; mintmark fonte+data+escala no mapa.
Geração alvo: um arquivo de tokens gera CSS vars (globals.css), Tailwind e Dart (lib/theme/). Inventário em docs/design/inventario-hex-2026-12-30.md.
Anti-padrões: gradiente roxo/azul, três cards iguais, foto genérica, mapa decorativo sem dado, estereótipo regional.
