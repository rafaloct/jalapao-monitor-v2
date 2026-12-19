# Política de retenção e minimização de PII — decisões aprovadas, implementação pendente

- **Status:** decisões **D1–D4, D6 e D7 aprovadas por Rafael em 2026-12-19**
  (ata em [`ATA_DECISOES_LGPD_2026-12-19.md`](./ATA_DECISOES_LGPD_2026-12-19.md),
  issue #13). A política está decidida; a ferramenta de
  eliminação/anonimização dry-run existe em `tooling/retention_purge/`
  (R3/R4/R5, sinalização R6, rotação R10 local, consentimento de
  ofertas 180d/revogação 24h e pedido de titular 5 anos) e o schema
  dessas âncoras existe na migration
  `1799000000_lgpd9_retention_schema` (`users.link_ended_at`,
  `offer_subscribers`, `data_subject_requests`, regras fail-closed
  só `admin`/`coordenador`), sem agendamento, sem aplicação da
  migration em staging/produção e sem apply em dado real.
- **Escopo:** política de **retenção, minimização, pseudonimização e
  eliminação** dos dados do monitoramento turístico — cobre o schema
  PocketBase observado e as classes/eventos da arquitetura alvo (ADR 0001).
  Cartografia/DRP é domínio separado e não tem dados aqui.
- **Depende de:** matriz de acesso **aprovada** (ata na #13,
  [`ACCESS_MATRIX.md`](./ACCESS_MATRIX.md) — classes em §2, decisões
  pendentes em §8), [`THREAT_MODEL.md`](./THREAT_MODEL.md) (`PROPOSED`),
  taxonomia de eventos [`../contracts/events/README.md`](../contracts/events/README.md)
  (#97), schema observado em [`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md)
  e inventário/auditoria de dispositivos em
  [`../contracts/device-lifecycle.md`](../contracts/device-lifecycle.md) §12.
- **Marco legal de referência:** Lei nº **13.709/2018** (LGPD). A operação
  comercial é da TrioVia (ANTRANPOTECH SOLUCOES E PROJETOS TRIO VIA LTDA,
  CNPJ 70.750.195/0001-72); UFT/NERUDS não é controlador do produto comercial.
  Referências a artigos não são parecer jurídico.

## 1. Papéis LGPD — decisão D1 aprovada em 2026-12-19

A LGPD separa três posições que precisam de titular nomeado antes da política
valer (art. 5º, VI–VIII):

| Papel LGPD | Decisão aprovada |
|---|---|
| **Controlador — relação com o turista** | O atrativo (fila, reserva, venda, preço, limite e atendimento). |
| **Operador dessa parte** | TrioVia, em nome do atrativo. |
| **Controlador — plataforma e pesquisa anonimizada** | TrioVia (contas de equipe, segurança, push, conta do turista, conciliação). |
| **Encarregado (DPO) da TrioVia** | Rafael, provisório; canal público `adm@triovia.org`; substituto `[PREENCHER]`. |
| **UFT/NERUDS** | Não é controlador do produto comercial; só recebe dado anonimizado/agregado se houver termo próprio. |

A matriz de responsabilidades por finalidade deve anexar o contrato do
atrativo antes de dado real. Bases legais aprovadas sem invocar art. 7º, III
nem IV para a operação comercial da TrioVia (ver ata).

## 2. Inventário — quem são os titulares e onde está a PII

Classes conforme a matriz §2; campos conforme o schema observado
(`POCKETBASE_SCHEMA.md`). Texto livre é **`pii`-adjacente** até minimização
declarada (regra da matriz — `reservations.notes`, `incident.description`,
`decision_log.rationale`).

| Classe | Campos/objetos concretos | Titulares prováveis |
|---|---|---|
| `publico` | `places.name/type/capacity_total/operating_hours/status/description`, ocupação agregada | — (sem titular: conteúdo institucional) |
| `operacional` | `visits`/`place_visits` (`pax_qty`, `arrival_time`, `entry_time`, `exit_time`, `status`), `tablet_id`, `approved_by_user_id`, eventos canônicos (`queue.*`, `visit.*`, `payment.*`, `print.*`, `voucher.*`), `actor_id`/`device_id`/`*_ref` do envelope | Indireto: operadores (`tablet_id`), gestores (`approved_by_user_id`), atores de comando (`actor_id`) — **pseudônimos, não nomes** |
| `pii` | `reservations.guest_name`, `reservations.contact_phone`, `reservations.notes`*; `places.owner_name`, `places.contact_phone`; `visits.group_name`*, `place_visits.group_name`*, `place_visits.notes`*; `users.email`, `users.name` | Hóspedes/turistas de reserva, proprietários/contatos de empreendimento, turistas em grupos nomeados, equipe com conta |
| `pesquisa` | `origin_city` (`visits`, `place_visits`, `reservations`), séries temporais agregadas, `media_snapshot` (futuro — `BLOCKED`, taxonomia §2.9) | Turistas (origem declarada), pessoas filmadas (mídia futura) |
| `admin` | `users` + `_superusers`, tokens/`device_token`, `pairing_code`, regras, backups `pb_data`, trilhas de auditoria (device-lifecycle §12), logs de deploy | Equipe técnica, operadores de frota |

\* campo livre/opcional — pode conter nomes, telefones ou apelidos pessoais.

**Observação de minimização na origem:** `origin_city` é o dado primário da
pesquisa e já nasce generalizado (cidade, não endereço). `group_name` existe
para conferência operacional de grupo — o contrato de recibo já **proíbe**
nome de turista no papel (`receipt.md` §`ticket_label`); a mesma lógica se
aplica a qualquer projeção pública (`public-place-content.md` §P2).

## 3. Tabela classe × finalidade × base legal × retenção × destinação

Legenda: `→D#` marca a decisão institucional pendente daquela célula
(**a tarefa preenche a lacuna com organização e candidatos; não decide**).
`prop:` = prazo candidato sugerido pelo draft para deliberação humana.
Nada nesta tabela está implementado — o schema atual **não executa**
nenhuma retenção: tudo persiste indefinidamente hoje (risco R7 aberto).

| # | Classe / recorte | Finalidade organizada | Base legal candidata (LGPD art. 7º/11) → decisão | Retenção proposta → decisão | Destinação ao fim do prazo |
|---|---|---|---|---|---|
| R1 | `publico` — catálogo e agregados | Informar turista e público sobre atrativo/lotação | art. 7º III (políticas públicas) ou IX (legítimo interesse) → **D1** | Enquanto o cadastro estiver ativo; versões históricas conforme trilha → **D1** | Sem eliminação (não é PII); arquivamento mantém histórico agregado |
| R2 | `operacional` — eventos de fluxo (`visits`, `place_visits`, eventos canônicos) | Operar fila/contagem; alimentar Plano de Manejo e indicadores | art. 7º III ou IV (órgão de pesquisa, anonimização quando possível) → **D1** | `prop:` granular por **ciclo do Plano de Manejo + 12 meses** → **D1** | Agregação para `pesquisa` ou anonimização irreversível; série de eventos preservada sem PII (§5.2) |
| R3 | `pii` de reserva — `guest_name`, `contact_phone`, `reservations.notes` | Executar reserva/check-in/out; contato com o responsável | art. 7º V (execução de contrato) ou IX → **D1** | `prop:` **check-out/cancelamento + 90 dias** (janela de conciliação/no-show) → **D2** | Eliminação dos campos PII (anonimização por sobrescrita, §5.1); linha operacional permanece |
| R4 | `pii` de cadastro — `places.owner_name`, `places.contact_phone` | Contato institucional com o empreendimento | art. 7º IX ou V (vínculo institucional) → **D1** | `prop:` enquanto vínculo ativo; revisão anual; `archived` → minimizar em **12 meses** → **D2** | Minimização (sobrescrever/remover contato); nome pode virar registro institucional se a decisão o tratar como dado público de serviço → **D1** |
| R5 | `pii` de grupo — `group_name` em `visits`/`place_visits` | Conferência operacional do grupo no atrativo | art. 7º IX → **D1** | `prop:` **fim da sessão/dia** (o nome não é necessário após a visita) → **D2** | Sobrescrita por designação neutra (`GRUPO 7`) ou vazio; alternativa: deixar de coletar (§4-M2) |
| R6 | `pii` de conta — `users.email/name`, `_superusers` | Autenticação de equipe/gestores; trilha de autor | art. 7º IX (interesse legítimo da operação) → **D1** | `prop:` vínculo ativo + **30 dias** de offboarding; `actor_id` permanece pseudonimizado na trilha → **D1** | Desativação da conta; identificadores de auditoria não são apagados (§4-M4) |
| R7 | `pesquisa` — `origin_city`, agregados temporais | Estudo de fluxo turístico (UFT/NERUDS); base do Plano de Manejo | art. 7º IV (órgão de pesquisa) ou III → **D1** | `prop:` **longa**, após anonimização passa a ser dado fora do escopo LGPD (art. 12) — o critério de anonimização (k-anonimato mínimo, §4-M5) é parte da decisão → **D1** | Conservação anonimizada; exportações seguem o futuro dicionário (#100, tarefa 11.4) |
| R8 | `pii`/`pesquisa` de mídia — `media_snapshot`, imagens | Observação científica (epic #10) | **INDEFINIDA** — exige consentimento/sinalização próprios → **D2** + **D3** | **INDEFINIDA** — nenhuma retenção antes do protocolo 10.1 (`MEDIA_PRIVACY_PROTOCOL.md`, issue #95) → **D2** | Não aplicável enquanto `BLOCKED`; descarte/privacy masks são decisões do protocolo |
| R9 | `admin` — credenciais, tokens, `pairing_code` | Segurança da operação; revogação | art. 7º IX (interesse legítimo, segurança) → **D1** | Já fixado por contrato: access ≤ `PT24H`, refresh rotativo, código ≤ `PT24H` uso único (device-lifecycle §5–§6) — **sem lacuna de prazo**; retenção da auditoria → R10 | Revogação/expiração naturais; nenhum segredo em auditoria (S5 do contrato) |
| R10 | `admin` — backups `pb_data`, trilha de auditoria, logs | Continuidade, irrefutabilidade, investigação | art. 7º II (obrigação, quando houver) ou IX → **D1** | `prop:` backups rotativos **30–90 dias**; trilha de auditoria alinhada a R2 (ciclo de manejo) ou a prazo prescricional que a instituição fixar → **D1** | Expiração por rotação; restauração reprocessa eliminações (§5.3) |
| R11 | Direitos do titular — pedidos e respostas | Atender art. 18 (confirmação, acesso, correção, eliminação, revogação) | art. 7º II (obrigação legal) | `prop:` registro do pedido por **5 anos** (prescrição cível candidata) → **D4** decide canal, responsável e prazo de resposta | Eliminação do registro após o prazo, preservando o fato (não o conteúdo) da solicitação |

**Campos correlatos:** validade de tokens públicos de voucher/QR é a lacuna
**D7 da matriz** (não D1–D4); esta política assume a regra já fixada —
expiração curta, escopo `self`, sem PII no token (THREAT_MODEL §3.1,
`voucher_event` taxonomia §2.3).

## 4. Minimização e pseudonimização — regras transversais (independentes de D1–D4)

| # | Regra | Fundamento interno |
|---|---|---|
| M1 | `pii` nunca entra em projeção `publico`/`display_tv`/`turista` nem em exportação `pesquisa` sem minimização | Matriz §2 regra central; casos N3/N4/N6 |
| M2 | Não coletar o dispensável: fila e contagem **não usam nome** — `group_name` é opcional e candidato a descontinuação; `ticket_label` impresso é gerado pelo sistema | receipt.md; public-place-content §P2 |
| M3 | Texto livre é `pii`-adjacente até minimização declarada (`notes`, `incident.description`, `decision_log.rationale`) — herda a classe `pii` do recorte e a retenção do hospedeiro | Matriz §2; taxonomia §2.6/§2.10 |
| M4 | Pseudonimização por desenho: `actor_id`, `device_id`, `*_ref` opacos carregam a trilha sem nomes; eliminação de PII **não** apaga identificadores pseudônimos nem a série de eventos | Envelope aprovado; device-lifecycle §12 |
| M5 | Anonimização para `pesquisa` é **irreversível** (art. 12): remover identificadores diretos, generalizar `origin_city`/faixas quando a célula for pequena, agregar tempos — o limiar mínimo (k) é parte de **D1** | Art. 7º IV exige anonimização "sempre que possível" |
| M6 | Nenhum dado novo sem finalidade declarada nesta tabela: campo novo entra no schema/contrato já classificado (matriz §2) e com linha de retenção | Política de governança da decomposição |
| M7 | Sem decisão automatizada sobre pessoa (LGPD art. 20 não se aplica): limite operacional nunca vira capacidade ambiental por cálculo; IA depende de gate de dados (epic #12) | environmental-indicators §10; AGENTS.md |

## 5. Ciclo de vida e eliminação

```text
coleta mínima → uso operacional → janela de conciliação →
  ├─ anonimização irreversível → classe pesquisa (retenção longa)
  ├─ agregação → projeções públicas/pesquisa
  └─ eliminação dos campos PII → linha operacional permanece
```

### 5.1 Técnica de eliminação no schema atual

`place_visits` tem `deleteRule` nulo (só superuser) e `visits`/`reservations`
têm delete aberto. A técnica recomendada é **anonimização por atualização**
(sobrescrever `guest_name`/`contact_phone`/`notes`/`group_name` com valor
neutro ou vazio), não `DELETE`: preserva `pax_qty`, tempos e `origin_city`
para `operacional`/`pesquisa` sem manter o identificador. A ferramenta
`tooling/retention_purge/retention_purge.py` (#13) implementa essa
técnica para R3/R4/R5 (+ sinalização R6 e rotação R10 em diretório
local), **dry-run por padrão** e apply somente explícito, com ledger
de tombstones reaplicável pós-restore (§5.3) e testes sintéticos no
CI via `api/tests/test_retention_purge_ci.py`. Ela não está agendada
nem aplicada a dado real: cron e apply em staging/produção seguem
gate humano. Este documento não altera regras de collection.

### 5.2 Tensão registrada — série imutável × direito de eliminação

A regra do envelope aprovado é **série imutável + correção compensatória**
(nenhum evento apagado); a LGPD garante eliminação quando o titular pedir e o
fundamento for consentimento/dado excessivo. A resolução arquitetural —
PII fora do payload de evento (já é o desenho: refs opacos, `pax_qty`
agregado) e/ou tombstoning de fatia de payload — é registrada aqui como
**nota para os contratos detalhados** (#98, #86, #99, #100 e a fase de API):
todo contrato que admitir campo `pii` deve declarar como o direito de
eliminação é honrado sem quebrar a série. Sem decisão tomada por este draft.

### 5.3 Backups e restauração

Backups `pb_data` (runbook Dokploy) retêm PII eliminada enquanto durar a
rotação (R10). Procedimento necessário quando houver implementação: ao
restaurar backup anterior a uma eliminação, **reaplicar o registro de
eliminações** (ledger de tombstones) ou reexecutar a anonimização — restaurar
não pode ressuscitar PII já eliminada. Prazo de rotação → **D1**; o
procedimento é nota para o runbook, não implementado aqui.

## 6. Direitos do titular — minuta do procedimento (D4)

Procedimento organizado para a decisão institucional fixar canal, responsável
e prazo:

| Etapa | Conteúdo proposto | Decisão |
|---|---|---|
| Canal | `adm@triovia.org` (encarregado Rafael) | **D4 decidida** |
| Verificação | Identidade do solicitante verificada proporcional ao risco; **não reter** cópia de documento além da verificação | **D4** |
| Prazo de resposta | `prop:` **15 dias** para confirmação/acesso (art. 19 §1º LGPD); demais direitos no mesmo prazo, com justificativa se negado | **D4** |
| Registro | Pedido e resposta registrados (R11); fato do pedido permanece após o conteúdo expirar | **D4** |
| Dado anonimizado | Se o pedido mirar dado já anonimizado (§4-M5), a resposta informa a impossibilidade de vinculação (art. 19 aplica-se a dado identificado) | — |

Não há PII de crianças declarada no modelo; se reserva de menor exigir
responsável, `guest_name` já identifica um adulto — sem coleta adicional.

## 7. D1–D4 — decisões aprovadas e implementação pendente

D1–D4 foram decididas por Rafael em 2026-12-19; ver
[`ATA_DECISOES_LGPD_2026-12-19.md`](./ATA_DECISOES_LGPD_2026-12-19.md).
A tabela abaixo preserva o histórico do que o draft preparou; implementação
de purga/MFA/token e lacunas `[PREENCHER]` da ata seguem pendentes.

| # | Decisão pendente (matriz §8) | O que este draft preparou | O que falta o humano fixar | Onde registra |
|---|---|---|---|---|
| **D1** | Finalidade e base legal por classe, com responsável nomeado | Papéis LGPD (§1), finalidades e bases candidatas da tabela §3, regras M1–M7 | Controlador/operador/encarregado nomeados; base legal por linha; prazos de R2, R6, R10; limiar de anonimização (M5) | #13 / documento jurídico próprio |
| **D2** | Retenção de `pii` em `reservations` e de mídia | Recortes R3/R4/R5 com prazos candidatos; R8 marcada indefinida; técnicas §5 | Prazos definitivos de reserva/cadastro/grupo; retenção de mídia após o protocolo 10.1 | #13 (reserva); epic #10 (mídia) |
| **D3** | Consentimento para mídia/snapshot e avisos ao turista | R8 `BLOCKED`; nenhuma coleta de mídia admitida sem protocolo | Política de consentimento, sinalização, enquadramento — submetida em `MEDIA_PRIVACY_PROTOCOL.md` (issue #95, tarefa 10.1) | #10 |
| **D4** | Direitos do titular e prazo de resposta | Minuta §6 (canal, verificação, prazo candidato 15 dias, registro) | Canal oficial, responsável pelo atendimento, prazo e fluxo de negação justificada | #13 |

**Dependência correlata:** D6 (MFA obrigatório admin/coordenador) e D7
(token `self` de vida curta) também foram decididas na mesma ata;
implementação/prova seguem pendentes.

## 8. Relação com outros documentos

| Documento | Relação |
|---|---|
| [`ACCESS_MATRIX.md`](./ACCESS_MATRIX.md) | Fonte das classes (§2) e das lacunas D1–D7 (§8) — aprovada |
| [`THREAT_MODEL.md`](./THREAT_MODEL.md) | Superfícies PII: impressora §3.4-I, mídia §3.5, risco R7 |
| [`../contracts/events/README.md`](../contracts/events/README.md) | Classes por tipo de evento; `media_snapshot` `BLOCKED` (§2.9); campos `pii`-adjacentes (§2.6/§2.10) |
| [`../contracts/device-lifecycle.md`](../contracts/device-lifecycle.md) | Retenção já fixada de credenciais (§6) e auditoria (§12) — linhas R9/R10 |
| [`../contracts/receipt.md`](../contracts/receipt.md) | Proibição de nome em papel (`ticket_label`); PII impressa |
| [`../contracts/public-place-content.md`](../contracts/public-place-content.md) | Lista fechada de exclusão de PII da projeção pública (P2) |
| [`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md) | Campos PII concretos do baseline |
| `data-dictionary.md` (issue #100, tarefa 11.4) | Futuro: enumeração campo a campo das regras de anonimização — consome as linhas desta tabela |
| `MEDIA_PRIVACY_PROTOCOL.md` (issue #95, tarefa 10.1) | Futuro: decide D3 e informa D2 para mídia (R8) |

## 9. Fora de escopo

- Agendamento (cron) da purga, apply sobre dado real e regras de
  collection — a ferramenta dry-run de `tooling/retention_purge/`
  existe (#13), mas ligá-la a staging/produção é gate humano.
- Implementação das decisões D6/D7 já aprovadas (ata 2026-12-19),
  aplicação da migration `1799000000` em staging/produção, captura
  de consentimento/offboarding e operacional granular.
- Dados reais de campo: o draft descreve o schema, não examina registros.
- Parecer jurídico: referências à LGPD organizam a decisão institucional.
- Cartografia/DRP — domínio separado.

## 10. Plano de validação

1. Tabela §3 completa: as 5 classes da matriz §2 + recortes de PII, mídia,
   admin e direitos — toda classe tem finalidade organizada, base candidata
   ou lacuna marcada, retenção proposta ou `INDEFINIDA` justificada e
   destinação — **critério de aceite #107**.
2. Lacunas D1–D4 marcadas célula a célula (`→D#`) e consolidadas na minuta
   §7 — o draft **preenche a organização, não decide**.
3. Conferência do inventário §2 contra `POCKETBASE_SCHEMA.md` e das classes
   contra `ACCESS_MATRIX.md` §2.
4. Links locais resolvidos; nenhum artefato executável; zero alteração
   funcional (mudança exclusivamente documental).
