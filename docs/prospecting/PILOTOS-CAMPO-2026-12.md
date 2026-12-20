# Captação — pilotos de campo Jalapão Monitor v2

- **Data:** 2026-12-07 · **Atualização 2026-12-19:** decisões PILOTO-1 a PILOTO-5 aprovadas — 1 atrativo fervedouro primeiro, piloto pago desde o dia 1, sem piloto gratuito/eterno, implantação opcional +R$ 3.000, hardware do atrativo, mensalidade de R$ 600/mês por atrativo (definida por Rafael em 2026-12-20), com aluguel opcional de tablet da TrioVia a R$ 250/mês por unidade. Preço não publicar em site/material externo sem gate de Rafael. Script antigo de “uso grátis” aposentado abaixo. Nenhuma mensagem externa é enviada por agente sem gate de Rafael.
- **Perfil ideal:** fervedouro + pousada + restaurante na mesma chácara (usa fila G-###, reserva, comanda, impressão e modo noite-hóspede de uma vez)
- **Fonte:** contatos públicos de reserva publicados pelos próprios empreendimentos. LGPD: dados comerciais B2B, não pessoais.

## Tier A — fit perfeito (fervedouro + hospedagem + restaurante)

| Empreendimento | Local | Por que é piloto | Contato |
|---|---|---|---|
| **Pousada e Fervedouro Bela Vista** | São Félix (3km centro) | **Maior fervedouro do Jalapão**, 19 chalés, restaurante, piscina. **Noite exclusiva hóspedes 18h–8h** (o modo noturno da spec!) | WA `+5563992805800` · fervedourobelavista.com.br |
| **Fervedouro e Pousada Por Enquanto** | São Félix (Faz. Chiquinho) | Chalés + restaurante + bar, recepção 24h, fervedouro noturno 18–22h + 6–8h só hóspede. **Jantar exige reserva** = comanda real | WA `(63) 99130-7979` |
| **Fervedouro Jatobá Eco Pousada** | São Félix (Faz. Rio Sono) | Eco pousada premium, gastronomia própria, quadriciclo/trilha, **Wi-Fi confirmado** | `(63) 99237-6852` / `98421-3916` · reservas@fervedourojatoba.com.br |
| **Licuri Jalapão Pousada e Fervedouro** | Mateiros (Comunidade Rio Formiga) | Pousada + fervedouro + córrego, restaurante caseiro, banhos diurno+noturno | `(63) 99117-0991` · IG `@pousadalicurijalapao` |

## Tier B — pousada+restaurante perto de fervedouros (RES-01 puro)

| Empreendimento | Local | Nota | Contato |
|---|---|---|---|
| **Pousada Águas do Jalapão** | Ponte Alta | **Benchmark+alvo:** usa PMS Hospedin desde 2018 (case público). 60+ quartos, dono digitalizado — prova que o mercado aceita tech | site pousadaaguasdojalapao |
| **Pousada Beira da Mata** | Mateiros | Restaurante próprio, ponto estratégico Dunas/fervedouros | WA `(63) 99966-4421` / `99132-6521` |
| **Pousada Santa Helena** | Mateiros | Recepção + WhatsApp separados | `(63) 99206-7515` rec / WA `99971-1058` |
| **Pousada Panela de Ferro** | Mateiros | Acima do padrão, hospedou elenco Globo, piscina | via IG/site |
| **Pousada São Félix** | São Félix | Hub de reservas p/ vários fervedouros parceiros | WA `(63) 99995-1019` |

## Tier C — fervedouro sem hospedagem (PRN-01 + QUEUE-01)

- **Fervedouro do Ceiça** (Mateiros) — pioneiro, já tem cultura de agendamento; portaria controla 6–10 pax, reentrada livre. Sem lanchonete — impressão/recibo é dor viva. Acesso: TO-110 km ~24, esquerda no **Restaurante Mandala** (que também é prospect de restaurante).
- **Alecrim, Buritis, Buritizinho, Macaúbas, Encontro das Águas, Formiga** — controle verbal por "fiscal" na portaria (pesquisa); ideal tablet+somente fila.

## Tier D — canal e inteligência competitiva

- **DesbravaTins** (startup Digital ATT, André Paiva, lançado fev/2026) — plataforma estadual de turismo com mapa offline, pousadas, guias. **Concorrência direta em discovery; diferencial nosso = operação on-site (fila/impressão/fechamento)** que o guia-app deles não cobre. Monitorar; parceria possível no futuro.
- **Agências de pacote** (pacotesjalapao etc.) — canal de demanda: guia acerta lote, grupo chega junto = feature comboio; contato WA dos formulários.
- **Guias locais** (ex.: `@jefersonguiajalapao`) — influenciadores de operação; o guia é ator do sistema (pesquisa #8).

## Abordagem — script WhatsApp (1º contato)

> "Oi! Sou Rafael, desenvolvedor do Tocantins. Estou montando um sistema feito **pro campo real do Jalapão**: o hóspede vê **no próprio celular** a posição na fila do fervedouro e quanto falta — sem instalar app, pelo Wi-Fi que o senhor já tem. Na portaria, um tablet comanda a fila e **imprime o ticket em qualquer impressora** que já existir aí. E pra pousada: reserva, check-in, comanda do restaurante e fechamento do dia no mesmo sistema — funciona offline e imprime recibo não-fiscal.
>
> Estou procurando **um fervedouro-pousada pra ser o primeiro** — piloto pago com prazo e saída explícitos, sem compromisso de continuar depois — os termos eu te mostro por escrito antes de qualquer dado real. Posso te mostrar em 10 min de vídeo. Topa?"

**Gatilhos de dor (da pesquisa) para o fechamento:**
- "Turista esperando 1–3h sem saber posição" → QUEUE-01 resolve com o código G-###
- "Controle verbal na portaria se perde" → tablet + outbox offline
- "Dinheiro + pacote de guia + impressora diferente em cada atrativo" → cash-first + qualquer impressora
- "Hóspede na água à noite sem misturar com day-use" → modo noturno exclusivo (Bela Vista/Por Enquanto já fazem — o software formaliza)

## Sequência de execução

1. **Semana 1 (manual/você):** WhatsApp pra Bela Vista + Por Enquanto (São Félix, concentração) e Licuri (Mateiros). Gatilho: noite exclusiva de hóspede que eles já operam na mão.
2. **Semana 2:** demo em vídeo (hub `/fila/<token>` + tablet fila) — gravar c/ dados sintéticos; ICP reunião 10 min.
3. **Gate de piloto:** 1 aceite = mínimo; 2 ideais (valida multi-tablet/lock ~5s da pesquisa #15).
4. **Ceiça como Tier C:** contatar depois — prova o caso fervedouro-puro sem hospedagem.

## O que NÃO fazer

- Não prometer voucher fiscal/NF-e (TTS é anti-lock-in — síntese #10)
- Não exigir internet do turista (Wi-Fi do atrativo é o canal; estrada não interessa — confirmação do mantenedor)
- Não falar "app" — é página no navegador pelo Wi-Fi (instalação atrito zero)
