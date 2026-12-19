# Runbook LGPD-8/9 — MFA, sessão web e teto de token self

Decisão: ata `docs/security/ATA_DECISOES_LGPD_2026-12-19.md` (LGPD-8/9),
issue #13. Este runbook separa o que já está no código do gate humano que
falta. **MFA não está ativo só porque o código/migration entraram.**

## Estado implementado (código)

| Peça | Estado |
|---|---|
| Token `/conta` | Emissão/reemissão no tablet com TTL de 24h desde `account_token_issued_at` (`FolioCommands.accountTokenTtl`/`reissueAccountToken` — reemitir revoga o anterior, claro só no retorno); Hub ancora o teto no `issued_at`, legado sem ele só até `opened_at + 24h` (mesmo token de 7 dias), `issued_at` inválido/futuro ou legado sem `opened_at` válido = `not_found` fail-closed. Migration `1798900000_lgpd9_conta_token_reissue` (coluna `guest_folio.account_token_issued_at`) **não aplicada** por este código — staging/produção é gate; até lá o Hub trata todo folio como legado (provado em PB 0.40.6 efêmero: payload com a coluna ainda inexistente é aceito e o campo é descartado — sync não quebra, só a âncora nova se perde) |
| Token `/fila` | Hub recusa token com `arrival_time` do âncora há mais de 24h (nem "concluído"); lookup por código `G-###` segue no dia BRT |
| Sessão Hub | Cookie httpOnly 12h; papel privilegiado (admin/coordenador/gestor/agente_arrecadador) 8h; `iat` registrado |
| Reautenticação sensível | Moderação de contribuições (POST) exige login há ≤30 min; fora da janela, 401 `reautenticacao` e novo login |
| Fluxo MFA no Hub | Login trata o desafio do PB (401 `{mfaId}` → OTP por e-mail → `POST /api/auth/login/mfa`); página `/login` tem o passo do código. Inerte enquanto o MFA estiver desligado no PB |
| Config PB | Migration `1798800000_lgpd8_mfa_preset` grava `mfa.rule` por papel em `users` (`admin/coordenador/gestor/agente_arrecadador`), regra vazia (todos) em `_superusers`, durações e OTP 8 dígitos/5 min — **preservando `enabled`** |
| Guard de ativação | `ops/pocketbase/ativar-mfa.py` (status/ativar/desativar; recusa sem SMTP ou com conta privilegiada sem e-mail entregável) |

Prova do mecanismo (2026-12-19, PocketBase 0.40.6 efêmero local, dados
sintéticos, SMTP sink local): com `otp.enabled` + `mfa.enabled` e a regra
acima, operador entrou direto; coordenador recebeu 401 `{mfaId}`,
`request-otp` entregou o código e `auth-with-otp {otpId, password, mfaId}`
emitiu o token; superuser também foi desafiado. Migration aplicada e
revertida (`migrate down`) no efêmero sem ligar o MFA.

## Gate exato para ativar (humano, nesta ordem)

1. **SMTP no PocketBase** do ambiente (settings → mail): host/porta/
   credencial do provedor, remetente válido. Sem isso o OTP não chega e
   o guard recusa. Testar com e-mail de recuperação de senha primeiro.
2. **Enrollment**: toda conta `admin/coordenador/gestor/agente_arrecadador`
   e todo superuser com e-mail real entregável (não `.invalid`) e acesso
   confirmado à caixa. O guard lista quem falta.
3. **Tablet**: papéis privilegiados que hoje logam no app do tablet
   (`AuthService`/`DeviceSession` aceitam gestor/coordenador/admin) ainda
   não têm passo OTP no app — com MFA ligado, esse login falha. Ou o app
   ganha o fluxo, ou esses papéis param de logar no tablet (operador
   `posto-NN` não é afetado). Decisão de Rafael antes de ligar.
4. **Staging primeiro**: `ativar-mfa.py --pb <staging> --ativar`, provar
   login privilegiado no Hub (senha → código), login de operador sem
   código, Admin UI de superuser com código, e moderação após 30 min
   pedindo reautenticação. Só depois produção, com janela e rollback à
   mão (`--desativar` exige login de superuser — se o superuser estiver
   trancado, o rollback é pela CLI na VM: `pocketbase superuser` /
   edição da collection com o serviço parado; ensaiar em staging).
5. Registrar a ativação (ambiente, data, quem provou) na issue #13 e
   atualizar a ata. Até lá, afirmar "MFA preparado, não ativo".

## Limites conhecidos

- Segundo fator é OTP por e-mail (o PB não tem TOTP nativo): a segurança
  é a da caixa de e-mail. OAuth2 como segundo fator é desenho futuro.
- `otp.enabled` ligado junto com o MFA também habilita login só por OTP
  para qualquer conta com e-mail entregável (comportamento do PB). Se
  isso for inaceitável, o desenho muda (ex.: regra/`authRule`) — decidir
  no gate 4, em staging, antes de produção.
- Token `/conta` de estadia >24h vence pelo teto LGPD-9 e só volta por
  reemissão do operador no tablet (comando implementado; tela do
  operador e migration aplicada no ambiente são os gates restantes —
  sem a migration, o token reemitido ainda ancora em `opened_at` no
  Hub e não estende a estadia longa). Offline, a revogação do token
  anterior vale no servidor quando a outbox drenar.
- Sessão do Hub continua sendo cookie com token PB dentro; o token PB de
  `users` dura 7 dias no servidor (authToken da collection) — encurtar
  afeta a renovação do tablet e é decisão separada, fora deste runbook.
