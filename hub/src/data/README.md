# Dados estáticos do Hub

| Arquivo | Conteúdo | Origem |
|---|---|---|
| `place-media.json` | Título, subtítulo, descrição, ícone e crédito de foto por atrativo (chave = id do PocketBase) | `ops/places-media/import_pack.py` |
| `place-municipio.json` | Município IBGE de cada local | Malha municipal IBGE sobre a coordenada do cadastro |
| `place-copy.json` | Texto convidativo das páginas públicas `/atrativos/[id]` | Curado à mão (este README) |
| `place-copy-i18n.json` | Tradução EN/ES da ficha de `place-copy.json` | Curado à mão, a partir do PT |
| `place-subtitle-i18n.json` | Tradução EN/ES do `subtitulo` de `place-media.json` (vai ao navegador: mapa e telão) | Curado à mão, a partir do PT |
| `place-description-i18n.json` | Tradução EN/ES da `descricao` dos lugares **sem** ficha | Curado à mão, a partir do PT |

## Traduções

PT é o original. Ao criar ou mudar um texto em PT, mude EN e ES no mesmo PR:
`tests/i18n-completude.test.ts` falha se faltar lugar, campo ou idioma. A
tradução não acrescenta fato. Nome próprio (lugar, município, comunidade) fica
em português; termo regional leva explicação curta na primeira menção, como
"fervedouro (spring pool)".

## `place-copy.json` — regra de veracidade

O texto é **curado**, não gerado por script. Cada entrada tem `chamada`,
`proposta_valor`, `experiencias[]`, `para_quem` e `convite` (estrutura AIDA:
atenção → interesse/desejo → ação), escritos com foco em experiência,
segmentação e valores (turismo responsável e de base comunitária).

Regra dura: usar **somente** fatos presentes em `place-media.json`
(`descricao`/`subtitulo`), no tipo do local, no município IBGE e no
`visit_window_hint` de `lib/jalapao-clusters.ts`. Não inventar preços,
distâncias, horários de funcionamento, profundidades, nomes de pessoas,
prêmios nem fatos geográficos. Sem superlativos ("o maior", "o melhor").

- `revisar: true` + `nota_revisao` marca texto com dúvida (dado de origem
  conflitante, cadastro duplicado ou texto genérico por falta de descrição).
- **Todo o conteúdo precisa de revisão humana antes de divulgação ampla**,
  inclusive as entradas sem `revisar`.
- Locais com aprovação comunitária (CLPI) `pending`/`rejected` ou visibilidade
  bloqueada não têm página pública e não recebem texto aqui; o texto de
  comunidades tradicionais deve ser construído com a própria comunidade.
