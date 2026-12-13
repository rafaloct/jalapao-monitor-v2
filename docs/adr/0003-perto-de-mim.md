# ADR 0003 — "Perto de mim": localização do turista só no navegador

- **Status:** `PROPOSED` — aguarda aprovação explícita de Rafael. Nenhuma
  implementação está autorizada até lá.
- **Data:** 2026-12-13
- **Revisa:** salvaguarda P8 de [`nearby-attractions.md`](../contracts/nearby-attractions.md)
  e a regra "nenhuma posição do turista" de [`park-map.md`](../contracts/park-map.md).
- **Origem:** redesenho cartográfico no Figma (componente "Localização do turista",
  estados Pedido / Ativa / Imprecisa / Negada / Indisponível).

## 1. Contexto

Hoje o hub nunca usa a posição do turista. "Na região" tem sempre um atrativo como
âncora (o do ticket na `/fila`, o da página no detalhe). P8 justifica isso por
zero-PII (LGPD art. 6º III).

O redesenho propõe um modo "Perto de mim": ordenar a lista e centralizar o mapa
pela posição do celular, para quem já está no território e não sabe qual
atrativo está mais perto.

## 2. Decisão proposta

Permitir a geolocalização **somente no navegador**, sob estas regras invioláveis:

1. **Pedido explícito:** só depois de tocar em "Usar minha localização"; nunca
   ao abrir a página.
2. **Nada sai do aparelho:** a posição não vai para o servidor, a URL, os logs, a
   analytics, o `localStorage` ou os cookies. A ordenação por distância é feita
   no cliente, sobre a lista pública que já foi carregada.
3. **Sem histórico:** um `getCurrentPosition` por toque, sem `watchPosition`. A
   posição fica só em memória e some ao sair da página.
4. **Honestidade:** precisão acima de 1 km mostra "Localização imprecisa".
   Distância em linha reta sempre rotulada como tal. Tempo pela estrada nunca
   (não há rota do turista).
5. **Negada / indisponível:** a página segue igual a hoje (âncora = atrativo) e
   não insiste no pedido.
6. **Não é recomendação:** a ordem é por distância e a situação continua
   visível; nada de "vá para".
7. **Fora do escopo:** `/fila` e telão continuam com P8 integral, porque o ticket
   já tem uma âncora.

## 3. Consequências

- P8 passa a valer para `/fila` e telão; `/atrativos` ganha a exceção acima.
- O teste de origem da âncora precisa provar que nenhuma requisição carrega
  coordenadas (inspeção de rede no e2e).
- A política de privacidade pública precisa de uma frase sobre o uso local da
  localização.

## 4. Alternativas

- **Manter P8 integral (status quo):** o turista usa o mapa e a lista por
  município. Sem risco de PII, mas sem resposta para "o que está perto de mim".
- **Enviar a posição para calcular rota no servidor:** rejeitada. Cria PII e
  depende de rede, que falha no território.
