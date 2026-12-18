# Autoras e autores convidados: comentem nossa leitura do seu estudo

> **Status:** convite aberto. Cruzamento completo em
> `CRUZAMENTO-AUTORES-EMAIL.md`: os 17 autores que responderam (Ukpabi,
> Treiblmaier, Weismayer, Paraschi, Lukovic, Trihas, Aspridis, Elena Not,
> John A Nikas, Gajdosik, Arnold, Tsiklauri, Ghosh, Boonkrong, Sanjuan
> Belda, Aransyah, John S K Chan) 12 estudos promovidos ao LITERATURE_MAP em 2026-12-18 após leitura dos textos completos (ver §6 do mapa); 5 não promovidos com descarte justificado. Sem e-mails
> pessoais neste repositório.

## Por quê

O Jalapão Monitor nasceu de uma revisão sistemática da literatura sobre
gestão de fluxo turístico, capacidade de carga e monitoramento de
atrativos. Durante a revisão, o mantenedor escreveu a autoras e autores
pedindo os textos completos; vários responderam pedindo para saber como o
estudo seria utilizado. Este documento é a resposta pública a esse pedido:
**onde cada estudo é citado, o que abstraímos dele, e como comentar,
corrigir ou contestar essa abstração.**

## Onde os estudos são citados

| Documento | O que contém |
|---|---|
| `docs/research/LITERATURE_MAP.md` | Mapa principal: biblioteca Zotero do mantenedor (335 entradas), estudos promovidos com DOI/identificação completa, mapeados por epic (#4, #7, #9, #10, #11, #12, ADR 0001), ressalvas de transferência e leitura prioritária |
| `docs/adr/0001-authoritative-backend.md` | Kumar & Vaishnava (2025) e Hernández-Cabrera et al. (2024) como precedentes arquiteturais |
| `docs/design/NOTES-UI-APP.md`, `NOTES-UI-HUB.md`, `NOTES-UI-TV.md`, `REDESIGN-UI-JALAPAO-2026-11-21.md` | Bollenbach, Neubig, Putjorn/SAFER, de Almeida, Sarigiannidis, MONTUR, Jusak, Tzitziou e Calvaresi materializados em componentes de interface ("teoria visível") |
| `docs/proposals/OCCUPANCY_BASELINE.md`, `EPIC_DECOMPOSITION.md` | Bollenbach como referência metodológica de baseline de ocupação |
| `docs/contracts/environmental-indicators.md` | Indicadores ambientais derivados do mapa de literatura |

## O que abstraímos — e o que não afirmamos

O mapa já registra as ressalvas centrais, que convidamos a aprofundar:

- **Densidade de dados:** a maioria dos modelos citados pressupõe sensores
  ou séries densas; o Jalapão tem contagem manual esparsa por tablet.
- **Contexto:** maioria dos estudos é urbana ou de destino conectado;
  tratamos como transferência, não validação de campo.
- **Privacidade:** rastreio por Wi-Fi e imagem ao vivo passam por matriz
  de acesso e política de mídia antes de qualquer protótipo.
- **Sem validação de campo:** nenhuma alegação de acurácia dos estudos foi
  reproduzida localmente; citação não é endosso, em nenhum dos sentidos.

## Como comentar

1. Abra uma **issue** com o template "Comentário de autor(a) citado(a)"
   (`.github/ISSUE_TEMPLATE/autor-citado.yml`), indicando: estudo (DOI),
   documento/trecho nosso, e o comentário — correção factual, ressalva de
   transferência, discordância de interpretação ou sugestão.
2. Ou envie um **PR documental** editando o trecho, mantendo formato e
   citação completa.
3. Prefere e-mail? Responda à mensagem original da revisão; o mantenedor
   registra o comentário no repositório com sua autorização e atribuição.

Comentários são incorporados como ressalva atribuída no documento citado,
com link para a issue/PR. Divergência não resolvida permanece registrada
como divergência.

## English summary

Jalapão Monitor grew out of a systematic literature review on tourist-flow
management and carrying capacity. During the review, the maintainer wrote
to authors requesting full texts; several asked how their work would be
used. This page answers publicly: `docs/research/LITERATURE_MAP.md` maps
each cited study to the project feature it informed, with explicit
transfer caveats (sparse manual counting vs. sensor-dense models, urban
vs. remote context, privacy, no field validation of cited accuracy).
If your study is cited, you are invited to comment on, correct, or contest
our reading — via the "Cited author comment" issue template, a
documentation PR, or by replying to the original e-mail. Comments are
recorded with attribution; unresolved disagreement stays on record.
Citation does not imply endorsement in either direction.

## Apresentação completa da ferramenta

Antes de comentar, leia a apresentação feita para quem só conhece o
próprio estudo e talvez não conheça Cerrado/veredas:
[`APRESENTACAO-AUTORES-PT.md`](APRESENTACAO-AUTORES-PT.md) /
[`APRESENTACAO-AUTORES-EN.md`](APRESENTACAO-AUTORES-EN.md), com slides em
[`apresentacao-autores.html`](apresentacao-autores.html). Ela cobre bioma e
território, problema de lotação, tablet offline, Hub, folio/`/conta`,
governança/CLPI, como a literatura vira abstração, limites sem validação
de campo/cliente e o convite a comentar.

## Full briefing

[`APRESENTACAO-AUTORES-EN.md`](APRESENTACAO-AUTORES-EN.md) briefs cited
authors on the Cerrado/veredas biome, the occupancy problem, the offline
tablet, Hub, folio/`/conta`, governance/FPIC, literature-as-abstraction,
honest limits (no field validation, no client) and how to comment.
