# Protocolo de Privacidade de Mídia (`DRAFT` — Stream e Snapshot)

- **Status:** `DRAFT` — **não aprovado para uso real**. Redigido conforme [Issue #95](https://github.com/rafaloct/jalapao-monitor-v2/issues/95) (Epic [#10](https://github.com/rafaloct/jalapao-monitor-v2/issues/10), tarefa 10.1 da [decomposição](../proposals/EPIC_DECOMPOSITION.md)). **Qualquer ativação de câmera real, stream ou coleta de imagens permanece `BLOCKED` até aprovação formal do mantenedor e resolução das lacunas institucionais D1–D4.**
- **Escopo:** regras de privacidade, enquadramento, *privacy masks*, resolução, retenção, acesso por papel, sinalização em campo e proibição absoluta de biometria para dois fluxos separados:
  1. **Stream ao vivo sem histórico** (percepção situacional);
  2. **Snapshot científico** (`media_snapshot`, 1 imagem/hora para pesquisa).
  Cobre exclusivamente monitoramento turístico; cartografia/DRP é domínio separado (`AGENTS.md`).
- **Base normativa e técnica:**
  - [Matriz de Acesso](./ACCESS_MATRIX.md) (ata na [#13](https://github.com/rafaloct/jalapao-monitor-v2/issues/13) — linha `Mídia/snapshots`, §8 decisões pendentes D1–D4)
  - [Threat Model](./THREAT_MODEL.md) (§3.5 — STRIDE para mídia/snapshots)
  - [Política de Retenção e Minimização PII](./RETENTION_POLICY.md) (`DRAFT`, R8 e D1–D4)
  - [Contrato `media_snapshot`](../contracts/media-snapshot.md) (#121 — marcado `BLOCKED` aguardando este protocolo + D2/D3)
  - [ADR 0002 — Mídia do dia e câmera ao vivo](../adr/0002-midia-do-dia-e-camera-ao-vivo.md) (`PROPOSTA`)
  - [Cofre Comunitário CLPI](../contracts/community-clpi-vault.md) (AUD-5)
  - [Política de Timezone](../TIMEZONE_POLICY.md) (timestamps UTC no backend; janelas e exibição em BRT)

---

## 1. Proibição absoluta de biometria e vigilância individual

Regra inegociável aplicável tanto ao stream ao vivo quanto ao snapshot científico (e a eventual vitrine pública da ADR 0002):

1. **Proibido reconhecimento ou detecção facial para identificação:** é terminantemente proibido executar reconhecimento facial, extração/armazenamento de embeddings biométricos, identificação de indivíduos, leitura automática de placas veiculares para identificação pessoal (LPR/ALPR) ou rastreamento/correlação de um mesmo visitante entre quadros ou atrativos.
2. **Proibido áudio:** microfones e faixas de áudio permanecem fisicamente/logicamente desabilitados na câmera e bloqueados no gateway (`no-audio`).
3. **Proibição de uso punitivo ou automação:** imagens ou streams nunca alimentam decisão automática de fechamento, multa, bloqueio de reserva ou avaliação individual de trabalhadores/operadores.

---

## 2. Separação estrita dos dois produtos de mídia

O projeto separa física, lógica e juridicamente o **stream ao vivo** do **snapshot científico** (conforme `THREAT_MODEL.md` §3.5 e `media-snapshot.md` §1):

| Dimensão | Fluxo A — Stream ao vivo (sem histórico) | Fluxo B — Snapshot científico (`media_snapshot`) |
|---|---|---|
| **Finalidade única** | Mostrar situação ambiental/visual em tempo real (fluxo, nível da água, tempo/chuva) | Série temporal científica (ocupação agregada / paisagem / dinâmica ambiental para pesquisa) |
| **Persistência / histórico** | **ZERO gravação.** Sem DVR, sem VOD, sem replay, sem gravação em disco no gateway ou cliente | **1 imagem por hora** dentro do horário operacional BRT, gravada em `snapshot_store` dedicado e isolado |
| **Áudio** | Desabilitado | Não aplicável (imagem estática) |
| **Resolução máxima** | Limitada ao necessário para percepção situacional (ex.: ≤ 720p, bitrate contido para rede rural; proibido zoom óptico/digital em pessoas) | Reduzida antes da gravação (ex.: largura ≤ 1280 px, sem zoom sobre rostos; proibido arquivar original em alta definição para "mascarar depois") |
| **Metadados EXIF/GPS** | Removidos na borda/gateway | Stripping completo de EXIF/GPS pessoal antes de gravar; preserva apenas metadados sintéticos/operacionais do contrato `media_snapshot` |
| **Enquadramento e máscaras** | Ângulo alto/amplo de paisagem; *privacy masks* fixas aplicadas na câmera/borda sobre áreas sensíveis | Mesmas *privacy masks* aplicadas **antes** da persistência; falha na máscara = descarte imediato, nunca gravação bruta |
| **Público / audiência** | Papéis autorizados conforme decisão D1/D3 e matriz (`coordenador`, ou público apenas se aprovado expressamente e sem identificação pessoal) | **Exclusivo `pesquisa` (`pesquisador`)** em visão minimizada e auditada; **proibido** em exibição pública (`turista` / `/tv`) |

---

## 3. Regras técnicas obrigatórias de privacidade por desenho

### 3.1 Enquadramento e *Privacy Masks*

1. Toda instalação de câmera exige **ficha de enquadramento aprovada** pelo mantenedor e pelo gestor local (e aprovação comunitária em áreas CLPI, §4) antes de ligar o feed.
2. O enquadramento deve priorizar visão panorâmica do recurso natural (espelho d'água, trilha aberta, deck distante), evitando pontos de troca de roupa, banheiros, estacionamentos com placas legíveis, áreas residenciais vizinhas e postos de atendimento onde rostos fiquem em primeiro plano.
3. **Máscaras estáticas na origem (*privacy masks*):** zonas de passagem próxima, guaritas, residências ou vestiários são cobertas por polígonos opacos diretamente no firmware da câmera ou no primeiro estágio do gateway, antes do stream ou da gravação do snapshot.
4. Para **snapshots científicos**, além das máscaras estáticas, o pipeline deve garantir que não haja rostos identificáveis persistidos (caso a resolução/distância permita identificação, aplicar desfoque irreversível pré-persistência ou descartar o frame, respeitando a proibição de biometria §1).

### 3.2 Controle de acesso por papel e auditoria (`ACCESS_MATRIX.md`)

| Papel | Stream ao vivo | `snapshot_store` (científico) | Ação administrativa / retenção |
|---|---|---|---|
| `turista` / público | Acesso apenas se explicitamente liberado na vitrine pública sem identificação pessoal e após D1–D4 | **Proibido** (`N3`/`N6`) | **Proibido** |
| `operador` | Leitura restrita ao próprio atrativo (`atr`) se habilitado | **Proibido** | **Proibido** |
| `gerente` | Leitura do próprio empreendimento (`emp`) + solicitação de pausa/ocultação | **Proibido** (salvo relatório agregado) | **Proibido** |
| `coordenador` | Leitura territorial para operação (`ter`) | Leitura restrita sob política de pesquisa | Solicitar quarentena de snapshot (`snapshot.quarantined`) |
| `pesquisador` | **Proibido** (não precisa de vídeo ao vivo) | **Permitido** em visão minimizada, token revogável e log de acesso obrigatório | **Proibido** |
| `admin` | Manutenção técnica auditada (sem acesso contínuo injustificado) | Administra retenção, backups e descarte automático (sem visualização exploratória de conteúdo) | Configura *lifecycle*, revoga tokens e executa **D4** |

- **Auditoria:** todo acesso a `snapshot_store` gera log imutável (`actor_id`, `role`, `place_id`, `snapshot_id`, `server_timestamp` UTC) para rastreabilidade (**R — Repudiation** em `THREAT_MODEL.md` §3.5).

### 3.3 Governança comunitária (CLPI / AUD-5)

Em atrativos de comunidades tradicionais ou áreas com `requires_community_approval = true` (`community-clpi-vault.md`):
- Nenhuma câmera pode ser instalada, ligada ou exibida sem registro vigente de consentimento comunitário livre, prévio e informado (`community_approval_ref`).
- Áreas marcadas como `restricted_community` ou `blocked_private_residence` têm captura, stream e snapshot **terminantemente bloqueados** em nível técnico e contratual.
- A liderança comunitária (`lideranca_comunitaria`) tem poder de veto/revogação imediata da câmera a qualquer tempo.

### 3.4 Sinalização obrigatória em campo

Antes de qualquer ativação real, toda área coberta por câmera deve possuir sinalização física visível (em linguagem clara e acessível na entrada/portaria e próxima à área filmada) informando:
1. Presença de câmera no local e finalidade exclusiva (monitoramento de fluxo/paisagem; pesquisa científica sem gravação contínua);
2. Ausência de áudio e de reconhecimento facial/biometria;
3. Identificação do controlador institucional (definido em **D1**) e canal para exercício dos direitos do titular (**D4**).

---

## 4. Lacunas institucionais bloqueantes (D1–D4)

Conforme `ACCESS_MATRIX.md` §8 e `RETENTION_POLICY.md` §1/§3 (linha R8), este protocolo permanece `DRAFT` e **não autoriza coleta real** enquanto as quatro decisões abaixo não forem formalmente decididas pela instância responsável (UFT/NERUDS / FAPT / SEPLAN / assessoria jurídica):

| Decisão | Lacuna aberta | O que precisa ser definido para liberar | Estado atual |
|---|---|---|---|
| **D1 — Controlador, Operador e Base Legal** | Quem responde formalmente como Controlador, Operador e Encarregado (DPO) na LGPD, e qual a base legal exata (art. 7º III/IV/I) para stream e snapshot | Ato/termo institucional nomeando responsáveis e base legal por produto | **PENDENTE (humano)** |
| **D2 — Prazo e regra de retenção** | Por quanto tempo o `snapshot_store` científico guarda cada imagem horária (ex.: 90 dias, 1 ciclo do Plano de Manejo ou anonimização definitiva) e como se dá a expiração física | Prazo máximo por classe, regra de descarte automático verificável e evento `snapshot.retention_expired` | **PENDENTE (humano)** |
| **D3 — Consentimento e sinalização** | Texto padrão das placas de aviso no local, modelo de termo com o dono do atrativo e regra para áreas com presença frequente de menores/grupos vulneráveis | Aprovação do texto de sinalização, termos de adesão e política de consentimento/enquadramento | **PENDENTE (humano)** |
| **D4 — Direitos do titular** | Canal público, responsável e SLA (ex.: 15 dias, LGPD art. 18–19) para pedidos de informação, correção, oposição ou eliminação de snapshot em que pessoa alegue estar identificável | Fluxo de atendimento, canal oficial publicado em `/privacidade` e procedimento de `snapshot.quarantined`/eliminação | **PENDENTE (humano)** |

### 4.1 Conflito técnico pendente com a ADR 0002

A [ADR 0002](../adr/0002-midia-do-dia-e-camera-ao-vivo.md) (§6.2) propôs o uso de detecção automatizada de pessoas/rostos na nuvem apenas para reter fotos do dia em fila de moderação humana. Como `media-snapshot.md` §1.2.2 e o §1 deste protocolo proíbem detecção facial/biometria, **qualquer exceção ou alternativa técnica (ex.: moderação humana direta sem detector automático de rosto)** depende de decisão explícita do mantenedor antes da implementação.

---

## 5. Gate de liberação para uso real

Nenhuma câmera ou captura entra em operação real sem:
1. Aprovação explícita deste protocolo pelo mantenedor (apontando commit/versão);
2. Resolução formal de **D1, D2, D3 e D4**;
3. Ficha de enquadramento, *privacy masks* testadas e placas físicas instaladas em campo;
4. Validação do checklist de privacidade de mídia prevista no plano de piloto (`FIELD_VALIDATION_CHECKLISTS.md`).
