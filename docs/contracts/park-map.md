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
| Posição do turista (GPS do browser) | PII — LGPD art. 6º III | **nunca** (inalterado — P8 do PROX-01) |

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
  lat-lon de atrativos `publico`/faixa/estado; geometrias estáticas servidas
  como assets públicos cacheáveis.
- M3 — offline/degradação: sem tiles, vetores continuam; mensagem honesta.
- M4 — performance: primeira renderização do mapa <2s no Wi-Fi do atrativo
  em celular médio (medir e registrar).
- M5 — marcadores refletem faixa de fluxo ao vivo coerente com a lista
  "Na região agora" (mesma fonte `PlaceWithStats`).
