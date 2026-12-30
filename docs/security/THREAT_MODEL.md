# Threat model — superfícies do Jalapão Monitor

- **Status:** `PROPOSED` — companheiro da
  [`ACCESS_MATRIX.md`](./ACCESS_MATRIX.md), já **aprovada** na
  [Issue #13](https://github.com/rafaloct/jalapao-monitor-v2/issues/13)
  (ata de 2026-10-06, [PR #29](https://github.com/rafaloct/jalapao-monitor-v2/pull/29)
  merge `793958c`). Revisado em **2026-12-19** sobre `main @ fc1df01`
  (ata de revisão na §7): superfícies que saíram do papel — conta do turista e
  push, galeria de fotos do cadastro, pagamentos Mercado Pago, aprovação de
  atrativo pelo gestor e CI/Test Lab/Maestro — entraram com ameaça, mitigação
  implementada e pendência separadas. **Nenhuma decisão LGPD D1–D4 foi tomada
  nesta revisão** (§7.3); este documento continua aguardando aprovação do
  mantenedor Rafael na #13 e a #13 permanece aberta.
- **Tarefa original:** [Issue #19](https://github.com/rafaloct/jalapao-monitor-v2/issues/19);
  **extensão STRIDE das superfícies futuras:** Issue #105, sobre `develop`
  (base `be83f66`), reconciliada com a ADR 0001 e com a matriz aprovada.
- **Base original:** `main @ a6d9bfe1507f9d75e6d4a872c17501c435204634`;
  reconciliada com a ADR 0001 (`docs/adr/0001-authoritative-backend.md`,
  [PR #28](https://github.com/rafaloct/jalapao-monitor-v2/pull/28)).
  Diferenças desta revisão: §6.

## 1. Escopo e ativos

Cobre as superfícies nomeadas na #13: **QR/tokens públicos, API, displays,
impressora, mídia**, além do cliente tablet, transporte e backend. QR e
impressora seguem modelados por papel previsto (#5, #6). Desde a revisão
GH-105, superfícies novas passaram a existir e são modeladas pelo que foi
entregue, sem presumir o que falta: **conta do turista (`/conta`) e Web
Push/VAPID** (#324, fechada com prova só em staging), **galeria de fotos do
cadastro do local** (#323, fechada em staging; migration de produção é gate),
**pagamentos Mercado Pago** (#168, prova de dinheiro real controlada com Pix
de R$ 1 pago/estornado/conciliado, split desligado), **aprovação de atrativo
pelo gestor** (PR #395) e **CI com Maestro local e Firebase Test Lab só no
release** (#383/#385). A ADR 0001 foi emendada (PR #399, fechando a #2):
backend autoritativo no confirmado + outbox local durável no tablet,
PocketBase vigente.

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

### 3.8 Conta do turista (`/conta`) e Web Push / VAPID — #324

| Ameaça | Cenário | Mitigação implementada | Pendente |
|---|---|---|---|
| Enumeração de pedido/fila | Terceiro consulta ou cancela pedido alheio | Preço e estado decididos no servidor (`order.place`/`order.cancel` validados em staging, PASS 28/28 com dados sintéticos apagados); resposta mínima por escopo `self` | Prova em produção e em aparelho real de turista |
| Vazamento de chave VAPID privada | Assinatura push forjada em nome do Hub | VAPID gerado/ativado só em staging na prova da #324; segredo fora do código | Ativação em produção é gate de Rafael; rotação e custódia registradas antes do go-live |
| Push com PII | Notificação expõe nome/telefone na tela bloqueada | Payload de notificação sem PII (status/posição), coerente com a classe `publico` da matriz §2 | Revisão campo a campo do payload final de produção |
| Subscription sequestrada | Endpoint de push de terceiro recebe avisos da fila | Subscription vinculada à sessão/pedido, revogável no cancelamento | Expiração e limpeza de subscriptions órfãs em produção |

### 3.9 Galeria de fotos do cadastro do local — #323

Distinta da mídia/snapshot do epic #10 (§3.5): aqui a foto é do **cadastro do
atrativo** (PlaceFormScreen → PocketBase → Hub), não observação de pessoas.

| Ameaça | Cenário | Mitigação implementada | Pendente |
|---|---|---|---|
| Upload arbitrário | Arquivo malicioso ou fora do escopo entra como foto do local | Upload autenticado pelo tablet vinculado; prova em staging (tablet B → PocketBase/Hub, dado sintético limpo depois) | Validação de tipo/tamanho e varredura no caminho de produção |
| Foto com pessoa identificável | Imagem do cadastro expõe turista/operador no Hub público | Foto tratada como conteúdo do cadastro, não como `publico` automático; consentimento de mídia continua D3 | Regra de publicação/moderação e D2/D3 antes de foto real em produção; migration de produção é gate de Rafael |
| EXIF/localização | Metadados da foto vazam coordenada ou aparelho | — (não verificado nesta revisão) | Remoção de EXIF na ingestão, a confirmar em código antes do go-live |
| Troca de foto de outro atrativo | Gerente/operador altera galeria alheia | Escopo por atrativo da matriz (operador `atr`, gerente `emp`); aprovação de cadastro separada (§3.11) | Teste negativo T1/T2 específico da galeria em produção |

### 3.10 Pagamentos Mercado Pago — #168

| Ameaça | Cenário | Mitigação implementada | Pendente |
|---|---|---|---|
| Webhook forjado | `paid` falso libera entrada sem pagamento | Webhook de produção configurado com segredo próprio; trio de credenciais PJ fora do código (Secret Manager, acesso só da conta de serviço da VM); prova real: order Pix R$ 1,00 promoveu a `paid` só via webhook e o ledger conciliou | Seller/atrativo real e decisão de split (gate de Rafael); `quality_evaluation` bloqueado por OAuth PJ/test seller no MCP |
| Replay/dupla cobrança | Reenvio de order ou webhook duplica lançamento | Idempotência de order e ledger que zerou no estorno total da prova (`refunded`) | Prova com seller real e valor de operação em campo |
| Vazamento de credencial MP | Access token/secret em código, log ou chat | Credenciais só no cofre/Secret Manager; rotação do trio feita em conjunto (client id/secret/webhook secret) | Rotação periódica e alerta de expiração definidos no go-live |
| Split indevido | Repasse a atrativo errado ou sem contrato | Split **desligado** na prova; nenhum repasse automático | Modelo comercial/split é decisão expressa de Rafael, com contrato do atrativo |
| PII do pagador | Dados do Pix expostos em Hub/exportação | Ledger guarda valores/estado, não PII de pagador além do necessário à conciliação | Base legal e retenção do dado financeiro entram em D1/D2 |

### 3.11 Aprovação de atrativo pelo gestor — PR #395

| Ameaça | Cenário | Mitigação implementada | Pendente |
|---|---|---|---|
| Aprovação indevida / autoaprovação | Gerente aprova o próprio cadastro sem controle, ou regra bloqueia quem devia aprovar | Causa raiz identificada (regra AUD-5/CLPI) e corrigida no PR #395 com migration em staging e prova em campo (tablet B): gestora aprova atrativo sem CLPI quando aplicável, com auditoria do ator | Exercitar o ciclo completo do gerente e a trava CLPI/AUD-5 onde ela deve bloquear, em produção |
| Falso positivo local | Tela diz "aprovado" sem o servidor confirmar | Resolvido desde a #24 (R3): sucesso só com resposta do servidor; outbox durável (ADR 0001 emendada) não marca confirmado sem backend | — |

### 3.12 CI, Maestro e Firebase Test Lab — #383/#385

| Ameaça | Cenário | Mitigação implementada | Pendente |
|---|---|---|---|
| Código/dado de teste vaza para nuvem de terceiros | Fluxo de teste com dado real roda fora da frota | Maestro **local/self-hosted** por decisão de Rafael (fluxo somente leitura provado 1/1 em tablet real); Test Lab restrito a release tags/dispatch/nightly (PR #385), fora do caminho de cada PR | Revisar o que o Test Lab recebe no release (APK/dados sintéticos) antes do primeiro uso |
| Dependência de serviço descontinuado | Test Lab depreciado (suporte até 2027-09-30) vira gate único | Decisão registrada: Maestro local é o caminho principal; Test Lab só no release | Plano de saída do Test Lab antes do fim do suporte |
| Agente de teste com credencial ampla | Automação toca produção ou tablet alheio | Dono único por tablet, lock e evidência antes/depois; dados de campo sintéticos identificados | — |

### 3.13 Offline-first e outbox durável — ADR 0001 emendada (PR #399)

| Ameaça | Cenário | Mitigação decidida/implementada | Pendente |
|---|---|---|---|
| Confirmação falsa offline | Item aparece "salvo/confirmado" sem backend | ADR emendada: backend é autoritativo **no confirmado**; outbox local durável guarda a intenção, nunca a confirmação (cruza T10) | D-D/D-E condicionam eventual FastAPI+PostgreSQL; PocketBase segue vigente |
| Replay da outbox | Reenvio após reconexão duplica visita/pedido | `idempotency_key` + dedup server-side (modelo F3 da ADR) | Prova multi-tablet da janela de sync (R6) em campo |
| Tablet roubado com outbox | Intenções e token vazam juntos | Token revogável por dispositivo (matriz §5); outbox sem PII além do operacional mínimo | Criptografia em repouso do aparelho como requisito de frota (MDM) |

## 4. Ameaças herdadas do baseline (resumo de verificação)

Cruzam com a lista R1–R7 da matriz aprovada. Estado verificado na revisão
de 2026-12-19 (§7), sobre `main @ fc1df01`:

| # | Risco | Estado |
|---|---|---|
| R1 | Fallback de PIN local com privilégio de gestor | **Resolvido na #24** — auth exclusiva por conta PocketBase; ver `CREDENTIAL_TRANSITION.md` |
| R2 | Regras de collection abertas; sync sem token | **Fechamento em camadas** (matriz §6): exclusões bloqueadas, catálogos restritos, tablets vinculados a contas `posto-NN`, conta de serviço no servidor do Hub e SEC-3 fechando leitura/escrita anônimas nas collections operacionais. Escopo fino por `place_id` e `device_id` na API v1 seguem pendentes (matriz §3.1) |
| R3 | Aprovação de `places` com falso positivo local | **Resolvido na #24** — sucesso só com resposta do servidor; fluxo do gestor corrigido/provado no PR #395 (§3.11) |
| R4 | Transporte HTTP cleartext configurável | Mitigado no cliente de produção (PR #48, #46) — manifesto principal sem exceção cleartext e `PB_URL` HTTPS nos examples; exceções só staging (emulador) e e2e (loopback), com guard em CI. Painel Zero Trust/rate limit segue gate humano na #46 |
| R5 | Hub protegido por senha única compartilhada | **Resolvido** (matriz §6) — `/painel` e `/pagamentos` com login por conta PocketBase e papel; leituras públicas no servidor via conta de serviço |
| R6 | Duplicata multi-tablet na janela de sync | Aberto — desenho fechado pela ADR 0001 emendada (outbox durável + dedup server-side, §3.13); prova multi-tablet em campo pendente |
| R7 | PII sem separação de classe | Aberto — classes definidas na matriz §2 e retenção organizada em `RETENTION_POLICY.md` (`DRAFT`); falta a decisão D1–D4 (§7.3) e a imposição completa nas projeções/exportações |

## 5. Pendências

- **Aprovação deste threat model** pelo mantenedor Rafael na #13, apontando o
  commit desta revisão de 2026-12-19. A matriz companheira já foi aprovada na
  mesma issue (ata de 2026-10-06, merge `793958c`). A #13 **não fecha** com
  esta revisão.
- Decisões LGPD **D1–D4 explicitamente pendentes de Rafael** (§7.3), além de
  D6 (MFA/política de sessão) e D7 (tokens públicos) da matriz §8. Nenhuma foi
  decidida, presumida ou preenchida por esta revisão.
- Produção das superfícies novas é gate, não decorrência desta ata: push/VAPID
  em produção e aparelho real (§3.8), migration e foto real da galeria (§3.9),
  seller/atrativo real e split (§3.10).
- Protocolo de privacidade de mídia (proposta 10.1 da decomposição) antes de
  qualquer uso real da superfície §3.5; D3 condiciona também foto real na §3.9.
- Cenários T1–T12 e os negativos das §3.8–§3.13 viram casos de teste nas
  respectivas implementações/provas de campo.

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

## 7. Ata de revisão — 2026-12-19

Revisão documental sobre `main @ fc1df01`, no âmbito da
[Issue #13](https://github.com/rafaloct/jalapao-monitor-v2/issues/13)
(segurança, identidade, permissões e LGPD). Fontes lidas nesta revisão:
este documento, [`ACCESS_MATRIX.md`](./ACCESS_MATRIX.md) (aprovada, com a
emenda #170 e a imposição da API v1 nos PRs #345/#350) e
[`RETENTION_POLICY.md`](./RETENTION_POLICY.md) (`DRAFT`, aguardando D1–D4).

### 7.1 O que foi verificado

| Item | Estado verificado | Onde entrou |
|---|---|---|
| ADR 0001 emendada (PR #399, merge em 2026-12-19; fecha a #2) | Backend autoritativo no confirmado + outbox local durável; PocketBase vigente; FastAPI+PostgreSQL condicionado a D-D/D-E | §1, §3.13, R6 |
| Aprovar do gestor (PR #395, merge em 2026-12-19) | Causa na regra AUD-5/CLPI; migration em staging; prova em campo no tablet B; ciclo completo do gerente ainda não exercido | §3.11, R3 |
| Push da fila do turista (#324, fechada) | Web Push/VAPID provado **só em staging**; produção e recebimento em aparelho real pendentes | §3.8 |
| Galeria de fotos do cadastro (#323, fechada) | Tablet B → PocketBase/Hub em staging, dado sintético limpo; migration de produção é gate de Rafael | §3.9 |
| Maestro/Test Lab (#383 fechada; PR #385 merge em 2026-12-19) | Maestro local/self-hosted (fluxo somente leitura 1/1 em tablet real); Test Lab só em release/dispatch/nightly; depreciação do Test Lab com suporte até 2027-09-30 registrada | §3.12 |
| Mercado Pago PJ (#168, aberta) | Prova de dinheiro real controlada concluída: Pix R$ 1,00 pago via webhook, ledger conciliado, estorno total e ledger zerado; split desligado; seller/atrativo real pendente | §3.10 |
| Riscos R1–R7 do baseline | R1/R3 resolvidos (#24), R2 fechado em camadas (SEC-1/2/3), R5 resolvido (login por papel no Hub), R4 mitigado com gate na #46, R6/R7 abertos com desenho/decisão pendentes | §4 |
| Matriz de acesso | Aprovada (ata 2026-10-06) e emendada (#170); imposição parcial na API v1 com limites declarados (matriz §3.1) | §3.2, §4 |

### 7.2 O que esta ata não afirma

- Não afirma deploy, go-live ou uso operacional em produção de nenhuma
  superfície nova: push, galeria e pagamentos têm prova em staging/controlada,
  e produção segue gate expresso de Rafael.
- Não afirma validação em campo além das provas citadas (tablet B na galeria
  e no Aprovar; Maestro somente leitura em tablet real).
- Não aprova este threat model: a aprovação é ato do mantenedor na #13,
  apontando o commit. A #13 permanece aberta após esta revisão.

### 7.3 Decisões LGPD D1–D4 — pendentes de Rafael (não decididas aqui)

As quatro decisões da matriz §8, organizadas pela
[`RETENTION_POLICY.md`](./RETENTION_POLICY.md) §7, continuam **explicitamente
pendentes de Rafael** (e, quando aplicável, da instância institucional/
assessoria jurídica que ele indicar). Esta revisão não escolhe base legal,
prazo, canal nem responsável:

| # | Decisão pendente | O que já está organizado | O que falta Rafael decidir |
|---|---|---|---|
| **D1** | Finalidade e base legal por classe de dado, com responsável nomeado | Papéis LGPD e bases candidatas por recorte (retenção §1/§3); classes da matriz §2 | Nomear controlador/operador/encarregado; fixar a base legal de cada classe (incl. dado financeiro do §3.10 e push do §3.8); limiar de anonimização para pesquisa |
| **D2** | Retenção de `pii` em `reservations` e de mídia | Prazos candidatos por recorte (retenção §3) e técnica de eliminação por sobrescrita (§5.1) | Prazos definitivos de reserva/cadastro/grupo; retenção de foto da galeria (§3.9) e de mídia/snapshot (§3.5); rotação de backups e reaplicação de eliminações |
| **D3** | Consentimento para mídia/snapshot e avisos ao turista | Superfície de mídia `BLOCKED` sem protocolo; foto de cadastro separada da observação de pessoas | Política de consentimento, sinalização e enquadramento; regra de publicação/moderação de foto real do atrativo |
| **D4** | Direitos do titular (acesso/correção/exclusão) e prazo de resposta | Minuta de procedimento com prazo candidato (retenção §6) | Canal oficial, responsável pelo atendimento, prazo de resposta e fluxo de negação justificada |

Correlatas, também pendentes e não decididas aqui: **D6** (MFA para
`admin`/`coordenador` e política de sessão/token) e **D7** (validade e escopo
dos tokens públicos de QR/voucher), da matriz §8.
