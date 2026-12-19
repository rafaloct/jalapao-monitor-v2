# Threat model — superfícies do Jalapão Monitor

- **Status:** `PROPOSED` — companheiro da
  [`ACCESS_MATRIX.md`](./ACCESS_MATRIX.md), já **aprovada** na
  [Issue #13](https://github.com/rafaloct/jalapao-monitor-v2/issues/13)
  (ata de 2026-10-06, [PR #29](https://github.com/rafaloct/jalapao-monitor-v2/pull/29)
  merge `793958c`). Este threat model aguarda a aprovação do mantenedor na #13,
  apontando o commit da revisão GH-105 — promovido pela
  [Issue #105](https://github.com/rafaloct/jalapao-monitor-v2/issues/105).
- **Tarefa original:** [Issue #19](https://github.com/rafaloct/jalapao-monitor-v2/issues/19);
  **extensão STRIDE das superfícies futuras:** Issue #105, sobre `develop`
  (base `be83f66`), reconciliada com a ADR 0001 e com a matriz aprovada.
- **Base original:** `main @ a6d9bfe1507f9d75e6d4a872c17501c435204634`;
  reconciliada com a ADR 0001 (`docs/adr/0001-authoritative-backend.md`,
  [PR #28](https://github.com/rafaloct/jalapao-monitor-v2/pull/28)).
  Diferenças desta revisão: §6.

## 1. Escopo e ativos

Cobre as superfícies nomeadas na #13: **QR/tokens públicos, API, displays,
impressora, mídia**, além do cliente tablet, transporte e backend. QR, impressora
e mídia são futuros (#5, #6, #10) — modelados por papel previsto, não por código
existente; nada aqui presume implementação.

| Ativo | Impacto se comprometido |
|---|---|
| Integridade do fluxo (fila/contagens/reservas) | Decisão de manejo e operação do atrativo corrompidas |
| PII de hóspedes/proprietários | Exposição LGPD, dano a titulares |
| Disponibilidade do backend | Parada da operação de campo |
| Tokens/credenciais de dispositivo | Escrita falsa em nome do atrativo |
| Confiança pública (TV/QR) | Informação falsa a turistas |

## 2. Limites de confiança

```
turista/QR ─┐
display TV ─┤
agência ────┤
operador ───┼─► [FRONTEIRA 1: transporte público] ─► API/backend ─► [FRONTEIRA 2: store autoritativo]
gerente ────┤                                              │
coordenador─┘                                              ▼
                                                    exports/Hub/TV/pesquisa
                                                   [FRONTEIRA 3: consumidores]
admin (FRONTEIRA 4: plano de controle — regras, backups, usuários)
```

## 3. Ameaças por superfície (STRIDE)

As quatro superfícies futuras (§3.1, §3.3–§3.5) têm cobertura STRIDE explícita:
uma linha por categoria — **S**poofing, **T**ampering, **R**epudiation,
**I**nformation disclosure, **D**enial of service, **E**levation of privilege.
Categoria sem cenário próprio é registrada como `n/a` com a justificativa, para
que a completude seja verificável. As superfícies atuais (§3.2, §3.6, §3.7)
mantêm o formato resumido original.

### 3.1 QR / tokens públicos (turista, agência) — futuro, epic #5

| STRIDE | Cenário | Mitigação proposta |
|---|---|---|
| **S** — Spoofing | Token sequencial/enumerável lê reserva de outro; QR falsificado apresentado no balcão | Token opaco de alta entropia, escopo `self`, expiração curta (D7); check-in só confirmado pelo backend autoritativo (restrição #5) |
| **T** — Tampering | Alterar payload do voucher (pax, slot, grupo) para forjar check-in | QR assinado e validação server-side; transições de status (`emitido→confirmado→utilizado/cancelado/no-show`) só por comando confirmado; modo offline nunca gera falsa confirmação (restrição #5; cruza T10/ADR §5) |
| **R** — Repudiation | Turista ou agência nega emissão/check-in realizado | Trilha de eventos com `idempotency_key`, ator e timestamp do servidor; status não retrocede sem evento corretivo registrado |
| **I** — Info disclosure | Consulta pública do voucher expõe PII do titular ou de terceiros | Resposta mínima (status/posição); QR não carrega PII visível (restrição #5); escopo `self` anti-enumeração (N9, T7) |
| **D** — Denial of service | Emissão/consulta em massa de vouchers; flood no endpoint público; falsos enfileirados no balcão | Rate limit por token/IP; expiração curta (D7); captcha na criação se necessário |
| **E** — Elevation | Token público invoca endpoints internos ou executa comandos | Deny-by-default (N7/N9); `turista` não executa comandos até o desenho da #5 (matriz "API de comandos"; D7); escopo de leitura mínimo |

### 3.2 API e transporte

| Ameaça | Cenário | Mitigação |
|---|---|---|
| Sniffing | HTTP cleartext expõe dados/PII em Wi-Fi de campo | HTTPS obrigatório no alvo (risco R4 do baseline) |
| Replay | Reenvio de comando capturado | `idempotency_key` + dedup; timestamp do servidor |
| Escrita falsa | Qualquer cliente escreve (regras abertas hoje) | Auth de dispositivo pareado; RLS/regras por papel (N10) |
| Dedup insuficiente | Timeout pós-envio duplica coleta | Modelo F3 da ADR: dedup server-side |
| DoS | Flood de comandos | Rate limit por dispositivo/ator; limites de payload |

### 3.3 Displays / TV — papel `display_tv`

| STRIDE | Cenário | Mitigação |
|---|---|---|
| **S** — Spoofing | Dispositivo não autorizado assina o feed; fonte falsa alimenta a TV | Canal autenticado por dispositivo de exibição (`display_tv` provisionado conforme matriz §5) |
| **T** — Tampering | Conteúdo agregado adulterado em trânsito ou na origem (ex.: "lotado" vira "livre") | Feed derivado somente de eventos confirmados no backend autoritativo; transporte autenticado; revisão de payload antes da exibição |
| **R** — Repudiation | `n/a` para o ator display — consumidor read-only não emite comandos; o repúdio relevante é do produtor do feed, coberto pela trilha de auditoria de eventos (requisito #13) | — |
| **I** — Info disclosure | Feed contém registro individual ou PII | Somente classe `publico` + agregado (N6, T6); payload revisado campo a campo contra a matriz §2 |
| **D** — Denial of service | Assinaturas realtime em massa esgotam o backend; TV sem dados exibe tela velha/enganosa | Rate limit e conexões limitadas por dispositivo; estado "sem dados" explícito e indisponibilidade visível em vez de dado desatualizado |
| **E** — Elevation | Token da TV lê além do escopo (registros individuais, outros atrativos, endpoints internos) | Escopo read-only agregado do próprio atrativo (T6); deny-by-default |

### 3.4 Impressora térmica — futuro, epic #6

| STRIDE | Cenário | Mitigação |
|---|---|---|
| **S** — Spoofing | Emissor não autorizado emparelha (Bluetooth/LAN) ou injeta job de impressão como se fosse o tablet | Impressão sempre mediada pelo tablet pareado/autorizado; a impressora nunca é cliente direto da API |
| **T** — Tampering | Conteúdo do recibo adulterado (pax, valor, senha/grupo) entre comando e papel | Toda impressão nasce de transação confirmada no backend com ID auditável (aceite #6); código/QR de conferência no corpo do recibo |
| **R** — Repudiation | Operador nega reimpressão ou cancelamento; turista alega não ter recebido | `reprint_count` e trilha de reimpressão/cancelamento; estorno com histórico (escopo #6) |
| **I** — Info disclosure | PII (nome/telefone) impressa em papel exposto/perdido ou retida em spool do dispositivo | Payload mínimo por papel; descarte definido (D2); job limitado ao tablet mediador |
| **D** — Denial of service | Fila de impressão inundada; impressora indisponível bloqueia a operação do atrativo | Fila local limitada e observável; falha de impressão nunca marca a transação como concluída |
| **E** — Elevation | Canal/adapter de impressão vira vetor de escrita no backend ou no tablet | `PrinterAdapter` como saída unidirecional, sem credencial própria; somente dados de transação já validada entram no job |

### 3.5 Mídia / snapshots — futuro, epic #10

| STRIDE | Cenário | Mitigação |
|---|---|---|
| **S** — Spoofing | Publisher/câmera falsa injeta stream ou snapshot; token de visualização reutilizado por terceiro | Autenticação do publisher no media gateway; acesso por papel/token revogável (matriz §5) |
| **T** — Tampering | Metadata de snapshot adulterada (atrativo, timestamp, câmera, protocolo/versão) | Snapshot persistido em store separado do stream, com metadata registrada no ato pelo scheduler (escopo #10) |
| **R** — Repudiation | Acesso indevido a imagem é negado pelo executor; titular contesta consentimento | Log de acesso por papel; consentimento, sinalização e direitos do titular são decisões institucionais (D2/D3/D4) — o log não substitui a decisão |
| **I** — Info disclosure | Pessoa identificável em imagem; snapshot vaza para visão pública; stream ganha histórico acidental | Enquadramento/privacy masks e resolução adequada; classe `pesquisa`/`pii`, nunca `publico`; stream sem gravação; visão minimizada como padrão (D2); proibido reconhecimento facial/biometria (restrição #10) |
| **D** — Denial of service | Câmera/gateway fora do ar ou banda saturada degrada o produto silenciosamente | Detecção de indisponibilidade da câmera (escopo #10); scheduler de snapshot separado do stream; degradação explícita |
| **E** — Elevation | Acesso de visualização escala para arquivo bruto, administração do gateway ou outro atrativo | Escopo por papel (`coordenador` territorial, `pesquisador` minimizado); store separado; deny-by-default |

### 3.6 Cliente tablet

| Ameaça | Cenário | Mitigação |
|---|---|---|
| Credencial privilegiada embarcada | PIN/fallback atual dá fluxo gestor (R1) | Provisionamento por pareamento (ACCESS_MATRIX §5); remoção na #24 |
| Roubo/perda do tablet | Escrita falsa continuada | Token curto revogável; T9 |
| Estado falso local | Item "salvo" sem servidor | Confirmação server-side (ADR §4–§6) |

### 3.7 Backend / admin (fronteira 4)

| Ameaça | Cenário | Mitigação |
|---|---|---|
| Privesc | Regra aberta permite alterar schema/usuários | Regras fechadas, `_superusers` restrito, MFA avaliável (D6) |
| Auditoria ausente | Não se sabe quem aprovou/alterou | Trilha de auditoria por ator (requisito #13) |
| Perda de dados | VPS único sem restore testado | Backup versionado + restore drill (roadmap) |
| Vazamento de secret | Credencial em código/docs | Secrets fora do código; baseline já registra divergência (R1) |

## 4. Ameaças herdadas do baseline (resumo de verificação)

Cruzam com a lista R1–R7 da matriz aprovada. Estado na revisão GH-105:

| # | Risco | Estado |
|---|---|---|
| R1 | Fallback de PIN local com privilégio de gestor | **Resolvido na #24** — auth exclusiva por conta PocketBase; ver `CREDENTIAL_TRANSITION.md` |
| R2 | Regras de collection abertas; sync sem token | Aberto |
| R3 | Aprovação de `places` com falso positivo local | **Resolvido na #24** — sucesso só com resposta do servidor |
| R4 | Transporte HTTP cleartext configurável | Mitigado no cliente de produção (PR #48, #46) — manifesto principal sem exceção cleartext e `PB_URL` HTTPS nos examples; exceções só staging (emulador) e e2e (loopback), com guard em CI. Painel Zero Trust/rate limit segue gate humano na #46 |
| R5 | Hub protegido por senha única compartilhada | Aberto |
| R6 | Duplicata multi-tablet na janela de sync | Aberto — mitigável por dedup server-side (ADR F3) |
| R7 | PII sem separação de classe | Aberto — separação exigida pela matriz §2 |

## 5. Pendências

- **Aprovação deste threat model** pelo mantenedor na #13, apontando o commit da
  revisão GH-105 (promovido pela #105). A matriz companheira já foi aprovada na
  mesma issue (ata de 2026-10-06, merge `793958c`).
- Decisões institucionais pendentes de `ACCESS_MATRIX.md` §8: D1–D4 (finalidade,
  retenção, consentimento, direitos do titular), D6 (MFA), D7 (tokens públicos).
- Protocolo de privacidade de mídia (proposta 10.1 da decomposição) antes de
  qualquer uso real da superfície §3.5.
- Cenários T1–T10 viram casos de teste na implementação das APIs.

## 6. Registro de revisão — diferenças da versão PROPOSED inicial

Revisão GH-105 (2026-11-20, issue #105), sobre `develop` (base `be83f66`):

- Cabeçalho corrigido: a matriz já estava aprovada (ata na #13); quem aguarda
  aprovação é este documento. Registrada a promoção via #105 com commit
  apontado no comentário da issue.
- §3.1, §3.3, §3.4 e §3.5 reescritas com STRIDE explícito — uma linha por
  categoria (6 por superfície). Categorias sem cenário próprio marcadas `n/a`
  com justificativa (§3.3 **R**). Cenários e mitigações da versão anterior foram
  preservados e expandidos com referências aos epics #5/#6/#10, à ADR 0001 e à
  matriz aprovada (N6–N10, T6–T10, D2–D7).
- §4 convertida em tabela de estado: R1/R3 marcados resolvidos (#24,
  `CREDENTIAL_TRANSITION.md`); R4 marcado parcialmente mitigado.
- §5 atualizada: pendência da matriz removida (aprovada); acrescentadas a
  aprovação deste documento e o protocolo de mídia.
- Nenhuma decisão D1–D7 assumida; nenhuma alteração funcional ou de código.
