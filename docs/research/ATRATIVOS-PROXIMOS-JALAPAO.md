# Relatório — "Atrativos Próximos" no Jalapão Monitor (M2-PROX)

> **Status:** pesquisa concluída. **Não consegui gravar `docs/research/ATRATIVOS-PROXIMOS-JALAPAO.md`** — estou em modo Explore (somente leitura), sem permissão de escrita. O conteúdo completo segue abaixo em markdown para o agente pai salvar. Nenhum código foi escrito.

---

## 0. Achado central (muda o escopo da feature)

A feature "perto de mim" **já existe em parte no código**, com nome diferente. Três peças presentes hoje:

1. **Matriz viária real versionada** — `hub/src/lib/jalapao-roads.ts` (espelho 1:1 de `data/routes/jalapao_road_segments_v1.json`, `matrix_version: "2026.11.22"`): 24 segmentos curados `from_slug → to_slug` com `road_distance_km`, `travel_time_min`, `surface` (`areia_4x4|terra_batida|asfalto_misto`) e `corridor` (`mateiros_norte_to110`, `sao_felix_to110`, `intermunicipal_mateiros_sao_felix`, `intermunicipal_mateiros_apa_oeste`, `apa_rio_novo`, `pej_dunas`). Fallback documentado: `haversineKm × 1,4` (tortuosidade) ÷ `30 km/h` + `5 min` de embarque (`resolveRoadTravel`, linhas 329–383).
2. **Trava ecológica de redirecionamento (AUD-4/Anexo XII)** — `hub/src/lib/ecological-redirect.ts`: `selectEcologicalRedirect` com tetos **≤35 km de estrada, ≤60 min, cota diária ≤80%, ocupação <70%**, exigência `same type`, exclusão de `barreira_controle`, e verificação CLPI/`public_layer_visibility`. Já renderizado no dashboard (`TerritoryOverview`, `OccupancyGrid`) e no telão `/tv` (ver `docs/design/NOTES-UI-TV.md` — "diretriz de redirecionamento").
3. **Cache offline do catálogo completo** — `lib/providers/place_provider.dart:181` (`syncDownActivePlaces`, timer de 60s, linhas 143–151): **todo `place` com `status="active"` já vive no Hive do tablet com `latitude`/`longitude`**, sem precisar de internet. É o equivalente ao "set of places" do iOverlander.

**Conclusão:** M2-PROX não é "criar proximidade do zero" — é **expor** a proximidade que a trava ecológica já computa internamente, relaxar a restrição `same-type` para descoberta turística, e levar a matriz viária para o cache offline do app. As lacunas reais são: (a) a matriz cobre ~14 atrativos e zero atrativos de Ponte Alta/Novo Acordo/Taquaruçu/Lizarda; (b) `/fila` e `/tv` não exibem lista de proximidade para o turista; (c) o contrato público (`public-place-content.md`, PROPOSED) mantém `geo` fora da classe `publico` — proximidade pública precisa ser por região/corredor declarado + km de estrada, não por coordenada exata.

---

## 1. Lista oficial de atrativos do PEJ — existe dataset com coordenadas?

**Sim, e em três camadas independentes.**

### 1.1 Plano de Manejo do PEJ (2003/2004 — fonte primária oficial)

O inventário oficial (Encarte 1, baseado no levantamento PROECOTUR-MMA) lista cada atrativo com **tipo, coordenada S/W, distância da sede municipal, condição de acesso, infraestrutura e descrição**. Publicado pela MRS Estudos Ambientais (dez/2003, 204p), disponível na Biblioteca Digital do Cerrado (Jardim Botânico/IBICT) e espelhos. Exemplos extraídos:

| Atrativo | Tipo | Coordenada oficial (plano) | Dist. sede | Decimal |
|---|---|---|---|---|
| Cachoeira do Formiga | Cachoeira | S10º15,743' W46º29,882' | 31,5 km | −10,2624, −46,4980 |
| Cachoeira do Vicente | Cachoeira | S10º20,221' W46º28,772' | 30 km | −10,3370, −46,4795 |
| Cachoeira da Velha | Cachoeira | S10º16'27" W46º52'56" | 152 km (estrada) | −10,2742, −46,8822 |
| Praia dos Crentes | Praia (Rio Novo) | S10º29,322' W46º47,558' | — | −10,4887, −46,7926 |
| Praia da Nascente | Praia (Rio Novo) | S10º24,086' W46º52,795' | — | −10,4014, −46,8799 |

Fontes: `livrozilla.com/doc/980594` (texto integral do plano), `jbb.ibict.br/handle/1/271` (registro oficial), `documentacao.socioambiental.org/ato_normativo/UC/2506_*.pdf`.

### 1.2 Camada normativa vigente (IN Naturatins nº 02/2024)

Já mapeada internamente em `docs/research/NORMAS-VERIFICADAS-JALAPAO.md` (verificação em fonte primária DOE-TO 6.574, 21/05/2024): **Dunas = 600/dia (200 manhã + 400 tarde; entrada 06h–10h e 14h–17h30, saída máx. 11h/18h30, tolerância 15 min); Serra do Espírito Santo = 250/dia (05h–09h e 14h–16h); máx. 12 pax/guia; cota desacompanhados ≤15%/período; voucher eletrônico obrigatório validado pelo condutor**. Cachoeira da Velha/Prainha ficaram sem cota fixada na norma vigente (na revogada INC 03/2021 era 300/dia). Status no sistema: `AUSENTE` — cotas por turno ainda não modeladas (`capacity_shifts` existe no schema `normative_capacities` mas o PEJ não está seedado).

### 1.3 OpenStreetMap/Wikidata + mapas municipais (Mapa do Turismo)

Coordenadas publicamente consumíveis hoje (confirmadas nesta pesquisa):

| Atrativo | Coordenada | Fonte |
|---|---|---|
| Dunas do Jalapão | −10,56434, −46,66147 | OSM node 2463111591 (mapcarta); EXIF fotógrafo 10°33'52,5"S 46°39'38,2"W |
| Pedra Furada | −10,8776, −47,38597 | OSM node 2978426209; ~21 km reta/~35 km estrada de Ponte Alta (TO-130) |
| Cânion Sussuapara | −10,65209, −47,44573 | aroundus/OSM; 12–16 km de Ponte Alta via TO-255 |
| Lagoa do Japonês (Pindorama) | −11,3657, −47,5638 | OSM/exa; 92 km estrada de Ponte Alta, 82 km da Pedra Furada |
| Fervedouro Bela Vista | −10,19115, −46,64174 | OSM; 4 km reta de São Félix |
| Fervedouro do Alecrim | −10,18384, −46,66694 | OSM way 955166219; Praia do Alecrim adjacente (−10,1777, −46,6677) |
| Fervedouro Por Enquanto | −10,13734, −46,57555 | exa/OSM; Fazenda Chiquinho — 8 km TO-110 + 6 km terra de São Félix |
| Fervedouro do Ceiça | −10,3723, −46,5247 | OSM/exa (~22,6 km reta de Mateiros; turismotocantins diverge: −10,5683, −46,6214 — ver §8) |
| Fervedouro dos Buritis | −10,41476, −46,51593 | OSM/exa; ~18–20 km de Mateiros, a 2 km do Rio Sono |
| Morro do Saca Trapo | −10,60731, −46,64610 | OSM; TO-255 em frente à recepção das Dunas |
| Prainha do Rio Novo (ponte TO-255) | −10,5535, −46,7595 | exa; 200 m da ponte, 800 m da Comunidade Rio Novo |
| Cachoeira da Velha | −10,2611, −46,8838 | Wikidata Q124393182/OSM way 238184960 |
| Cachoeira do Evilson (Taquaruçu) | −10,2319, −48,1232 | Mapa do Turismo Palmas/supertur; ~25,5 km reta de Palmas |
| Escorrega Macaco (Taquaruçu) | −10,3005, −48,1330 | OSM (turismotocantins diverge: −10,3083, −48,1583) |

Cidades-base (IBGE/SEPLAN): **Ponte Alta** −10,7439, −47,5361 (187 km de Palmas); **Mateiros** −10,5475, −46,4211 (241 km); **São Félix** ~−10,169, −46,657 (227 km); **Novo Acordo** −9,9638, −47,6756 (112 km de Palmas — atenção: fica a **noroeste**, não sul); **Lizarda** −9,59, −46,6738 (282 km, porta maranhense); **Taquaruçu** (distrito de Palmas) ~−10,31, −48,15 (30–38 km de Palmas).

**Atributos disponíveis por camada:** tipo (plano/OSM), coordenada (todas), distância da sede (plano), cota diária/turnos (IN 02/2024 — só Dunas e Serra), infraestrutura (plano, defasado 2003), horário (sites oficiais: Lagoa do Japonês 8h–18h). **Não existe** um único dataset oficial com tudo unido — é exatamente a lacuna que `places`+`normative_capacities`+matriz viária do Jalapão Monitor já preenche internamente.

---

## 2. Clusters reais — agrupamento por "região do dia"

Derivação: roteiros publicados de 6+ agências (URLs no §10) convergem para **o mesmo desenho logístico** — o Jalapão é operado como um circuito triangular em sentido anti-horário a partir de Palmas. Clusters propostos (nomes sugeridos para `cluster_id`, alinhados aos `corridor` já existentes na matriz):

### 2.1 `ponte_alta` (porta de entrada — 187 km asfalto de Palmas)
Cânion Sussuapara (−10,652, −47,446; 12–16 km TO-255), Pedra Furada (−10,878, −47,386; ~35 km TO-130 sul), Lagoa do Japonês/Pindorama (−11,366, −47,564; bate-volta 92 km — tecnicamente fora do Jalapão, circuito "Serras Gerais"), Morro da Cruz, recantos locais. Atrações de apoio em itinerários longos: Cânion Encantado/Vale dos Pássaros (Almas) e Roncador.

### 2.2 `mateiros_dunas_pej` (eixo TO-255 Ponte Alta→Mateiros, ~30–40 km a oeste da sede)
Dunas (−10,564, −46,661; recepção a 34 km/1h de Mateiros + 5 km interna), Serra do Espírito Santo (adjacente, nascer do sol), Morro Saca Trapo (−10,607, −46,646), Lagoa do Jacaré/paredões, Comunidade Quilombola Rio Novo + Prainha na ponte TO-255 (−10,553, −46,760), Bar/Recanto das Dunas.

### 2.3 `mateiros_fervedouros` (corredor norte TO-110 — `mateiros_norte_to110` na matriz)
Ceiça (−10,372, −46,525), Buritis (−10,415, −46,516), Rio Sono (~2 km do Buritis; 23 km de Mateiros), Macaúbas (Faz. Santa Luzia; ~9–12 km do Buritis), Beija-Flor, Buritizinho (Pousada Rota 110/Rio Formiga), Encontro das Águas, Cachoeira da Formiga (−10,262, −46,498; 31,5 km), Cachoeira do Vicente, Mumbuca (artesanato capim dourado; Fervedouro+Prainha Mumbuca a 4,5 km da comunidade, Fazenda Extrema), fervedouros Veredas/Encanto (borda oeste do corredor). **Distâncias mínimas entre fervedouros medidas na matriz interna: 6,5–16 km / 15–34 min 4x4** (Ceiça↔Buritis 6,5 km/15 min; Macaúbas↔Encontro 8 km/18 min).

### 2.4 `sao_felix` (corredor TO-110 oeste + TO-030 retorno — `sao_felix_to110`)
Bela Vista (−10,191, −46,642; 4 km), Alecrim + Praia do Alecrim (−10,184, −46,667), Por Enquanto (−10,137, −46,576; ~14 km), **Jatobá** e **Licuri** (listados pela prefeitura de São Félix — sem coordenada pública localizada), Povoado do Prata (20 km, turismo comunitário + Cachoeira do Prata na TO-110, ~−10,147, −46,501), Cachoeira das Araras e da Jalapinha, MONACC (Monumento Natural Canyons e Corredeiras do Rio Sono — UC municipal), Boa Esperança/Mumbuca-SF.

### 2.5 `novo_acordo_retorno` (eixo São Félix→Palmas via TO-030/TO-020 — dia de saída)
Serra da Catedral (~29,6 km de São Félix, parada de beira de estrada), Morro Vermelho/Gorgulho, Ponte Rio Sono (~50 km), **Poço Encantado** (~73 km de São Félix / 88 km de Novo Acordo — atrativo "ponte" entre os dois municípios), comunidade Barra do Aroeira (quilombola certificada FCP, tri-municipal). Nota: **"Barreirinhas" não é localidade de Tocantins** — é município do Maranhão (porta dos Lençóis Maranhenses); no contexto do Jalapão aparece como elo da rota integrada Jalapão↔Chapada das Mesas/Lençóis pela entrada Lizarda. Registrar como ambiguidade resolvida.

### 2.6 `lizarda_norte` (porta maranhense — eixo norte de São Félix)
Lizarda sede (−9,59, −46,674; 282 km de Palmas), Portal natural de Lizarda (38 km), Rio Lajeado (17 km), **acesso norte à Cachoeira da Velha** (Rio Novo; a cachoeira é mais alcançável por este lado que por Mateiros — 152 km pela TO-110). Município já tem decreto próprio de ordenamento (Dec. 025/2026 — CADTUR; ver NORMAS item 12).

### 2.7 `taquarucu_pre` (pré-Jalapão — distrito de Palmas, D1 de roteiros longos)
Roncadeira/Roncador (TO-030 km 38, 70–80 m), Escorrega Macaco (−10,30, −48,13), Evilson (−10,232, −48,123; 11 km terra), Cachoeira de Taquaruçu (200 m da TO-030), Bela Vista-Taquaruçu, Gruta/Araras/Vai-Quem-Quer. Não é Jalapão estrito, mas é o "dia zero" de expedições 5–7 dias.

**Distâncias inter-cluster oficiais** (jalapaotocantins.to.gov.br + Plano de Manejo): Ponte Alta↔Mateiros **160 km** (TO-255 terra); Mateiros↔São Félix **80 km** (TO-110); Palmas→Ponte Alta **187 km** (TO-050+TO-255); Palmas→Novo Acordo **106–112 km**; Novo Acordo→São Félix **119–150 km** (TO-030). Matriz interna: Mateiros↔São Félix = 64–82 km / **120–155 min** entre fervedouros — **inviável para redirecionamento imediato** (nota do próprio segmento `intermunicipal_*`).

---

## 3. Roteiros reais de mercado — como agências agrupam por dia

Padrão **unânime** em 6 roteiros publicados (4–7 dias): **1 cluster = 1 dia**. Nenhuma agência mistura clusters no mesmo dia, exceto em dias de deslocamento (transição territorial).

| Roteiro publicado | Agrupamento por dia | Fonte |
|---|---|---|
| **Tour Jalapão 4d** | D1 Lagoa do Japonês + Pedra Furada (Ponte Alta) · D2 Sussuapara + Rio Novo + Saca Trapo + Dunas (transição→Mateiros) · D3 Buritis + Formiga + Macaúbas + Por Enquanto · D4 Bela Vista + Serra da Catedral + Poço Encantado → Palmas | tourjalapao.com.br/roteiro/jalapao-4-dias-e-3-noites |
| **Jalapão 4x4 4d** | Idem, com km por dia: **D1 201 km asfalto + 39 terra; D2 ~205 km terra; D3 ~180 km terra; D4 100 km terra + 150 asfalto** | jalapao4x4.com.br/pacote-jalapao-4-dias |
| **Pacotes Jalapão 5d** | D1 Roncador+Escorrega (Taquaruçu→Ponte Alta) · D2 Japonês+Pedra Furada · D3 Sussuapara+Rio Novo+Dunas · D4 Buritis+Rio Sono+Ceiça+Formiga+Alecrim noturno · D5 Bela Vista+Poço Encantado+Serra da Catedral | pacotesjalapao.com.br/pacotes/roteiro-5-dias |
| **Pacotes Jalapão 7d** | D1 Roncadeira+Evilson · D2 Cânion Encantado+Pelados (Almas) · D3 Japonês+Pedra Furada · D4 Sussuapara+Rio Novo+Dunas · D5 Macaúbas+Buritizinho+Mumbuca+Ceiça/Beija-Flor+Buritis · D6 Formiga+Por Enquanto+Alecrim noturno · D7 Bela Vista+Poço Encantado+Catedral | pacotesjalapao.com.br/pacotes/roteiro-7-dias |
| **Exodo/Anderson 4d** | D1 Parque Encantado+Catedral+Bela Vista+Alecrim (São Félix) · D2 Beija-Flor+Formiga+Mumbuca+Rio Sono (São Félix→Mateiros) · D3+4 Mateiros | suareservaonline (jalapaobrasilto) |
| **Aventure-se 4d** | Idêntico desenho com **fervedouro noturno opcional** | aventuresejalapao.com.br |

**Regras observadas do mercado:**
- **3–5 atrativos/dia no máximo**; saída 7h–8h, retorno p/ jantar ~19h. Permanência: 15–20 min fervedouro, 30–60 min outros, 2–4h cachoeira/lagoa com almoço.
- Fervedouros do corredor Mateiros cabem **3–4 no mesmo dia** (6–16 km entre si) — é o único cluster com "hopping" real.
- **Janelas fixas duras do dia:** Serra do Espírito Santo = nascer do sol (saída ~4h); Dunas = pôr do sol (janela tarde 14h–17h30); fervedouro de hóspede = noite exclusiva (Bela Vista 18h–8h; Por Enquanto 18h–22h + 6h–8h — não-hóspede de dia normal).
- **Guias reordenam o dia por "intel de fila"** via rádio/WhatsApp (RELATOS-DINAMICAS §4 e §7) — o "atrativos próximos" digitaliza exatamente essa intel, hoje privada dos guias.
- Comboio de 5–6 carros (~30–40 pax) move a fila junto — recomendação pública tem efeito rebote: mostrar **status**, não "ordem".

---

## 4. Janelas temporais

| Janela | Atrativos | Fonte |
|---|---|---|
| **04h–09h** | Serra do Espírito Santo (trekking nascer do sol, janela oficial 05h–09h IN 02/2024), Morro do Jacurutu/Sereno (opcional R$150–200) | IN 02/2024; jalapaoturismo |
| **06h–10h** | Dunas (turno manhã, cota 200) | IN 02/2024 |
| **<9h** | Fervedouros: chegada cedo = fila mínima | RELATOS §1.3 (Vamos Trilhar, horários Google) |
| **9h–14h** | **Pico dos fervedouros** (espera 30 min–3h em julho) | RELATOS §1.3 (já validado por pesquisa anterior) |
| **11h30–14h30** | Almoço — restaurantes de atrativo/comunidade (vale de demanda nos fervedouros 12h–14h) | RELATOS §3 |
| **14h–17h30** | Dunas (turno tarde, cota 400; pôr do sol), Pedra Furada (pôr do sol), Sussuapara | IN 02/2024; viagensecaminhos |
| **8h–18h** | Lagoa do Japonês | lagoadojapones.com FAQ |
| **18h–22h / 18h–8h** | Banho noturno exclusivo hóspedes (Por Enquanto, Bela Vista) | RELATOS §1.5; vamostrilhar |

**Combinações logísticas por janela:** manhã = fervedouro cedo OU Serra (mutuamente exclusivos); tarde = fervedouros hopping OU Dunas pôr-do-sol; noite = fervedouro de hospedagem. Ou seja: **"combina no mesmo dia" é função de (cluster, janela do atrativo, hora atual + deslocamento)** — não de distância pura.

---

## 5. Padrões "perto de mim" offline em apps de turismo rural

| App | Modelo de proximidade | Offline | Licença para o Jalapão Monitor |
|---|---|---|---|
| **iOverlander** | "Sets of places" = dataset regional baixado no device; lista ordenada por **distância do GPS atual**; filtros por categoria/amenidade; check-in/review | GPS sem sinal; POIs sempre disponíveis; mapa só com tile baixado | É o **mesmo modelo do `syncDownActivePlaces`**: catálogo inteiro no device, distância calculada local. Eles protegem o dataset (25 mil correções/mês) — argumento para catálogo **curado**, não crowdsourced |
| **CamperMate** | Categorias coloridas (pago/gratuito/atividade/amenidade), filtro lateral, "Instant Book" | Sem tile baixado: **ícones continuam visíveis, mapa fica borrado** — degradação graciosa | A lista de proximidade **não precisa de mapa/tile** — no Jalapão, km de estrada + status basta; UI nunca quebra offline |
| **Wikiloc** | Rotas trilha com waypoints tipados; "disponível offline" por rota | Seguir rota offline completa; GPS independente | Referência para modo "ficha do atrativo" com distância real de estrada (Wikiloc Trail São Félix→Poço Encantado mediu 73,4 km reais — confirma nossos números) |

**Padrão sintetizado:** (1) baixar catálogo regional inteiro no device; (2) computar distância local (GPS atual ou âncora = atrativo da sessão); (3) ordenar por relevância logística, não só km; (4) etiquetar frescor do dado; (5) degradar sem mapa. O Jalapão Monitor já implementa (1); falta (2)–(5) expostos ao turista.

---

## 6. Implicações de produto (numeradas)

1. **"Perto" no Jalapão = mesmo corredor rodoviário, nunca raio geodésico.** 5 km em linha reta podem ser 40 km de estrada ou travessia de rio sem ponte. A âncora correta já existe: `corridor` na matriz viária + `cluster_id` declarado. Haversine serve apenas como *fallback* de ordenação intra-cluster e já está implementada (`haversineKm`, `jalapao-roads.ts:308`).
2. **Ordenação primária = "combina no mesmo dia-agora"**, não distância: `mesmo cluster` → `tempo deslocamento 4x4` → `status aberto` → `janela temporal compatível` (sugerir Dunas às 16h50 não faz sentido; entrada fecha 17h30 com 15 min de tolerância). Distância exibida deve ser **km de estrada + min 4x4** (o que o turista entende: "você vai dirigir"), nunca km reta.
3. **Reusar, não duplicar, a trava ecológica.** Hoje `incompatible_type` limita a sugestão ao mesmo tipo (fervedouro→fervedouro — correto para *redirecionamento de demanda* quando lotado). Para **descoberta turística** ("o que mais tem na região"), o filtro de tipo deve relaxar — mas as travas duras permanecem: `status=active`, `public_layer_visibility` ≠ `restricted_community|blocked_private_residence` (regra de `resolveCommunityApprovalStatus`, linhas 127–132), CLPI aprovada em território comunitário, e — no modo sugestão — limite/cota disponível. Cachoeira da Velha é o caso teste: 152 km de estrada → nunca deve ser sugerida como "perto" de um fervedouro de Mateiros, apesar de estar no mesmo município.
4. **Anti-concentração por design:** se todos os tablets/telões recomendarem o mesmo "mais próximo", criamos o comboio artificial. Mitigação: a superfície pública mostra **o painel da região** (todos com status/faixa de fluxo), não "vá para X"; a escolha do algoritmo já pontua anti-concentração (`score = 0,4·cota + 0,35·tempo + 0,25·ocupação`, `ecological-redirect.ts:301`).
5. **Privacidade contratual:** `public-place-content.md` §3 define `geo` como `operacional` — **o payload público não deve conter latitude/longitude**. Saída: `name`, `type`, `region` (declarada), `road_km`, `travel_min`, `operating_state`, `flow_band`, janela ("abre 14h–17h30"). Segue o padrão `QueuePositionView` (projeção mínima sanitizada, `queue-position.ts`) — sem `tablet_id`, IDs internos ou rótulos livres (anti-enumeração).
6. **Offline-first real:** o tablet tem o catálogo em Hive a cada 60 s. A decisão correta é **cálculo 100% local** (matriz viária + alias table vão num seed/manifesto versionado — o mesmo `data/routes/jalapao_road_segments_v1.json` pode virar asset sincronizado, ou `places` ganha `cluster_id`). GPS do tablet serve de âncora quando presente; sem GPS, âncora = `activeSessionPlaceId` (o atrativo da sessão — sempre conhecido). Timestamp `SyncStats.lastSyncAt` vira rótulo "região atualizada às HH:MM".
7. **Momentos de exibição (por prioridade):**
   - **`/fila/[token]` durante `queued`** — a espera é o momento exato da pergunta "o que mais tem por aqui?" (dor nº 1 do destino). Bloco abaixo do cartão de posição, mesmo polling de 20 s.
   - **`/fila/[token]`/`/fila` quando `exited`** — "para onde agora" após sair do banho; aí sim a lista vira sugestão ativa.
   - **`/tv` (território e `?place=`)** — faixa "Na região agora" rotativa no rodapé/lateral, sem carrossel forçado (diretriz anti-carrossel de NOTES-UI-TV); no modo `?place=<id>` cheio (`at_limit`), a diretriz de redirecionamento já existe — estendê-la de tipo-único para lista mista.
   - **App tablet (operador)** — gestor/monitor vê a mesma lista para responder verbalmente; não é prioridade M2, mas o mesmo endpoint/dataset serve.
8. **Sincronização demanda↔governança:** lugares novos entram como `pending` e só viram `active` após CLPI — a lista pública automaticamente exclui o que não passou governança (o filtro é o `status`, não código extra). `barreira_controle` nunca aparece (já excluído no redirect).

---

## 7. SPEC-SEED M2-PROX — "Atrativos na região"

> Convenções seguidas: `docs/contracts/public-place-content.md` (classes `publico`/`operacional`, proveniência `meta`), `docs/contracts/queue-notification.md`/`queue-position.ts` (projeção sanitizada, zero-PII, anti-enumeração), `data/routes/jalapao_road_segments_v1.json` (matriz viária versionada), `AGENTS.md`/`CLAUDE.md` (BRT, zero-PII, `PASS` só com execução).

### 7.1 Modelo de dados

**a) `places` — campos novos (schema PocketBase + Hive `place.g.dart` requer regeneração de adapter com justificativa própria, ver CLAUDE.md §4):**

| Campo | Tipo | Classe | Regra |
|---|---|---|---|
| `cluster_id` | select/text | `publico` (o nome do cluster/região é público por natureza) | `ponte_alta \| mateiros_dunas_pej \| mateiros_fervedouros \| sao_felix \| novo_acordo_retorno \| lizarda_norte \| taquarucu_pre` — derivado do `corridor` existente; `null` permitido (não bloqueia cadastro) |
| `visit_window_hint` | select | `publico` | `early_morning \| morning \| afternoon \| sunset \| night_exclusive \| all_day` — derivado de `operating_hours`/`capacity_shifts`; usado só para filtro temporal |

Alternativa sem migration em `places`: manter tabela declarativa `place_clusters` (slug atrativo → cluster + janela + `road_ref_km`), versionada em `data/routes/` como a matriz. **Recomendação:** começar pela tabela declarativa (zero schema change, mesmo padrão da matriz viária); `cluster_id` em `places` só quando o volume justificar.

**b) `jalapao_road_segments` — expandir cobertura** (mesmo schema, novo `matrix_version`): adicionar segmentos `ponte_alta` (Sussuapara↔Pedra Furada ~30 km/50 min; Sussuapara↔Ponte Alta 16 km; Pedra Furada↔Lagoa do Japonês 82 km/2h), `novo_acordo_retorno` (São Félix→Catedral 29,6 km→Ponte Rio Sono 50,8→Poço Encantado 73,4 — medidos via trilha Wikiloc), `taquarucu_pre` (Palmas→Roncadeira 38 km asfalto), `apa_rio_novo` norte (São Félix→C. da Velha), e arestas Mateiros↔corredor norte já parcialmente presentes. Manter aliases (`JALAPAO_PLACE_ALIASES`) para nomes divergentes (`fervedouro-do-ceica`/`ceiça`, `cachoeira-do-formiga`/`da-formiga` — já resolvido na tabela).

**c) Payload público `NearbyPlaceView` (novo, projeção sanitizada — espelho de `QueuePositionView`):**

| Campo | Tipo | Classe | Origem |
|---|---|---|---|
| `placeId` | string | `publico` | ID opaco (chave de consulta, igual `place_id` do perfil público) |
| `name` / `type` | string/enum | `publico` | `places` |
| `region` | string | `publico` | `cluster_id` rotulado ("Corredor de fervedouros de Mateiros") |
| `roadDistanceKm` / `travelTimeMin` | number | `publico` | `resolveRoadTravel` — `routeSource` sinaliza `curated_matrix` vs `estimated_4x4_coords` |
| `surface` | enum | `publico` | `areia_4x4 \| terra_batida \| asfalto_misto` → rótulo "estrada de areia 4x4" |
| `operatingState` / `flowBand` | enum | `publico` | derivação já existente (`status`/`flow` do perfil público) |
| `window` | string\|null | `publico` | janela vigente ("entrada até 17h30") |
| `meta` | object | `publico` | `source_role=sistema`, `update_cadence=realtime`, `stale_after` — regra §7 do contrato |
| ~~latitude/longitude~~ | — | `operacional` | **NUNCA** no payload público (§3 do contrato de conteúdo) |

### 7.2 Algoritmo de proximidade (ordem de precedência)

1. **Filtro duro:** `status=active` ∧ `public_layer_visibility=public_approved` (ou nulo) ∧ `type≠barreira_controle` ∧ `community_approval` válida quando exigida ∧ (modo sugestão) cota/ocupação < teto AUD-4.
2. **Cluster:** mesmos `cluster_id` da âncora primeiro; vizinhos de corredor adjacente só quando segmento curado ≤ `max_redirect` relaxado para descoberta (sugestão: **≤60 km / ≤90 min** para "mesmo dia", vs 35 km/60 min do redirect imediato — parâmetros separados, o de descoberta é mais permissivo).
3. **Resolução de viagem:** matriz curada → fallback haversine×1,4/30 km/h+5 min → `null` honesto sem rota (nunca inventar — já é a regra em `resolveRoadTravel`).
4. **Janela temporal:** filtra/rebaixa o que não cabe no dia (`now_BRT + travelTimeMin < fim_da_janela_entrada`); `night_exclusive` só aparece marcado como "só hóspedes".
5. **Ordenação:** `eligible` por `travelTimeMin` asc; em modo `at_limit` da âncora, aplicar o `score` anti-concentração existente. Ancora = `activeSessionPlaceId` (app/tv) ou `atrativo` do registro da fila (`/fila`).

### 7.3 Superfícies

| Superfície | Mudança | Observações |
|---|---|---|
| `GET /api/fila/regiao?place=<slug>` | **nova** | Retorna `{ region, places: NearbyPlaceView[] }` — `Cache-Control: no-store`, mesma sanitização de `/api/fila/posicao`; `place` por slug/ID opaco, nunca coordenada na query |
| `/fila/[token]` (`QueueStatusClient`) | bloco "Na região agora" | `queued`: lista passiva; `exited`: título "Para onde agora"; polling junto aos 20 s existentes |
| `/tv` + `/tv?place=` (`TvTerritoryView`/`TvPlaceView`) | faixa territorial | Reusa `selectEcologicalRedirect` (já injetado nas diretrizes) + lista ampliada por cluster; sem carrossel (diretriz de design) |
| App Flutter (`PlaceProvider`) | `nearbyPlaces(placeId)` | Computa local sobre Hive (`places` + seed da matriz em `data/routes` empacotado/syncado); sem rede; âncora = sessão ativa |
| Gestor (`gestor_screen`/`/`) | painel região | Reusa o já existente |

### 7.4 Critérios de aceite (testáveis)

1. Dada âncora `fervedouro-da-ceica`, a lista retorna somente cluster `mateiros_fervedouros` + vizinhos curados ≤90 min, ordenados por `travelTimeMin`; `fervedouro-bela-vista` (72 km/135 min, `intermunicipal`) **não** aparece em "combina hoje".
2. `cachoeira-da-velha` nunca aparece como sugestão a partir de atrativo do corredor `mateiros_*` (152 km/210 min reais).
3. `place` com `public_layer_visibility ∈ {restricted_community, blocked_private_residence}` ou `community_approval=rejected|pending` (quando `requires_community_approval`) **nunca** aparece — teste de regressão CLPI obrigatório (espelha `resolveCommunityApprovalStatus`).
4. Payload `/api/fila/regiao` não contém `latitude`, `longitude`, `tablet_id`, `group_id`, IDs de visitas — verificação de schema (anti-enumeração/LGPD, padrão QUEUE-01).
5. Dunas às 17h20 BRT: item aparece como `closed`/`window_expired` ou é omitido — nunca como sugestão ativa (IN 02/2024, tolerância 15 min).
6. `night_exclusive` exibe selo "exclusivo hóspedes" e não conta como sugestão para não-hóspede.
7. Offline: com PocketBase inalcançável, app devolve lista do Hive + selo "atualizado às HH:MM"; sem matriz nem coordenada → omissão honesta (não inventa).
8. Sem GPS do turista em `/fila`: âncora = atrativo do ticket; nunca geolocalização do browser (zero-PII, LGPD art. 6º III).
9. `barreira_controle` nunca listado (posto fiscal não é atrativo).
10. Teste de massa: snapshot do catálogo ~25 atrativos seedados; cada cluster produz ≥1 candidato válido; tempo de resposta API <300 ms local.

---

## 8. Divergências e limitações honestas

- **Coordenadas divergentes em fervedouros:** Ceiça aparece em −10,372 (OSM/exa) vs −10,568 (turismotocantins) — ~22 km de diferença. A OSM é consistente com "corredor norte TO-110"; **a fonte de verdade final é o GPS coletado pelo próprio app no cadastro** (`GPS automático`, `place.dart:31`) — validar em campo na próxima operação.
- **"Prainha do Rio Novo" são dois pontos** no mesmo rio: (a) na ponte da TO-255/Comunidade Rio Novo (−10,553, −46,760 — o do roteiro D2) e (b) logo abaixo da Cachoeira da Velha (−10,26, −46,88 — o da matriz `apa_rio_novo`, 14 km/30 min da cachoeira). O seed deve distinguir os dois (ex.: `prainha-rio-novo-ponte` vs `prainha-rio-novo-velha`).
- **"Roncador/Roncadeira" ambíguo:** a cachoeira famosa de roteiros D1 é a **Roncadeira de Taquaruçu** (TO-030 km 38); página de agência também lista "Cachoeira do Roncador, Mateiros, 15–20 km" — possível homônimo no PEJ ou erro de SEO. Confirmar com condutor local antes de seedar.
- **Fervedouro Jatobá/Licuri/Encanto/Veredas, Cachoeira do Prata, Cachoeira da Jalapinha, Escorrega Macaco:** sem coordenada confiável localizada na web; entrar no seed só com GPS de campo ou gestor.
- **Distâncias na matriz são curadas/estimadas**, não medidas por rota real; o fator 1,4×/30 km/h é heurística razoável para areia 4x4 mas deve ser recalibrado com tracks Wikiloc/OSM de campo (a trilha São Félix→Poço Encantado deu 146,5 km totais; os marcos parciais conferem com a topologia).
- **Não executei** nenhum comando de validação (Explore mode); nada aqui é `PASS` de implementação — é `OBSERVED` de pesquisa documental.

---

## 9. Fontes (URLs)

**Código interno:** `hub/src/lib/jalapao-roads.ts`, `hub/src/lib/ecological-redirect.ts`, `hub/src/lib/queue-position.ts`, `hub/src/lib/places-service.ts`, `hub/src/app/api/fila/locais/route.ts`, `hub/src/components/fila/QueueStatusClient.tsx`, `lib/providers/place_provider.dart:181`, `lib/models/place.dart`, `data/routes/jalapao_road_segments_v1.json`, `docs/POCKETBASE_SCHEMA.md`, `docs/contracts/public-place-content.md`, `docs/research/RELATOS-DINAMICAS-JALAPAO.md`, `docs/research/NORMAS-VERIFICADAS-JALAPAO.md`, `docs/design/NOTES-UI-TV.md`.

**Oficial/normativo:** `https://jalapaotocantins.to.gov.br/` (distâncias oficiais, atrativos) · `https://www.to.gov.br/jalapao/` · `https://livrozilla.com/doc/980594/` (Plano de Manejo PEJ integral) · `https://jbb.ibict.br/handle/1/271` · `https://documentacao.socioambiental.org/ato_normativo/UC/2506_20170131_164559.pdf` · `https://turismo.to.gov.br/pt/destinos/sao-felix-do-tocantins` (atrativos municipais: Jatobá, Prata, Jalapinha, MONACC) · `https://www.to.gov.br/noticias/lizarda-sera-ponto-de-ligacao-da-rota-integrada-entre-jalapao-e-chapada-das-mesas/` · `https://quilombolas.org.br/lista-localidades-quilombolas/` (Prata/Mumbuca/Boa Esperança/Barra do Aroeira certificadas).

**Roteiros/agências:** `https://tourjalapao.com.br/roteiro/jalapao-4-dias-e-3-noites/` · `https://jalapao4x4.com.br/pacote-jalapao-4-dias/` (km/dia) · `https://jalapao4x4.com.br/fervedouros-do-jalapao/` · `https://pacotesjalapao.com.br/pacotes/roteiro-5-dias` e `/roteiro-7-dias` · `https://aventuresejalapao.com.br/roteiros/jalapao-aventura-4-dias` · `https://jalapaoturismo.com/jalapao-4-dias/` · `https://roteiros.veredasdojalapao.com.br/` · `https://jalapaobrasilto.suareservaonline.com.br/pacote/.../44042` · `https://www.vamostrilhar.com.br/aventuras/fervedouro-por-enquanto-jalapao-to/` · `https://brasilparabrasileiros.com/fervedouro-jalapao/` · `https://nilopelomundo.com/pt/lugar/jalapao/` · `https://cidadeturismo.com.br/norte/tocantins/mateiros` · `https://diegotourjalapao.com.br/lagoa-do-japones-no-jalapao/` e `/fervedouros-do-jalapao/` · `https://www.viagensecaminhos.com/jalapao-tocantins/` e `/taquarucu/` · `https://www.lagoadojapones.com/perguntas-frequentes/` · `https://tripmundao.com/jalapao/road-trip/` · `https://www.vvale.com.br/turismo/jalapao-conheca-o-parque-do-poco-encantado-com-a-diego-tour/` · `https://diegotourjalapao.com.br/tudo-sobre-o-jalapao/` (Serra da Catedral/Araras/Morro Vermelho).

**Coordenadas:** `https://mapcarta.com/pt/N2463111591` (Dunas) · `https://mapcarta.com/pt/N2978426209` (Pedra Furada) · `https://supertur.com.br/atrativo/*` (Bela Vista, Ceiça, Buritis, Pedra Furada, Evilson) · `https://exa.ai/library/place/*` (Por Enquanto, Buritis, Saca Trapo, Prainha Rio Novo, Lagoa do Japonês, Alecrim) · `https://www.outdooractive.com.br/br/poi/*` (Bela Vista, C. da Velha, Pedra Furada) · `https://www.wikidata.org/wiki/Q124393182` · `https://pt.aroundus.com/p/171413753-canion-do-sussuapara` · `https://central.to.gov.br/download/214126` (SEPLAN — coords Ponte Alta) · `https://cidadesealdeiasdobrasil.com/brasil/estado-do-tocantins/novo-acordo.htm` (IBGE Novo Acordo) · `https://inteltur.com.br/municipio/lizarda/` (Lizarda) · `https://www.wikiloc.com/trilhas-off-road/sao-felix-do-tocantins-serra-da-catedral-ponte-rio-sono-poco-encantado-campo-alegre-261545861` (medidas reais de estrada).

**Padrões de mercado:** `https://ioverlander.com/faq` · `https://cdn.ioverlander.com/iOverlander.Quick.Start.Guide.EN.pdf` · `https://ioverlander.com/subscriptions` · `https://bearfoottheory.com/ioverlander-app-review/` · `https://campermate.com/en/amenities/au/offline-maps` · `https://campermate.com/en/appmenu/faqs` · `https://help.wikiloc.com/article/132-legend-map-offline-maps-wikiloc` · `https://ayuda.wikiloc.com/article/730-seguir-ruta-offline`.

---

## Ações que o agente pai deve executar

1. **Salvar este relatório** em `docs/research/ATRATIVOS-PROXIMOS-JALAPAO.md` (não tenho permissão de escrita).
2. **Decisão de escopo:** se M2-PROX for proposta de issue, respeitar `AGENTS.md` do repo (issue → branch → draft PR, `MERGE_ALLOWED=NO`); esta pesquisa é material de ideação, não autorização de mudança.
3. **Validação de campo:** georreferenciar Jatobá, Licuri, Buritizinho, Encanto, Veredas, Cachoeira do Prata, Jalapinha e desambiguar Ceiça/Roncador na próxima janela de campo — as divergências §8 são o gargalo do seed.
4. **Governaça:** qualquer exposição pública nova deve ser revisada contra `docs/security/ACCESS_MATRIX.md` e o contrato `public-place-content.md` (ambos mantêm geo fora da classe `publico` hoje — a spec acima foi desenhada para **não** precisar abrir essa exceção).