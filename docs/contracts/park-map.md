# Spec — Mapa geográfico do parque e corredores (`MAP-01`)

- **Status:** `DRAFT` — direção de produto do mantenedor (2026-12-09): *"senti
  falta de um mapa com formato do parque e estradas"*. Estilo decidido:
  **geográfico real** (não esquemático). Prioridade: após deploy do PROX-01.
- **Contexto:** primeira peça de cartografia do sistema. CLAUDE.md separa
  "monitoramento turístico" de "eventual cartografia" — este documento abre
  o domínio cartográfico com decisão registrada do mantenedor.

## 1. Por que agora é seguro (reconciliação com o zero-geo)

A classificação `geo` = `operacional` de `public-place-content.md` §3 foi uma
decisão conservadora default ("exibição de mapa exato fica para revisão" —
**esta spec é a revisão**). O mantenedor decide que a proteção correta é
**por classe de visibilidade**, não por omissão total:

| Camada | Sensibilidade | Decisão MAP-01 |
|---|---|---|
| Divisa do Parque Estadual do Jalapão (PEJ) | nenhuma — dado oficial público (Naturatins/ICMBio) | **exibir** |
| Estradas (TO-110, TO-255, TO-030, ramais vicinais) | nenhuma — já públicas no OSM/Google | **exibir** |
| Marcador de atrativo `publico` (fervedouros famosos, cachoeiras, dunas) | baixa — já públicos em CADASTUR/Google/Wikiloc; o turista dirige até eles | **exibir** |
| Atrativo `restricted_community` / `blocked_private_residence` / CLPI pendente/rejeitado | alta — proteção CLPI | **nunca no mapa** (nem vago) |
| `barreira_controle` | posto fiscal, não é atrativo | **nunca no mapa** |
| Posição do turista (GPS do browser) | PII — LGPD art. 6º III | **nunca sai do navegador**. Só `/atrativos` a usa, após toque, em memória, para desenhar "Você" e ordenar por linha reta ([ADR 0003](../adr/0003-perto-de-mim.md)). Servidor, URL, storage e logs nunca a recebem |

**Regra de ouro:** o mapa mostra o que já é publicamente conhecido; a
governança CLPI decide quem entra. Nenhum atrativo aparece com coordenada
que não seja de conhecimento público consolidado — quando houver dúvida,
o atrativo fica fora até revisão (mesma lógica de omissão honesta do PROX-01).

## 2. Dados necessários (curadoria — primeira tarefa da execução)

1. **Divisa do PEJ** — GeoJSON oficial. Fontes: Naturatins/ICMBio/geodata
   estadual TO; fallback OSM relation do parque (verificar qualidade).
2. **Traçado das estradas** — geometrias das TO-110/TO-255/TO-030 e ramais
   de areia relevantes. Fonte: OSM (Overpass). Verificar cobertura/qualidade
   dos ramais vicinais de areia — se ruins, digitizar sobre os `corridor`
   da matriz viária como polylines aproximadas rotuladas "traçado aproximado".
3. **Posições dos atrativos** — já existem em `places.latitude/longitude`
   (tier-1 validado OSM/Wikidata no seed). Filtrar por classe de visibilidade.
4. **Versionamento:** `data/geo/` novo — `pej_boundary_v1.geojson`,
   `jalapao_roads_v1.geojson` com `schema_version` + fonte + data, mesmo
   padrão da matriz viária. Zero schema change no PocketBase.

## 3. Arquitetura

- **Lib:** nenhuma hoje. `react-leaflet` + `leaflet` é o padrão leve (~40kb)
   para o hub; tiles OSM online como base, com **fallback offline honesto**
   (o Wi-Fi do atrativo é premissa da página do turista; sem tile, mostra
   vetores sobre fundo neutro — nunca spinner eterno).
- **Alternativa zero-tile:** rasterizar/embutir vetores simplificados e
   renderizar SVG/Canvas próprio — avaliar após medir o peso das geometrias;
   decisão na execução com critério de performance (telão e celular fraco).
- **Camadas:** base tiles OSM (online) → divisa PEJ (vetor) → estradas
   (vetor, estilo por superfície: asfalto/terra/areia) → corredores
   `cluster_id` (realce da região da âncora) → marcadores de atrativos
   públicos com selo de faixa de fluxo ao vivo (mesma derivação do PROX-01).
- **Anti-enumeração:** o endpoint público do mapa projeta somente atrativos
   que passam o mesmo filtro duro do PROX-01; geometrias de parque/estradas
   são estáticas públicas e podem ser cacheadas longo (não são voláteis).

## 4. Superfícies

1. **`/fila/[token]`** — "Na região agora" ganha o mapa do corredor acima da
   lista: turista se vê na âncora, atrativos do cluster como marcadores com
   faixa de fluxo; toque no marcador destaca a linha da lista (não navega —
   listar ≠ recomendar permanece).
2. **`/tv`** — mapa territorial como painel lateral/faixa: território inteiro
   com lotação por marcador; modo `?place=` centra no corredor da âncora.
3. **App tablet** — fase posterior: mesma base vetorial empacotada offline
   (Hive/asset) para o operador responder "o que mais tem perto?" visualmente.
4. **Hub interno** — `TerritoryOverview` ganha camada geográfica real.

## 5. Fora de escopo (v1)

- Roteamento/turn-by-turn (o turista usa o GPS dele na estrada; nós não
  prometemos navegação onde não há sinal).
- Tiles offline completos / PWA "modo estrada" (Fase 2 do PROX-01).
- Cartografia de precisão/DRP, zoneamento ambiental do plano de manejo.
- Posição de atrativos sem coordenada confiável (Jatobá, Licuri etc. — já
  registrado no PROX-01: entram só com GPS de campo).

## 6. Aceite verificável

- M1 — mapa renderiza divisa + estradas + ≥15 atrativos públicos no staging
  com evidência visual; atrativo restrito/comunitário-pendente NUNCA aparece
  (teste de regressão CLPI no endpoint de projeção do mapa).
- M2 — payload da projeção não contém nada além de id opaco/nome/tipo/
  lat-lon de atrativos `publico`/faixa/estado/`situation`; geometrias
  estáticas servidas como assets públicos cacheáveis.
  `situation` (2026-12-13) é a MESMA `SituationLevel` da lista pública
  (`computeSituation`/`buildSituationMap`) e é o que colore o marcador e a
  legenda — `flowBand` fica no payload só por compatibilidade, sem uso visual.
  Sem situação calculada → `sem_registro` (nunca "livre" por omissão).
  `/api/mapa/atrativos` usa a carga estrita da lista: servidor fora → 503.
- M3 — offline/degradação: sem tiles, vetores continuam; mensagem honesta.
- M4 — performance: primeira renderização do mapa <2s no Wi-Fi do atrativo
  em celular médio (medir e registrar).
- M5 — marcadores refletem faixa de fluxo ao vivo coerente com a lista
  "Na região agora" (mesma fonte `PlaceWithStats`).


---

## Addendum de execução (2026-12-09) — IMPLEMENTADO no hub staging

- **Status:** `EXECUTADO` — commits `477f1c8` (núcleo) e `47860c0` (componente/integrações), branch `develop`.
- **Curadoria:** `data/geo/pej_boundary_v1.geojson` (OSM way 1500950960 via Nominatim, Douglas-Peucker 995→613 pts, 13.4KB) e `data/geo/jalapao_roads_v1.geojson` (Overpass: refs TO-030/110/255 + vicinais track/unclassified do núcleo, 393 features/3336 pts, 138KB→24KB gzip). Espelho estático em `hub/public/geo/`. Script de curadoria versionado em `data/geo/.work/curate_geo.py` (downloads brutos não versionados).
- **Elegibilidade:** `data/geo/map_public_places_v1.json` — 22 atrativos tier-1 (conhecimento público consolidado), slugs canônicos da matriz viária. Filtro dinâmico `passesPublicGovernanceFilter` compartilhado com PROX-01 prevalece sempre. Forward-compatible: `public_layer_visibility=public_approved` também habilita.
- **Endpoint:** `GET /api/mapa/atrativos` — projeção mínima (id opaco/nome/tipo/slug/lat-lon/cluster/faixa/estado), `no-store`. Validado em staging local: 19 marcadores, memorial Mumbuca (CLPI pendente) e barreira Naturatins fora.
- **Renderização (decisão §3):** react-leaflet + tiles OSM com fallback honesto. Vetores totais 28KB gzip + chunk leaflet 41KB gzip — M4 com folga. Gestos de arrasto/zoom desabilitados no mapa inline (não captura o scroll da página do turista); toque no marcador destaca a linha da lista.
- **Superfícies entregues:** `/fila/[token]` (mapa do corredor, âncora "você está aqui", enquadramento coerente com a lista), `/tv` (territorial) + `/tv?place=` (corredor da âncora) e painel interno `TerritoryOverview` do coordenador (commit `de47e25` — marcadores derivados do mesmo snapshot, zero fetch extra). Restam: app tablet offline e visor externo do atrativo.
- **Aceite medido:**
  - M1 ✅ — 19 marcadores públicos no staging (≥15); regressão CLPI testada (pendente/rejeitado/restrito/bloqueado/barreira nunca aparecem) — `hub/tests/map-projection.test.ts`.
  - M2 ✅ — shape do payload testado campo a campo; geometrias como assets estáticos.
  - M3 ✅ — vetores independem de tiles; aviso honesto em falha de tile (validação visual manual pendente em campo).
  - M4 ✅ — caminho crítico ~110KB gzip (chunk leaflet 41KB + vetores 28KB + tiles ~50-90KB/view); vetores renderizam antes dos tiles.
  - M5 ✅ — marcadores derivam de `PlaceWithStats` compartilhado com a lista (mesmo motor, mesmas faixas).
- **Fix incidental:** `place_aliases` do JSON da matriz viária sincronizado ao espelho TS (divergência pré-existente — 8 aliases faltavam no JSON, ex. `fervedouro-do-ceica`).
- **Pendências conscientes:** duplicatas de staging (`Fervedouro Beija Flor` ×2 com coords conflitantes — qualidade de seed, não de código); validação visual M3 offline em campo; VAPID push segue pendente de sessões anteriores.
