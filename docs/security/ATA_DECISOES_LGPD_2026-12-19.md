# Ata de decisões LGPD — 2026-12-19

- **Decisão:** Rafael aprovou em 2026-12-19 15:33 as recomendações LGPD-1 a
  LGPD-9 do pacote de decisões LGPD/Play/piloto. Esta ata registra a decisão;
  não é parecer jurídico e não afirma implementação de rotinas ainda ausentes.
- **Issue:** #13. Nenhuma issue nova criada.

## Decisões aprovadas

| Item | Decisão |
|---|---|
| LGPD-1 / D1 papéis | Controladoria por finalidade: o atrativo é controlador da relação com o turista dele (fila, reserva, venda, preço, limite e atendimento); a TrioVia é operadora dessa parte e controladora da plataforma (contas de equipe, segurança, push, conta do turista, conciliação) e da pesquisa anonimizada. UFT/NERUDS não é controlador do produto comercial; só recebe dado anonimizado/agregado se houver termo próprio. |
| LGPD-2 / D1-D4 encarregado | Rafael é o encarregado formal provisório da TrioVia; canal público `adm@triovia.org`. Substituto para ausência: `[PREENCHER]`. |
| LGPD-3 / D1 base legal | Aprovada a tabela de bases por classe de `RETENTION_POLICY.md` §3, sem invocar art. 7º, III (políticas públicas) nem IV (órgão de pesquisa) para a operação comercial da TrioVia. Pesquisa com UFT usa IV no termo com a UFT, sobre dado anonimizado. |
| LGPD-4 / D2 retenção | Prazos do draft aprovados: reserva `pii` check-out/cancelamento + 90 dias; cadastro do atrativo vínculo ativo com revisão anual e minimização do arquivado em 12 meses; `group_name` fim do dia/sessão ou deixar de coletar; conta de equipe vínculo + 30 dias; operacional granular ciclo do Plano de Manejo + 12 meses e depois agrega/anonimiza; backups rotativos 30 dias; registro de pedido de titular 5 anos; consentimento de ofertas expira em 180 dias sem interação, revogação efetiva em até 24h; foto publicada enquanto publicada, retirada a pedido; mídia/snapshot segue indefinida/bloqueada. |
| LGPD-5 / D3 mídia | Foto de cadastro do atrativo com autorização do dono, sem pessoa identificável como regra, moderação e retirada a pedido; foto do turista como já desenhado; snapshot/stream de observação de pessoas continua bloqueado até protocolo próprio. |
| LGPD-6 / D4 direitos | Canal único `adm@triovia.org`, responsável encarregado, resposta em até 15 dias, negação só fundamentada, registro de pedidos/respostas. Pedido sobre dado do atrativo: atrativo responde com apoio da TrioVia; repasse interno sugerido em 2 dias úteis, a fixar em contrato. |
| LGPD-7 incidente | Procedimento mínimo antes do piloto: quem detecta avisa o encarregado no mesmo dia; registro de conhecimento/dados/contenção; avaliação de risco/dano relevante com Rafael; comunicação ANPD/titulares no prazo legal quando cabível; atrativo avisado quando o dado for dele (prazo em horas `[PREENCHER]`); registro por 5 anos; simulação de mesa antes do go-live. |
| LGPD-8 / D6 MFA/sessão | MFA obrigatório para `admin`, `coordenador` e contas com acesso a pagamento/superuser; sessão web curta com reautenticação para ação sensível; operador de tablet segue pareamento + token revogável, sem MFA. |
| LGPD-9 / D7 token QR | Token de leitura `self`, vida curta: até fim do atendimento/dia ou encerramento da conta, o que vier primeiro, teto de 24h; sem PII no token/QR; auto-reserva continua fora até desenho próprio. |

## Identificação da TrioVia

ANTRANPOTECH SOLUCOES E PROJETOS TRIO VIA LTDA, fantasia TRIOVIA,
CNPJ 70.750.195/0001-72, Palmas/TO.

## Limites e implementação pendente

- Decidir retenção não implementa purga: rotina de eliminação/anonimização,
  reaplicação após restore e prova em staging seguem trabalho da #13.
- MFA, sessão curta e teto de token: teto de 24h implementado na emissão
  (tablet) e na validação (Hub, `/conta` e `/fila`); sessão Hub curta
  para papel privilegiado + reautenticação de 30 min na moderação; fluxo
  MFA do Hub e preset de config no PB prontos, mas **MFA não ativo** —
  ativação é gate humano (SMTP, enrollment, tablet) em
  `docs/security/MFA_RUNBOOK.md`.
- Matriz de responsabilidades por finalidade deve anexar o contrato do
  atrativo antes de dado real.
- Lacunas restantes: substituto do encarregado, horas de aviso ao atrativo em
  incidente e teto final do token.

## Adendo 2026-12-20 — espaço para substituto do encarregado (#13)

Decisão de Rafael em 2026-12-20: deixar **espaço/oportunidade para trocar
o substituto do encarregado futuramente**, sem nomear ninguém agora.

- Encarregado (DPO) atual: Rafael; canal público `adm@triovia.org`
  (inalterado).
- Substituto do encarregado: `[PREENCHER — nome, vínculo e canal]`.
  Enquanto estiver `[PREENCHER]`, vale o encarregado atual como único
  ponto de contato; nenhum documento deve citar substituto presumido.
- Procedimento de troca quando houver nomeação:
  1. Registrar nesta ata a nomeação (nome, data de início, canal) e quem
     aprovou.
  2. Atualizar os lugares que citam o encarregado: esta ata,
     `RETENTION_POLICY.md` (matriz de papéis), `/privacidade` e `/termos`
     do Hub e a ficha/declarações da Play, se citarem o canal.
  3. Manter `adm@triovia.org` como canal estável durante a transição, para
     não quebrar pedidos de titulares em andamento (prazo de 15 dias da
     decisão LGPD-6 segue contando).
  4. Repassar ao substituto: registro de operações (RoPA), incidentes em
     aberto, pedidos de titulares pendentes e acessos necessários — sem
     compartilhar senhas pessoais; acessos próprios por papel (MFA quando
     ativado).
  5. Comunicar a troca aos atrativos com contrato vigente, se o contrato
     citar o encarregado nominalmente.
- A lacuna "substituto do encarregado" das lacunas restantes passa a ser
  este placeholder com procedimento; nomear a pessoa continua decisão de
  Rafael.
