# Spec — Atrativos na região no visor do turista (`nearby` / "Na região agora")

- **Status:** `DRAFT` — spec da onda CAMPO (`PROX-01`, fila de
  auto-desenvolvimento). Proximidade **já existe internamente**: a trava
  ecológica AUD-4 computa deslocamento real por estrada 4x4 sobre a matriz
  viária versionada para redirecionar demanda quando um atrativo lota.
  Esta spec é a camada de **exposição ao turista** desse cálculo.
- **Seed:** [`../research/ATRATIVOS-PROXIMOS-JALAPAO.md`](../research/ATRATIVOS-PROXIMOS-JALAPAO.md)
  (SPEC-SEED M2-PROX) — achado central: não é "criar proximidade", é
  **expor** o que `jalapao-roads.ts` + `ecological-redirect.ts` já
  computam, relaxando a restrição `same-type` (correta para
  redirecionamento) para **descoberta turística**, sem afrouxar as travas
  duras (CLPI, `barreira_controle`, janelas exclusivas).
- **Escopo:** a tabela declarativa **`place_clusters`** (slug →
  `cluster_id` + `visit_window_hint` + `road_ref_km`, versionada em
  `data/routes/` — zero schema change), a expansão da matriz viária
  (`ponte_alta`, `novo_acordo_retorno`, `taquarucu_pre`, norte da
  `apa_rio_novo`), a projeção pública **`NearbyPlaceView`** (sanitizada —
  **nunca** latitude/longitude), o endpoint `GET /api/fila/regiao?place=`,
  o bloco "Na região agora" em `/fila/[token]` (passivo em `queued`,
  "Para onde agora" em `exited`) e a faixa territorial em `/tv`; e o
  cálculo local `nearbyPlaces(placeId)` no app (Hive + seed da matriz).
  Monitoramento turístico apenas — cartografia/DRP é domínio separado.
  **Nenhuma collection existente é alterada; nenhuma API implementada —
  este documento é especificação.**
- **Depende de:** documento público e classes `publico`/`operacional` de
  [`public-place-content.md`](./public-place-content.md) (#90, §3 `geo`
  `operacional`, §4 `status`, §5 `flow`, §7 `meta`), projeção sanitizada e
  anti-enumeração de [`queue-notification.md`](./queue-notification.md)
  (QUEUE-01 — `/fila/[token]`, `/api/fila/posicao`), trava ecológica AUD-4
  de `hub/src/lib/ecological-redirect.ts` e matriz viária de
  `hub/src/lib/jalapao-roads.ts` (espelho de
  `data/routes/jalapao_road_segments_v1.json`, `matrix_version
  2026.11.22`), capacidade normativa por turno de
  `hub/src/lib/normative-capacity.ts` (`capacity_shifts` IN 02/2024),
  filtro de camada pública `filterPublicSafePlaces`
  (`hub/src/lib/clpi-governance.ts`), diretrizes `/tv` de
  [`../design/NOTES-UI-TV.md`](../design/NOTES-UI-TV.md) (TV-1 — sem
  carrossel, fallback offline honesto), política de timezone
  [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md) e matriz de acesso
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md) (#13,
  aprovada).
- **Exemplos:** payloads inline — identificadores **sintéticos**.

## 1. Princípios

1. **"Perto" no Jalapão = mesmo corredor rodoviário, nunca raio
   geodésico.** 5 km em linha reta podem ser 40 km de estrada ou rio sem
   ponte (seed §6.1). A âncora de agrupamento é `cluster_id` declarado +
   `corridor` da matriz viária; Haversine existe apenas como *fallback* de
   resolução de viagem dentro de `resolveRoadTravel` — e o resultado é
   sempre exibido como **km de estrada + min 4x4** (o que o turista
   entende: "você vai dirigir"), nunca km reta.
2. **Ordenação primária = "combina no mesmo dia-agora".** A lista ordena
   por `travelTimeMin` dentro do cluster filtrado pela **janela vigente**:
   sugerir Dunas às 16h50 não faz sentido (entrada fecha 17h30, tolerância
   15 min — IN 02/2024). Distância sozinha não decide (seed §6.2).
3. **Listar ≠ recomendar — anti-concentração por design.** Se todos os
   tablets e telões recomendarem o mesmo "mais próximo", o sistema cria o
   comboio artificial que a trava ecológica existe para evitar
   (RELATOS-DINAMICAS §4/§7: um comboio de 5–6 carros move a fila junto).
   A superfície pública mostra **o painel da região** — todos os
   elegíveis com status e faixa de fluxo — nunca "vá para X". Apenas no
   modo `at_limit` da âncora a ordenação usa o `score`
   anti-concentração existente (`0,4·cota + 0,35·tempo + 0,25·ocupação`,
   `ecological-redirect.ts`), e mesmo assim sem destaque de escolha única.
4. **Zero geo público — a exceção de `geo` não é aberta.** `latitude`/
   `longitude` são classe `operacional` (matriz §2; `public-place-content`
   §3). A projeção pública responde "na região" com `region` declarada +
   `roadDistanceKm`/`travelTimeMin` — o público nunca recebe coordenada
   exata, nem na resposta, nem na query (âncora por slug/ID opaco, §5).
5. **Âncora nunca é a geolocalização do turista.** `/fila` e `/api/fila/
   regiao` ancora no **atrativo do ticket/sessão** (`place` da query,
   `atrativo` do registro de fila) — jamais `navigator.geolocation` ou
   coordenada do browser (zero-PII, LGPD art. 6º III; seed §7.4-8). No
   tablet, a âncora é `activeSessionPlaceId`; GPS do dispositivo só serve
   para *calibrar* a matriz internamente (§6), nunca sai do aparelho.
6. **Travas duras são herdadas, não reescritas.** O filtro reusa
   `resolveCommunityApprovalStatus` + `filterPublicSafePlaces` +
   exclusão de `barreira_controle` + `status=active` — o que não passou
   governança simplesmente não aparece (sincronização demanda↔CLPI é
   automática: `pending`/`rejected`/`restricted` nunca lista, seed §6.8).
7. **Reusar, não duplicar, a trava ecológica.** Descoberta e
   redirecionamento são **dois modos do mesmo motor**: `evaluateRedirectCandidate`
   com parâmetros e filtro de tipo distintos (§4). Nenhuma regra de
   distância/cota/CLPI é reimplementada na camada pública.
8. **Dia civil BRT, armazenamento UTC.** A janela vigente é avaliada em
   `America/Sao_Paulo` via `tz.ts` (meia-noite BRT = 03:00 UTC);
   `updated_at`/`stale_after` seguem a convenção `meta` de
   `public-place-content` §7. A verdade temporal é `server_timestamp`.
9. **Offline-first real no tablet; Wi-Fi é premissa no turista.** O app
   computa 100% local sobre o Hive (`syncDownActivePlaces`, catálogo
   `active` completo com lat/lon) + seed da matriz versionada (§7); a
   página do turista roda no Wi-Fi do atrativo (premissa corrigida pelo
   mantenedor 2026-12-07 em `queue-notification.md` §5) — degradação
   honesta quando offline, nunca dado velho como novo.

## 2. Modelo de dados

### 2.1 `place_clusters` — tabela declarativa versionada (decisão)

**Decisão:** começar pela **tabela declarativa**, não por migration em
`places` (recomendação da seed §7.1a — mesmo padrão da matriz viária:
dado curado versionado, zero schema change, syncável para o tablet).
`cluster_id`/`visit_window_hint` só viram campos de `places` quando o
volume justificar — e aí com justificativa própria de regeneração do
adapter Hive (`place.g.dart` é gerado manualmente, CLAUDE.md §4).

Arquivo: `data/routes/jalapao_place_clusters_v1.json` (novo, mesmo
envelope da matriz: `schema_version`, `matrix_version`, `clusters`,
`places`).

```json
{
  "schema_version": "1.0.0",
  "clusters_version": "2026.12.08",
  "clusters": [
    { "cluster_id": "mateiros_fervedouros",
      "label": "Corredor de fervedouros de Mateiros",
      "corridor_refs": ["mateiros_norte_to110"] }
  ],
  "places": [
    { "place_slug": "fervedouro-da-ceica",
      "cluster_id": "mateiros_fervedouros",
      "visit_window_hint": "morning",
      "road_ref_km": null,
      "notes": "Corredor norte TO-110" }
  ]
}
```

| Campo | Tipo | Classe | Regra |
|---|---|---|---|
| `cluster_id` | enum | `publico` | `ponte_alta \| mateiros_dunas_pej \| mateiros_fervedouros \| sao_felix \| novo_acordo_retorno \| lizarda_norte \| taquarucu_pre` — nomes derivados da seed §2, alinhados aos `corridor` da matriz; o **rótulo da região é público por natureza** |
| `place_slug` | string | `publico` | Slug canônico — resolve por `JALAPAO_PLACE_ALIASES`/`normalizePlaceSlug`, mesma chave da matriz viária |
| `visit_window_hint` | enum | `publico` | `early_morning \| morning \| afternoon \| sunset \| night_exclusive \| all_day` — derivado de `operating_hours`/`capacity_shifts`; usado **só** para filtro temporal (§4 passo 4), não exibido como horário preciso |
| `road_ref_km` | number \| null | `operacional` | Km de referência da sede do cluster (checagem de sanidade da matriz) — nunca projetado |
| `notes` | string \| null | `operacional` | Nota de curadoria — nunca projetada |

**Regras da tabela:**

- Atrativo sem linha na tabela: `cluster_id=null` — não bloqueia cadastro
  nem exibição própria; só não aparece como *sugestão* nem gera bloco de
  região (omissão honesta, §4 passo 2).
- `night_exclusive` marca atrativo de banho noturno restrito a hóspedes
  (Bela Vista 18h–8h; Por Enquanto 18h–22h + 6h–8h — seed §4): **sempre
  exibe selo "exclusivo hóspedes"** e nunca conta como sugestão para
  não-hóspede (salvaguarda P6).
- Homônimos resolvidos no seed entram já desambiguados:
  `prainha-rio-novo-ponte` (TO-255/Comunidade Rio Novo) vs
  `prainha-rio-novo-velha` (matriz `apa_rio_novo`, 14 km da C. da Velha)
  — seed §8. Atrativos sem coordenada confiável (Jatobá, Licuri,
  Buritizinho, Encanto, Veredas, C. do Prata, Jalapinha, Escorrega
  Macaco) **não entram** até GPS de campo — divergência registrada, não
  inventada (§12).

### 2.2 `jalapao_road_segments` — expansão de cobertura (novo `matrix_version`)

Mesmo schema `RoadSegment` (`from_slug`, `to_slug`, `road_distance_km`,
`travel_time_min`, `surface`, `corridor`, `notes`) — bump de
`matrix_version` (hoje `2026.11.22`, 24 segmentos) e espelho 1:1
`data/routes/` ↔ `hub/src/lib/jalapao-roads.ts` preservado.

| Corredor novo | Segmentos a curar (base seed §2/§7.1b) |
|---|---|
| `ponte_alta` | `canion-sussuapara ↔ ponte-alta` (~16 km); `canion-sussuapara ↔ pedra-furada` (~30 km / ~50 min); `pedra-furada ↔ lagoa-do-japones` (~82 km / ~2h) |
| `novo_acordo_retorno` | `sao-felix ↔ serra-da-catedral` (~29,6 km); `serra-da-catedral ↔ ponte-rio-sono` (~21 km); `ponte-rio-sono ↔ poco-encantado` (~23 km); `sao-felix ↔ poco-encantado` (~73,4 km — trilha Wikiloc §8) |
| `taquarucu_pre` | `palmas ↔ roncadeira` (~38 km asfalto, TO-030); `roncadeira ↔ cachoeira-do-evilson` (~11 km terra) |
| `apa_rio_novo` (norte) | `sao-felix ↔ cachoeira-da-velha` via Lizarda (~120 km — alternativa ao corredor Mateiros, seed §2.6) |

**Regras de curadoria:** distâncias declaradas como *curadas/estimadas*
(o fator `1,4×/30 km/h + 5 min` do fallback é heurística — recalibrar com
tracks Wikiloc/OSM na próxima janela de campo, seed §8); `routeSource`
sinaliza `curated_matrix` vs `estimated_4x4_coords` em toda projeção (§3);
aliases novos seguem o padrão `JALAPAO_PLACE_ALIASES` existente
(`lagoa-do-japones`/`lagoa-do-japones-pindorama`, `roncadeira`/`roncador`
após desambiguação de campo — seed §8).

## 3. `NearbyPlaceView` — projeção pública (espelho de `QueuePositionView`)

Item da lista pública — **somente** campos `publico`; a resposta nunca
carrega `latitude`, `longitude`, `tablet_id`, `group_id`, `id` de
registro, `queue_token` alheio nem qualquer referência `*_ref` enumerável
(padrão QUEUE-01/`public-place-content` §15-P6; salvaguarda P4).

| Campo | Tipo | Classe | Origem / regra |
|---|---|---|---|
| `placeId` | string | `publico` | ID opaco público do atrativo (mesma chave do `public_place_profile`) — chave de consulta, **não** o `id` interno do PocketBase |
| `name` | string | `publico` | `places.name` |
| `type` | enum | `publico` | `PlaceType` público (`fervedouro`, `cachoeira`, `praia_fluvial`, `atrativo_cultural`, `fazenda`, `chacaras`, `loja`, `restaurante`, `pousada`) — `barreira_controle` nunca chega aqui |
| `region` | string | `publico` | `label` do `cluster_id` ("Corredor de fervedouros de Mateiros") — região **declarada**, nunca coordenada |
| `roadDistanceKm` | number | `publico` | `resolveRoadTravel` — km de estrada 4x4; `null` impossível no item listado (sem rota → item omitido, §4 passo 3) |
| `travelTimeMin` | number | `publico` | Idem — minutos 4x4 incl. buffer de embarque |
| `surface` | enum | `publico` | `areia_4x4 \| terra_batida \| asfalto_misto` → rótulo "estrada de areia 4x4" |
| `routeSource` | enum | `publico` | `curated_matrix \| estimated_4x4_coords` — honestidade da origem do número (estimativa rotulada como estimativa) |
| `operatingState` | enum | `publico` | `open \| paused \| full \| closed \| unknown` — derivação de `status.operating_state` (`public-place-content` §4): `places.status`, aviso vigente, horário/`capacity_shifts`, lotação |
| `flowBand` | enum | `publico` | `calm \| moderate \| busy \| at_limit` — mesma faixa de `flow.flow_band` (`public-place-content` §5), derivada de `occupancyRatio`/`dailyQuotaRatio`/`queue_groups` do `PlaceWithStats` |
| `situation` | enum | `publico` | `livre \| movimentado \| lotado \| sem_registro \| fechado` — mesma `SituationLevel` da lista/telão (`buildSituationMap`), passada pelo chamador; ausente → `sem_registro`. É o que a UI exibe; `flowBand` fica restrito aos gates do modo `suggest` (2026-12-13) |
| `straightKm` | number \| null | `publico` | Linha reta âncora→candidato (haversine, 1 casa), calculada no servidor — a view continua sem coordenadas (P4) |
| `roadReliable` | boolean | `publico` | `true` só com `routeSource=curated_matrix` e estrada ≥ 98% da linha reta. `false` → UI mostra "Tempo pela estrada indisponível" (estimativa por coordenadas ou trecho incoerente, ex. Buritis→Macaúbas 9,5 km × 12,1 km em linha reta) |
| `lastEntry` | string \| null | `publico` | Fim da entrada de hoje ("17:30", BRT), sem texto: a tela monta o rótulo no idioma do visitante |
| `window` | string \| null | `publico` | Janela vigente legível ("entrada até 17h30", "banho noturno — só hóspedes", "nascer do sol") — derivada de `capacity_shifts`/`operating_hours`/`visit_window_hint`; `null` honesto quando não há janela declarada |
| `meta` | object | `publico` | `source_role=sistema`, `source_label="Cálculo operacional"`, `verification_level=none`, `updated_at`, `update_cadence=realtime`, `stale_after=updated_at+PT5M` — contrato §7 de `public-place-content` |
| ~~`latitude`/`longitude`~~ | — | `operacional` | **NUNCA** no payload (princípio 4; §3 `geo`) |

Resposta do endpoint (§5.1) adiciona o envelope de região:

```json
{
  "region": { "cluster_id": "mateiros_fervedouros",
              "label": "Corredor de fervedouros de Mateiros" },
  "anchor": { "placeId": "plc_synth07", "name": "Fervedouro do Ceiça",
              "operatingState": "full", "flowBand": "at_limit" },
  "places": [
    { "placeId": "plc_synth09", "name": "Fervedouro Buritis",
      "type": "fervedouro",
      "region": "Corredor de fervedouros de Mateiros",
      "roadDistanceKm": 6.5, "travelTimeMin": 15, "surface": "areia_4x4",
      "routeSource": "curated_matrix",
      "operatingState": "open", "flowBand": "moderate",
      "window": "entrada até 18h",
      "meta": { "source_role": "sistema", "source_label": "Cálculo operacional",
                "verification_level": "none",
                "updated_at": "2026-12-08T17:12:00Z",
                "update_cadence": "realtime",
                "stale_after": "2026-12-08T17:17:00Z" } }
  ],
  "generatedAtIso": "2026-12-08T17:12:04Z",
  "updatedAtIso": "2026-12-08T17:12:04Z"
}
```

`anchor` espelha estado/faixa da âncora (contexto do bloco) — nunca
posição de fila nem dados do grupo.

## 4. Algoritmo de proximidade — ordem de precedência

Motor único `resolveNearbyPlaces(anchor, candidates, mode, options)` —
reusa `evaluateRedirectCandidate`/`resolveRoadTravel`/`resolveCommunityApprovalStatus`;
**não** reimplementa regras.

1. **Filtro duro (toda chamada, todo modo):**
   - `places.status === 'active'` (trava 1 do AUD-4 — `pending`/`rejected`/
     `archived` nunca listam; é o elo automático demanda↔governança, §1-6);
   - `filterPublicSafePlaces`: `public_layer_visibility ∈
     {restricted_community, blocked_private_residence}` → fora;
   - `resolveCommunityApprovalStatus ∈ {rejected, pending}` quando
     `requires_community_approval` (ou território comunitário) → fora
     (CLPI / Lei 15.180/2025);
   - `type === 'barreira_controle'` → fora (posto TTS não é atrativo);
   - `id === anchor.id` → fora.
2. **Cluster (definição de "perto"):** candidatos do **mesmo
   `cluster_id`** da âncora primeiro; vizinhos de corredor adjacente só
   quando há **segmento curado** ligando os dois clusters dentro do teto
   do modo. Sem `cluster_id` na âncora ou no candidato → candidato fora
   da lista (omissão honesta, não extrapola).
3. **Resolução de viagem:** `resolveRoadTravel` → matriz curada →
   fallback `haversine × 1,4 / 30 km/h + 5 min` → `null` honesto sem
   rota. `null` ou acima do teto do modo → fora.
4. **Janela temporal (BRT):** filtra/rebaixa o que não cabe no dia —
   `now_BRT + travelTimeMin + buffer_de_permanencia ≥ fim_da_janela_entrada`
   → item sai ou projeta `operatingState=closed` + `window` expirada
   (nunca sugestão ativa). `night_exclusive` exige selo "exclusivo
   hóspedes" e é excluído da sugestão para não-hóspede.
5. **Ordenação e modo:**
   - `mode=discovery` (padrão — "o que mais tem na região"): elegíveis por
     `travelTimeMin` asc, tie-break `roadDistanceKm` + nome `pt-BR`; o
     filtro `same-type` **relaxa** (descoberta é cross-type — ver §1-2);
     cota/ocupação **não** é gate (o painel mostra a faixa de fluxo,
     não esconde atrativo cheio).
   - `mode=suggest` (`/fila` `exited` + âncora `at_limit`/`closed` —
     "para onde agora"): aplica adicionalmente os tetos AUD-4
     (`dailyQuotaRatio ≤ 0,80`, `occupancyRatio < 0,70`) e ordena pelo
     `score` anti-concentração existente — ainda assim **lista**, não
     direciona (§1-3).

**Parâmetros por modo — constantes separadas, nunca misturadas:**

| Constante | `discovery` | `suggest` (redirect herdado) |
|---|---|---|
| Teto de estrada | `MAX_DISCOVERY_ROAD_KM = 60` | `MAX_REDIRECT_ROAD_KM = 35` |
| Teto de tempo 4x4 | `MAX_DISCOVERY_TRAVEL_MIN = 90` | `MAX_REDIRECT_TRAVEL_MIN = 60` |
| Mesmo tipo | não (cross-type) | não (cross-type no painel; `incompatible_type` segue valendo na diretriz operacional interna) |
| Cota ≤80% / ocupação <70% | não gate (exibido como faixa) | **gate** (regra AUD-4) |

O teto de descoberta (≤60 km/≤90 min) cobre o "mesmo dia" real do
Jalapão (ex.: fervedouros↔C. da Formiga ~30 km) e já exclui o
intermunicipal Mateiros↔São Félix (64–82 km/120–155 min — inviável,
seed §2). Os tetos de redirect **não** mudam — a diretriz operacional de
`getOperationalDirective` continua com 35 km/60 min.

## 5. Superfícies

### 5.1 `GET /api/fila/regiao?place=<slug>` — endpoint novo (Hub)

| Aspecto | Regra |
|---|---|
| Query | `place` = slug canônico ou ID opaco público — **nunca** coordenada; formato inválido → `400` |
| Resposta | Envelope §3 (`region`, `anchor`, `places[]`, `generatedAtIso`); `404` quando o atrativo não existe/sem cluster; `502` em falha de backend (padrão `/api/fila/posicao`) |
| Cache | `Cache-Control: no-store` + `export const dynamic = 'force-dynamic'` — dado volátil, mesmo padrão das rotas `/api/fila/*` |
| Sanitização | Projeção §3 é o único caminho — a rota nunca devolve o registro `places` cru (mesmo papel de `queue-position.ts` sobre `visits` de regra aberta) |
| Derivação | `places` (catálogo) + `PlaceWithStats` (ocupação/cota do dia) + `place_clusters` + `jalapao_road_segments` — nenhuma fonte nova de verdade |
| Modo | `?mode=discovery` (default) \| `suggest`; superfícies escolhem o modo pelo contexto (§5.2) |

### 5.2 Bloco "Na região agora" — `/fila/[token]` e `/fila`

| Estado do ticket (`QueueViewStatus`) | Comportamento do bloco |
|---|---|
| `queued` | Bloco **passivo** abaixo do cartão de posição: título "Na região agora", lista completa do envelope `mode=discovery` — a espera é o momento da pergunta "o que mais tem por aqui?" (dor nº 1, RELATOS) |
| `visiting` | Idem `queued` |
| `exited` | Título **"Para onde agora"**, `mode=suggest` — sugestão ativa com tetos AUD-4 + score anti-concentração; cada item mostra distância/tempo 4x4, faixa de fluxo e janela |
| `not_found` | Bloco ausente |

- Âncora = `place` da query (lookup por código) ou `atrativo` do registro
  dono do `queue_token` — resolve o `placeId` opaco; **nunca** GPS do
  browser (salvaguarda P8).
- Mesmo polling de 20 s do `QueueStatusClient` (dois fetches no mesmo
  tick ou um envelope combinado — decisão de implementação; o contrato
  só exige coerência temporal com `updatedAtIso`).
- Item é **linha de dados, não botão de rota**: nome + tipo + "X km · ~Y
  min 4x4" + selo de estado + janela + "exclusivo hóspedes" quando
  aplicável. Sem link de navegação externo (não prometer mapa na
  estrada sem sinal); toque pode abrir detalhe do próprio item.

### 5.3 Faixa territorial — `/tv` (TV-1) e `/tv?place=`

- Faixa **"Na região agora"** no rodapé/lateral do `TvTerritoryView` e do
  `TvPlaceView` — lista resumida do `mode=discovery` da âncora (ou do
  território quando sem foco), tipografia e contraste do telão escuro
  (números ≥48 px, `prefers-reduced-motion`, zero emojis).
- **Sem carrossel** — diretriz anti-carrossel de `NOTES-UI-TV.md` §1:
  faixa estática com rotação de conteúdo somente via atualização de
  dados, nunca animação de troca forçada.
- No modo `?place=` com âncora `at_limit`: a **diretriz de
  redirecionamento já existente** (`getOperationalDirective` +
  `selectEcologicalRedirect`, same-type, 35 km/60 min) **permanece
  inalterada** — a faixa adiciona a lista ampliada por cluster ao lado,
  não substitui a diretriz. O painel é contextual; a trava operacional é
  a mesma.

### 5.4 App tablet (operador) — `nearbyPlaces(placeId)`

- `PlaceProvider.nearbyPlaces(placeId)` computa **100% local**: catálogo
  `active` do Hive + `place_clusters` + seed da matriz viária
  (`data/routes/jalapao_road_segments_v1.json` empacotado como asset ou
  sincronizado) — mesmo desenho iOverlander do seed §5, sem rede.
- Âncora = `activeSessionPlaceId`; GPS do tablet só calibra internamente
  (`isValidJalapaoCoordinate`); com PocketBase inalcançável a lista vem
  do Hive com selo **"região atualizada às HH:MM"** de
  `SyncStats.lastSyncAt` — sem matriz nem coordenada, omissão honesta
  (salvaguarda P7).
- Serve ao gestor/monitor para responder verbalmente ("o que mais tem
  perto?") — o mesmo endpoint/dataset do Hub alimenta o painel do gestor.

### 5.5 Gestor/Hub interno

Reusa `TerritoryOverview`/`OccupancyGrid` + a faixa §5.3 — nenhuma visão
nova de dados; a projeção `NearbyPlaceView` é o contrato único entre
superfícies.

## 6. Modo interim (PocketBase/Hive) — mapeamento

A API v1 não existe (GH-116 é scaffold); no interim a camada pública vive
**no Hub** (já é o caso de `/api/fila/posicao`) e a camada offline vive
**no tablet**:

| Peça do contrato | Implementação interim |
|---|---|
| `place_clusters` | `data/routes/jalapao_place_clusters_v1.json` versionado; Hub lê como módulo; app recebe via asset/sync (mesmo padrão da matriz) |
| Matriz expandida | `data/routes/jalapao_road_segments_v1.json` + espelho `jalapao-roads.ts` — bump `matrix_version` único nos dois lados |
| `GET /api/fila/regiao` | Rota Next.js (`force-dynamic`, `no-store`) sobre `pb` direto + `resolveRoadTravel` — mesmo padrão de `/api/fila/posicao` |
| Estados/faixas | `PlaceWithStats` derivado de `visits`/`place_visits` do dia BRT — os enums `operatingState`/`flowBand` são os do `public_place_profile` (PROPOSED), aqui derivados no interim sem read model dedicado (divergência registrada: o read model canônico §2–§5 do contrato #90 ainda não existe) |
| Offline do app | Hive `places` + `syncDownActivePlaces` (60 s) + seed/manifesto da matriz e clusters — selo `lastSyncAt` |
| Divergência interim | `FORBIDDEN_*`/tetos são validações do motor no Hub/app; `suggest` não é diretriz operacional, é só ordenação de lista pública — a diretriz `getOperationalDirective` não muda |

## 7. Relação com o baseline legado (sem migração aqui)

| Existente | Leitura neste contrato |
|---|---|
| `jalapao-roads.ts` + `jalapao_road_segments_v1.json` (24 seg, `2026.11.22`) | Fonte de verdade de viagem — expande com `matrix_version` novo, nunca regra paralela |
| `ecological-redirect.ts` (AUD-4: 80%/70%/35 km/60 min, CLPI, `barreira_controle`, score) | Motor reusado — descoberta = mesmo motor, parâmetros próprios, `same-type` relaxado |
| `queue-position.ts`/`QueuePositionView` | Padrão de projeção sanitizada espelhado por `NearbyPlaceView` |
| `/api/fila/posicao`, `/api/fila/locais` | Irmãs do novo `/api/fila/regiao` — `no-store`, `force-dynamic`, sanitização na rota |
| `QueueStatusClient` (`/fila/[token]`, `/fila`, polling 20 s) | Superfície que hospeda o bloco "Na região agora" |
| `TvTerritoryView`/`TvPlaceView` + `getOperationalDirective` | Hospedam a faixa territorial; diretriz de redirect interna intocada |
| `PlaceProvider.syncDownActivePlaces` (Hive, 60 s) | Catálogo offline completo — base do `nearbyPlaces` local |
| `normative_capacities.capacity_shifts` (IN 02/2024: Dunas 06h–10h/14h–17h30; Serra 05h–09h/14h–16h) | Fonte da janela temporal (§4 passo 4) — tolerância 15 min da norma |
| `filterPublicSafePlaces`/`resolveCommunityApprovalStatus` | Filtro duro herdado (§4 passo 1) — regressão CLPI é aceite |
| `hub/src/lib/tz.ts` (`America/Sao_Paulo`) | Helpers BRT obrigatórios na janela e nos rótulos |
| `places.latitude/longitude` (`operacional`) | Só alimentam `resolveRoadTravel` internamente; nunca saem |

## 8. Salvaguardas verificáveis (aceite PROX-01 — os 10 critérios do SPEC-SEED)

| # | Regra | Verificação |
|---|---|---|
| P1 | Âncora `fervedouro-da-ceica` → lista só `mateiros_fervedouros` + vizinhos curados ≤90 min, ordenada por `travelTimeMin`; `fervedouro-bela-vista` (72 km/135 min, `intermunicipal`) **não** aparece em "combina hoje" | Teste do motor + snapshot da resposta |
| P2 | `cachoeira-da-velha` **nunca** aparece como sugestão a partir de atrativo `mateiros_*` (152 km/210 min reais) | Caso de teste dedicado |
| P3 | `place` com `public_layer_visibility ∈ {restricted_community, blocked_private_residence}` ou `community_approval ∈ {rejected, pending}` (quando `requires_community_approval`) **nunca** aparece — espelha `resolveCommunityApprovalStatus` | **Teste de regressão CLPI obrigatório** |
| P4 | Payload `/api/fila/regiao` não contém `latitude`, `longitude`, `tablet_id`, `group_id`, `id` de visitas — anti-enumeração/LGPD (padrão QUEUE-01) | Verificação de schema da resposta |
| P5 | Dunas às 17h20 BRT → item `closed`/`window_expired` ou omitido — nunca sugestão ativa (IN 02/2024, tolerância 15 min) | Teste de borda de janela |
| P6 | `night_exclusive` exibe selo "exclusivo hóspedes" e não conta como sugestão para não-hóspede | Revisão de filtro + projeção |
| P7 | Offline: PB inalcançável → app devolve lista do Hive + selo "atualizado às HH:MM"; sem matriz nem coordenada → omissão honesta (não inventa) | Teste offline do `nearbyPlaces` |
| P8 | Sem GPS do turista em `/fila`, telão e "Na região": âncora = atrativo; **nunca** geolocalização do browser (zero-PII, LGPD art. 6º III). Única exceção: "Perto de mim" em `/atrativos`, só no navegador ([ADR 0003](../adr/0003-perto-de-mim.md)) | Revisão de código + teste de origem da âncora + e2e de não-vazamento da coordenada |
| P9 | `barreira_controle` nunca listado (posto fiscal não é atrativo) | Assert no filtro duro |
| P10 | Massa: snapshot do catálogo ~25 atrativos seedados; cada cluster produz ≥1 candidato válido; resposta API <300 ms local | Teste de massa + medida de latência |

## 9. Fase 2 registrada (não implementar na v1)

- `cluster_id`/`visit_window_hint` como campos de `places` (migration +
  regeneração do adapter Hive com justificativa própria) — a tabela
  declarativa cobre a v1.
- Compartilhamento da região com `agencia_guia` (feed de roteiro do dia —
  canal dominante das ofertas, decisão OFR-01-c; depende de modelagem de
  "comboio" para mitigar efeito rebote).
- Recalibração da matriz com tracks de campo (Wikiloc/OSM) e GPS coletado
  pelo próprio app; seed dos atrativos sem coordenada confiável (§2.1).
- "Modo estrada" PWA cache-first da lista já vista (fora do Wi-Fi do
  atrativo não há promessa de dado novo — premissa §1-9).

## 10. Plano de validação

1. Revisão doc: links locais resolvidos; padrão dos contratos vizinhos;
   zero artefato executável novo; mudança exclusivamente documental.
2. Conferência campo a campo §3 contra `ACCESS_MATRIX.md` §2
   (`publico`/`operacional`/`pii`) — incluindo P3/P4/P8.
3. Checklist de salvaguardas §8 item a item (P1–P10) contra o motor e as
   rotas na implementação.
4. Revisão cruzada: seed §SPEC-SEED (modelo/algoritmo/superfícies),
   `public-place-content` §3/§4/§5/§7 (`geo`, estados, faixas, `meta`),
   `queue-notification` (superfície `/fila`), `NOTES-UI-TV` (sem
   carrossel), TIMEZONE_POLICY (BRT), `jalapao-roads.ts`/
   `ecological-redirect.ts` (parâmetros reais vs. citados).

## 11. Fora de escopo

- Implementação de endpoint, bloco `/fila`, faixa `/tv`, `nearbyPlaces` do
  app ou qualquer código — tarefas seguintes da fila.
- Alteração de `public-place-content.md` (enums reutilizados, não
  reescritos) e de qualquer outro documento.
- Alteração dos tetos AUD-4 do redirect interno (35 km/60 min — descoberta
  tem parâmetros próprios, §4); mudança na diretriz
  `getOperationalDirective`.
- Georreferenciação de campo dos atrativos sem coordenada confiável e
  desambiguação Ceiça/Roncador — `#manual` de campo (seed §8, ação 3).
- Navegação/rota guiada, mapa/tile, push na estrada, ranking/IA —
  anti-concentração e honestidade são princípios (§1-3, §1-9).
- Cartografia/DRP — domínio separado.
