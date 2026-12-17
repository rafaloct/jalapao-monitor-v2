# Contrato — Consulta pública de voucher/token (escopo `turista`)

- **Status:** `PROPOSED` — tarefa [Issue #92](https://github.com/rafaloct/jalapao-monitor-v2/issues/92) (Epic [#7](https://github.com/rafaloct/jalapao-monitor-v2/issues/7)).
- **Relação com a Issue #5:** a modelagem completa de voucher/QR (emissão, pagamento, check-in por balcão e ciclo de vida integral da [Issue #5](https://github.com/rafaloct/jalapao-monitor-v2/issues/5), fechada) continua sujeita à decisão do mantenedor. Este documento define **apenas o contrato mínimo de leitura pública pelo `turista`** para consulta do próprio status/posição sem exposição de dados pessoais (PII).
- **Referências normativas e de segurança:**
  - [Threat Model](../security/THREAT_MODEL.md) (§3.1 — QR / tokens públicos)
  - [Matriz de Acesso](../security/ACCESS_MATRIX.md) (papel `turista`, regras N3, N7, N9 e T7)
  - [Política de Timezone](../TIMEZONE_POLICY.md) (armazenamento em UTC, virada de dia e exibição em BRT)
  - [Contrato de posição na fila](./queue-notification.md) (`queue_token` existente em `visits`)

---

## 1. Escopo e princípio de minimização (escopo `turista`)

O papel `turista` possui exclusivamente permissão de leitura do próprio estado operacional (`R(self)` na [Matriz de Acesso](../security/ACCESS_MATRIX.md) §3).

- **Operação permitida:** consulta somente leitura (`GET` / equivalente) pelo próprio portador do token.
- **Operações proibidas (N7 da Matriz de Acesso):** o token público de consulta **nunca** autoriza escrita, criação, alteração, cancelamento, check-in nem execução de comandos operacionais.
- **Zero PII (N3 e LGPD art. 6º, III):** a consulta pública nunca lê, trafega ou retorna dados pessoais do titular ou de terceiros. O QR ou token de consulta também não embute PII em seu payload (conforme [Threat Model](../security/THREAT_MODEL.md) §3.1 — *Info disclosure*).

---

## 2. Formato e emissão do token rotativo

Para impedir enumeração sequencial (**S — Spoofing** em [THREAT_MODEL.md](../security/THREAT_MODEL.md) §3.1), o identificador público de consulta deve ser opaco e imprevisível:

| Propriedade | Regra mínima | Observação |
|---|---|---|
| Natureza | Token opaco aleatório (CSPRNG) ou token assinado sem PII | Nunca usar ID primário de banco (`visits.id`, `reservations.id`) nem número sequencial (`G-042` isolado) |
| Entropia | **≥ 120 bits** efetivos (ex.: 24+ caracteres alfanuméricos base32/base36/hex URL-safe, padrão `^[a-z0-9]{20,40}$` já usado em `queue_token`) | Resistente a busca por força bruta dentro da janela de validade |
| Escopo | Vinculado a **um único grupo/atendimento e um único atrativo** (`self`) | Um token não concede visão de outros grupos nem de outros atrativos |
| Rotação / derivação pública | Quando houver exibição de identificador visual ou exportação, projetar código efêmero diário (`G-###` no dia BRT ou `P-xxxxxxxxxx` via HMAC-SHA256 com salt rotativo diário) | Evita correlação cruzada entre dias diferentes |
| Transporte | HTTPS obrigatório; token passado no caminho ou query sem persistência em logs públicos ou caches compartilhados (`Cache-Control: no-store`) | Impede vazamento em caches intermediários |

---

## 3. Regras de expiração e anti-replay

Conforme a mitigação de **Spoofing**, **Tampering** e **DoS** no [Threat Model](../security/THREAT_MODEL.md) §3.1 (e decisão pendente D7), o token público é estritamente temporário:

1. **Âncora temporal (BRT):** toda janela diária é calculada em `America/Sao_Paulo` (BRT = UTC-3), enquanto o armazenamento e a comparação de timestamps no servidor ocorrem em UTC ([Política de Timezone](../TIMEZONE_POLICY.md)).
2. **Expiração curta (TTL):**
   - **Token de fila/atendimento no dia:** válido apenas no dia BRT de emissão e revogado automaticamente na **virada do dia BRT (00:00 America/Sao_Paulo)** ou após **janela de graça pós-encerramento** (ex.: 2 horas após o registro de saída/conclusão para o turista ainda visualizar o encerramento, nunca ultrapassando a virada do dia seguinte).
   - **Token de reserva com horário marcado (futuro #5):** janela estrita vinculada à data da reserva, expirando ao término do dia operacional BRT correspondente ou após cancelamento/`no-show`.
3. **Anti-replay e ciclo de vida unidirecional:**
   - A consulta pública é idempotente e somente leitura — não altera estado, logo não serve como prova de check-in ou consumo.
   - Transições operacionais (`emitido → confirmado/na_fila → em_atendimento/na_agua → concluido | cancelado | expirado`) ocorrem exclusivamente no backend autoritativo por ação autenticada do operador/agência.
   - Um token expirado ou cancelado **não pode ser reativado**; eventual reentrada ou nova emissão gera novo token opaco (ou novo vínculo auditado no servidor).
   - Para consultas autenticadas de uso único (se houver fluxo futuro de confirmação na #5), exigir nonce/token consumido uma única vez no servidor com `idempotency_key` e registro de timestamp autoritativo.

---

## 4. Anti-enumeration e proteção contra abuso

A superfície pública de consulta é diretamente exposta às ameaças **S (Spoofing)**, **I (Information disclosure)** e **D (Denial of service)** modeladas em [`docs/security/THREAT_MODEL.md`](../security/THREAT_MODEL.md) §3.1 e à regra negativa **N9** da [Matriz de Acesso](../security/ACCESS_MATRIX.md):

1. **Resposta uniforme de ausência (`404` genérico):**
   - Token malformado (fora do padrão), inexistente, expirado, cancelado ou de outro atrativo **devem retornar exatamente o mesmo código HTTP (`404`) e o mesmo corpo genérico** (ex.: `{"status": "not_found"}`).
   - Proibido distinguir `"token expirado"` de `"token inexistente"` ou `"pertence a outro local"` — isso criaria oráculo de enumeração de códigos válidos.
2. **Proibição de enumeração por código curto sem contexto restrito:**
   - Consultas por token opaco (`≥ 120 bits`) são o caminho primário.
   - Qualquer lookup alternativo por código curto diário (`G-###`, como na consulta auxiliar de fila) exige obrigatoriamente a seleção explícita do atrativo, aplica as mesmas cotas rígidas de taxa e retorna **apenas** posição/estimativa agregada do dia BRT atual, sem jamais listar grupos vizinhos ou confirmar códigos de outros dias.
3. **Rate limiting rigoroso:**
   - Limite de taxa por endereço de origem/chave de cliente (ex.: janela fixa por minuto com retorno `429` e cabeçalho `Retry-After`, sem consultar o backend quando bloqueado), mais proteção contra rajadas por prefixo/rede no proxy reverso.
   - Falhas repetidas de lookup (404 em série) não devem amplificar consultas pesadas ao banco (validação sintática do formato do token antes de qualquer leitura no PocketBase).
4. **Sem oráculo temporal ou de estado:**
   - A resposta de erro é construída sem incluir IDs internos, mensagens de exceção do banco ou horários de expiração do registro consultado.
   - Nenhum campo de resposta revela quantos tokens existem no sistema ou o último código emitido.

---

## 5. Contrato mínimo de resposta pública (sem PII)

### 5.1 Campos permitidos (`200 OK`, `Cache-Control: no-store`)

A resposta contém apenas o estado operacional do próprio atendimento e agregados públicos estritamente necessários:

| Campo | Tipo | Descrição |
|---|---|---|
| `status` | enum | Estado público normalizado: `waiting` (ou `queued`), `active` (ou `visiting`), `completed` (ou `exited`), `expired_or_unknown` (quando o registro do dia não permite afirmar conclusão) |
| `public_code` | string \| null | Rótulo operacional sanitizado (`G-###` no dia BRT ou `P-xxxxxxxxxx`), nunca nome livre |
| `place_name` | string | Nome público do atrativo |
| `position` | number \| null | Posição atual na fila (1-based), quando aplicável; `null` fora da fila |
| `groups_ahead` | number \| null | Quantidade agregada de grupos à frente, quando em fila |
| `estimate_min_minutes` / `estimate_max_minutes` | number \| null | Faixa estimada de espera em minutos (nunca minuto exato único) |
| `updated_at_brt` | string | Carimbo de atualização explícito em horário de Brasília (BRT) |

### 5.2 Campos estritamente proibidos na resposta pública

- **PII:** `guest_name`, `group_name` não sanitizado, `contact_phone`, `email`, documento/CPF, placa de veículo, `origin_city`, `notes` / observações livres.
- **Identificadores e metadados internos:** `id` interno do registro no PocketBase, `group_id` bruto, `place_id` administrativo (se não for slug público), `tablet_id`, `actor_id`, `created_by`, valores financeiros privados, regras internas de auditoria.
- **Dados de terceiros:** nomes, códigos ou horários individuais de outros grupos na fila ou na água (para atrativos de baixa capacidade, preservar agregação temporal conforme `k-anonymity` em `ephemeral-code.ts`).

### 5.3 Respostas de erro e indisponibilidade

| Situação | HTTP | Corpo mínimo | Regra |
|---|---|---|---|
| Token inválido, inexistente, expirado ou de outro escopo | `404` | `{"status": "not_found"}` | Resposta idêntica em todos os casos (anti-enumeration) |
| Excesso de requisições | `429` | `{"status": "rate_limited", "error": "rate_limited"}` | Inclui `Retry-After` e `Cache-Control: no-store` |
| Backend indisponível | `503` | `{"status": "unavailable", "error": "lookup_failed"}` | Não confundir servidor fora do ar com `"not_found"` |

---

## 6. Critérios de aceite para futura implementação

Qualquer endpoint ou rota futura que implemente consulta pública de voucher/token para `turista` deve comprovar em testes automatizados:

1. Rejeição sintática antes da consulta ao banco para tokens fora do formato mínimo.
2. Retorno idêntico (`404`, mesmo payload) para token inexistente, expirado, de dia anterior BRT e cancelado.
3. Ausência total de campos da lista proibida (§5.2) no JSON serializado.
4. Bloqueio `429` ativo sob rajada de tentativas sequenciais/enumeração.
5. Cabeçalho `Cache-Control: no-store` presente em todas as respostas da consulta.
