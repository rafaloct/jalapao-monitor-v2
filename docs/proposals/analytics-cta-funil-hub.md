# Proposta — analytics de CTA do funil do Hub (NÃO ativado)

Estado em 2026-12-19 (main `08b92b8`): **não há analytics web** no Hub.
Busca por `gtag`, `plausible`, `umami`, `posthog` e `dataLayer` em
`hub/src` não retorna nada; `FlowAnalytics.tsx` é o painel operacional de
fluxo turístico, não medição de funil. Nenhum cookie de medição existe.

Esta proposta **não ativa nada**: sem script, sem cookie, sem coleta.
Ativar é gate expresso de Rafael (LGPD/dados), fora deste PR.

## Pergunta que o funil precisa responder

Quantos donos de atrativo chegam a `/participar`, veem o vídeo e clicam
no CTA (WhatsApp/e-mail)? Sem isso, captação é opinião.

## Eventos propostos (agregados, sem PII)

| Evento | Onde | Propriedades |
|---|---|---|
| `page_view` | `/participar`, `/fila`, `/atrativos` | rota, idioma |
| `cta_click` | WhatsApp/e-mail de `/participar` | canal, posição na página |
| `video_play` | vídeos de `/participar` | qual vídeo |
| `fila_lookup` | submit de `/fila` | sucesso/erro (sem código, sem atrativo) |

Proibido coletar: código `G-###`, nome de atrativo no lookup, IP bruto
retido, fingerprint, qualquer identificador de turista.

## Opções

1. **Umami ou Plausible self-hosted** (recomendado): cookieless,
   agregado, dados na infra própria; exige 1 serviço + retenção definida.
2. **Contador próprio mínimo**: endpoint que só incrementa contadores
   diários por evento/rota; zero terceiro, zero cookie; sem funil por
   sessão (suficiente para a pergunta acima).
3. **GA4**: descartado por padrão — cookie, transferência internacional
   e consentimento desproporcionais para 4 eventos agregados.

## Gate para ativar

- [ ] Rafael escolhe a opção e a retenção (sugestão: agregados diários, 13 meses).
- [ ] Política de privacidade atualizada no mesmo PR da ativação.
- [ ] Nenhum evento com PII; revisão do payload antes do deploy.
- [ ] Staging primeiro, produção só com gate expresso.

## Implementação quando aprovado (estimativa)

Atributos `data-cta` inertes nos CTAs + um emissor único
(`hub/src/lib/analytics.ts`, desligado sem env) + testes de payload.
Nada disso entra neste PR para não fingir medição que não existe.
