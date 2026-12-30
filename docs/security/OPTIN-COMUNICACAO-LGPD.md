# Política de opt-in para comunicação ao turista — DRAFT genérica

- **Status:** `DRAFT` — política **genérica** escrita antes do registro do
  CNPJ da entidade operadora. As lacunas `<CNPJ>`/`[RAZÃO SOCIAL]`/`[EMAIL]`
  são preenchidas **uma única vez** quando a pessoa jurídica for constituída;
  a estrutura legal não muda. Decisões travadas pelo mantenedor em 2026-12-07
  (ver `../research/OFERTAS-ESPONTANEAS-JALAPAO.md` §"Decisões").
- **Escopo:** todo canal de comunicação **opt-in** do Jalapão Monitor com o
  turista — digest de ofertas do dia por **WhatsApp** (fase 2 de
  `queue-notification.md` §5 + módulo `place_offer`), e futuros canais
  equivalentes (e-mail, push de PWA fora do atrativo). **Não cobre:** Web
  Push dentro do Wi-Fi do atrativo (sem coleta de contato — ver §4.3) e
  avisos operacionais de fila já cobertos pelo ticket `G-###`.
- **Marco legal:** Lei nº **13.709/2018** (LGPD). Não é parecer jurídico —
  é a minuta operacional a ser validada pelo controlador.

## 1. Papéis LGPD (em abertura)

| Papel | Titular | Lacuna |
|---|---|---|
| **Controlador** | `[RAZÃO SOCIAL — pessoa jurídica em constituição, CNPJ <CNPJ>]` — o CNPJ sendo aberto assume o controle dos dados operacionais e de contato do produto | Preencher na emissão do CNPJ |
| **Operador** | Fornecedores de infraestrutura (hospedagem VPS, Meta/WhatsApp Cloud API quando ativada) | Mapear por contrato |
| **Encarregado (DPO)** | `[EMAIL]` — canal funcional do mantenedor até nomeação formal | D1 de `RETENTION_POLICY.md` |

Enquanto o CNPJ não existir, o **mantenedor pessoa física responde como
controlador de fato** — situação aceitável no piloto de campo, a regularizar
na constituição. Nenhum dado `pii` de opt-in é tratado em produção antes
dessa regularização ou de decisão expressa contrária.

## 2. Finalidade, base legal e minimização

| Item | Regra |
|---|---|
| Finalidade única | envio de **ofertas espontâneas vigentes** ("hoje tem almoço na pousada X", "boia-cross sai 14h") dos atrativos do circuito/território que o titular escolher + confirmação pós-visita quando solicitada |
| Base legal | **consentimento** (art. 7º, I) — específico, destacado, para esta finalidade apenas; não reaproveitável para marketing de terceiros |
| Dados mínimos | telefone (ou e-mail) + `interests` + `region_scope` — **nunca** nome, CPF, dados do grupo, localização |
| Exclusão de outros usos | proibido cruzar `offer_subscriber` com `visits`/`payments`/`queue_position` para perfilamento; telemetria (`offer_event`) é anônima/agregada por construção |
| Crianças/adolescentes | consentimento exige declaração "sou responsável ou ≥18 anos" no texto de opt-in |

## 3. Ciclo de vida do consentimento

1. **Captura** — ponto único: página pública (`/fila/<token>` bloco "Receba as ofertas do dia" ou `/conta/<token>`) ou verbal no check-in com confirmação por mensagem. Texto de consentimento exibido integralmente no ato (§6 minuta) — checkbox desmarcado por padrão.
2. **Registro** — `offer_subscriber { contact, consent_basis (hash do texto exibido), opt_in_at, interests, region_scope }`; classe `pii`, nunca em projeção pública.
3. **Uso** — digest **1×/manhã BRT** (frequência máxima; não há reenvio intradiário) + template de parada imediata.
4. **Revogação** — `opt_out_at` gravado a qualquer momento por: resposta "SAIR" no WhatsApp, link de descadastro em cada mensagem, ou pedido ao operador. Efetivo em ≤24h; o registro vira tombstone.
5. **Expiração natural** — consentimento decai em **180 dias sem interação** (abertura/clique/nenhuma) — reopt-in exige novo consentimento, nunca renovação silenciosa.
6. **Eliminação** — após `opt_out_at` + expiração de retenção da `RETENTION_POLICY.md` (classe `pii`), o registro é eliminado/pseudonimizado no ciclo de purge.

## 4. Regras de produto (vinculantes para OFR-01+)

1. Opt-in é **sempre separado** — nunca pré-condição de entrar na fila, ver posição ou qualquer serviço operacional (art. 7º §2º — consentimento não pode ser condição de fornecimento).
2. Frequência: **1 digest/dia** por `region_scope`; sem disparo por evento individual na v1 (evita spam e perfil de movimento).
3. Conteúdo: somente `place_offer` `published`/`verified` vigentes — o digest nunca repassa oferta `pending_verification`, `expired` ou de atrativo `status≠active`.
4. **Web Push não exige opt-in de contato** — subscription é anônima no device (VAPID), sem telefone/e-mail; `offer_subscriber` cobre só canais com identificador de contato.
5. `via_guide` como `contact_channel` de oferta **não** aciona subscriber — guia recebe pelo `guide_feed`, sem coleta de contato de turista.
6. Número nunca aparece em log público, impresso, telão ou projeção — `contact` sai apenas no payload criptografado para a Meta Cloud API.

## 5. Minuta do texto de consentimento (exibida no ato)

> **Receber ofertas do dia no Jalapão**
>
> ANTRANPOTECH SOLUCOES E PROJETOS TRIO VIA LTDA (TRIOVIA), CNPJ 70.750.195/0001-72, controladora dos seus dados de plataforma/contato, enviará para o
> número informado **1 mensagem por dia** com ofertas espontâneas vigentes
> (almoço, atividades, eventos) dos atrativos da região que você escolher.
> Uso exclusivo para esta finalidade — sem compartilhamento com terceiros,
> sem outra propaganda. Você pode parar a qualquer momento respondendo
> **SAIR** ou pelo link de descadastro em cada mensagem. Declaro ter 18 anos
> ou mais, ou ser responsável legal.
>
> ☐ Li e concordo em receber ofertas do dia por WhatsApp (LGPD art. 7º, I)
>
> Canal do encarregado: `adm@triovia.org` (Rafael, encarregado provisório) · Política completa: `docs/security/OPTIN-COMUNICACAO-LGPD.md`

`consent_basis` armazena `sha256` deste texto + versão (`v1-2026-12-07`) —
mudança no texto exige novo opt-in se ampliar finalidade.

## 6. Pendências de regularização (bloqueiam produção, não piloto)

- [ ] Emitir CNPJ → preencher `[RAZÃO SOCIAL]`/`<CNPJ>`/`[EMAIL]` (1 commit)
- [ ] Contrato/termo com operadores (hospedagem, Meta) quando WhatsApp ativar
- [ ] Revisão pelo controlador constituído → `DRAFT` → `APPROVED` via PR
