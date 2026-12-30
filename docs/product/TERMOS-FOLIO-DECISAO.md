# Nota de decisão — Termos × cobrança do folio

- **Data:** 2026-12-17 · **Decisão do mantenedor:** "tomar decisão natural
  considerando aderência às leis brasileiras" sobre o conflito entre os
  Termos ("não reserva nem vende", `hub/src/app/atrativos/termos/page.tsx`) e a
  cobrança da conta unificada de estadia (`docs/contracts/folio.md`).
- **Natureza:** registro de decisão de produto com fundamentação resumida.
  **Não é parecer jurídico**; revisão por advogado(a) continua recomendada
  antes da primeira cobrança em produção (gate humano, junto do CNPJ).

## Decisão

Os Termos passam a descrever **dois papéis separados**, sem prometer o que
o produto não faz:

1. **Parte informativa** (`/atrativos`, app do turista): gratuita, sem
   cadastro, sem venda — texto anterior preservado no que continua verdade.
2. **Conta da estadia** (`/conta/<token>`, folio): a plataforma
   **registra os lançamentos e facilita o acerto**; **quem vende/presta é
   o atrativo/operador** (pousada/restaurante), que define preços, aceita
   os meios de pagamento e responde pela entrega. A plataforma não é parte
   da compra nem recebedora do valor — ressalva expressa para meio
   eletrônico contratado pelo operador, que processa em nome dele.

A alternativa descartada foi manter "não vende" absoluto: com o folio em
operação, o texto ficaria falso para o hóspede que acerta a conta — o que
é pior, juridicamente e em confiança, do que descrever o papel real.

## Fundamentação resumida (aderência)

- **CDC (Lei 8.078/1990):** direito à informação clara e prévia (arts. 6º,
  III e 31) → preço informado antes do consumo/encomenda, extrato
  itemizado e contestação com correção/estorno registrado; vedação de
  cláusula que afaste responsabilidade de quem a lei responsabiliza
  (art. 51) → os Termos declaram expressamente que nada limita direitos
  do CDC e que qualidade/preço são do operador, registro/página são da
  plataforma. Oferta vincula quem oferta (art. 30) → preço exibido na
  página vale como informado pelo operador.
- **Arrependimento (CDC art. 49):** a encomenda de refeição pela página é
  contratação à distância de serviço para data certa, durante a estadia.
  A decisão **não** promete nem nega o art. 49 em abstrato: garante
  cancelamento **sem custo até o cutoff** informado (janela real de
  desistência, mais favorável que discutir o prazo de 7 dias para serviço
  datado e perecível) e remete o pós-cutoff à política informada pelo
  operador "sem prejuízo dos direitos de consumidor". Se o operador
  vender algo fora desse desenho (ex.: pacote futuro pela página), a
  cláusula precisa ser revista antes.
- **Pagamento:** nesta versão a página **não recebe pagamento nem pede
  dados de cartão** — o acerto é com o operador nos meios dele (inclusive
  misto). Isso evita prometer intermediação financeira que o produto não
  faz e não antecipa o Mercado Pago de produção (#168, gate CNPJ). Quando
  houver pagamento eletrônico, os Termos serão atualizados **antes**, com
  recebedor identificado.
- **Marco Civil da Internet (Lei 12.965/2014):** a página é aplicação de
  internet com acesso por link pessoal; registros de acesso seguem o
  regime de guarda sigilosa (art. 15) já descrito na Privacidade (dados
  técnicos). Conteúdo de terceiros (fotos) mantém o fluxo de denúncia/
  retirada existente (art. 19 não é invocado como escudo no texto).
- **LGPD (Lei 13.709/2018):** minimização por desenho — folio sem nome/
  telefone/documento, rótulo de unidade, token com verificador no
  servidor e expiração no encerramento/TTL (folio.md §9). Bases citadas
  na Privacidade: execução de contrato e obrigação legal/regulatória
  (art. 7º, V e II) para registros de consumo/acerto; direitos do titular
  (art. 18) pelo contato existente, com a ressalva de retenção legal/
  fiscal do operador. A Privacidade ganhou seção própria da conta —
  antes ela só cobria `/atrativos`, o que deixaria o folio sem cobertura.

## O que ficou fora (gates humanos)

- Revisão jurídica formal e identificação do controlador/operador final
  (CNPJ da TrioVia em tramitação) — os textos falam em "projeto Jalapão
  Monitor" e "operador", sem inventar razão social/CNPJ.
- Termo de adesão do operador (B2B): deveres de preço prévio, política
  pós-cutoff e retenção fiscal precisam estar no contrato com o atrativo,
  não só nos Termos do turista.
- Pagamento eletrônico pela página (Mercado Pago #168) e eventual
  reescrita da cláusula de arrependimento se o escopo de venda mudar.
- Versões EN/ES dos Termos (hoje só PT, como antes).
