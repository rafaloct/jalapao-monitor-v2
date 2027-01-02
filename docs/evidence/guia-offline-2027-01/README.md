# Visão do guia sem sinal — 02/01/2027

O guia consulta `/guia` na cidade e perde o sinal na estrada. Depois de uma
visita com internet, a página abre sem rede, com o último dado recebido e o dia
e a hora dele. Estende o worker de `/atrativos` (`hub/public/sw-atrativos.js`,
#268); não há outro mecanismo.

## O que fica guardado

| Cache | Conteúdo | Quando muda |
|---|---|---|
| `jalapao-atrativos-v2` | Páginas: o guia, as fichas de todos os atrativos e as de `/atrativos` já visitadas | Guia: a cada abertura com rede e a cada 10 min com a página aberta. Troca de idioma apaga e refaz, só se o servidor responder |
| `jalapao-estaticos-v1` | JavaScript, estilos, fontes e logos | Arquivo com hash não muda. Passando de 200, saem os que nenhuma página guardada usa |
| `jalapao-situacao-v1` | Última resposta de `/api/atrativos/situacao` | A cada resposta boa (1 min com a página aberta) |

Cerca de 1 MB depois da primeira visita ao guia e 3 MB com as 33 fichas.

## Regras

- **Guia: rede primeiro.** A cópia só entra quando a rede falha, responde 5xx ou
  passa de 4 s. Por isso uma versão nova do site nunca espera atrás da cópia.
  `/atrativos` segue mostrando a cópia e atualizando por trás.
- **Dado velho nunca parece de agora.** Sem confirmação da rede, o resumo muda
  para "Última situação conhecida", com faixa "Sem conexão. Dados de hoje às
  14:32" (ou "Dados de 01/01 às 14:32"). Títulos, selos lidos por leitor de tela
  e ofertas mudam junto; oferta vencida sai pelo relógio do aparelho.
- **Cópia ruim não substitui cópia boa.** O aviso de servidor fora do ar responde
  200 e fica fora; página incompleta ou sem todos os arquivos também.
- **O que exige rede avisa no lugar** (senha, início) em PT/EN/ES, sem sair da
  página. Ficha que não foi guardada mostra a página sem conexão, com a volta.
- **Sinal de volta:** busca na hora (ou em até 15 s, se o aparelho não avisar), troca o dado, pede ofertas e lista ao
  servidor e renova a cópia. Se o site mudou de versão, a página passa para a nova.

## Fichas para a estrada

Com a página do guia aberta e com rede, as fichas de todos os atrativos são
guardadas, uma por vez, e a lista diz "Pronto para a estrada: 33 fichas guardadas
neste aparelho". Antes só abria sem sinal a ficha já visitada.

- Custo medido em produção: 376 KB comprimidos para as 33. Renova depois de 24 h.
- Cada cópia registra o idioma. Ao trocar, as fichas são substituídas uma a uma: a do
  idioma anterior continua abrindo até a nova chegar, e só conta como pronta a do atual.
- Com economia de dados ligada ou rede 2G, só guarda se a pessoa tocar no botão.
- Em produção, 16 das 33 fichas têm mapa da região, com ou sem rede; as outras não têm
  posição pública ou vizinho próximo.
- O arquivo do mapa vai junto; o fundo do mapa (de terceiros) e as fotos, não.
- Na ficha guardada, a idade da consulta do clima e o fim das ofertas seguem o
  relógio do aparelho.
- Com a página sem sinal, os links fazem a navegação inteira, que a cópia atende
  na hora.

No Chrome puro, a cópia de `/atrativos` deixava de se renovar em 1 de 12
aberturas a frio: o navegador cancelava o pedido em segundo plano, preso à
navegação já respondida. Com pedido próprio, 0 de 12.

## Evidência

| | Celular, 390 px | Desktop, 1440 px |
|---|---|---|
| Com rede | `online-390.webp` | `online-1440.webp` |
| Sem rede, depois de recarregar | `offline-390.webp` | `offline-1440.webp` |
| Fichas guardadas | `fichas-prontas-390.webp` | |
| Ficha nunca aberta, sem rede | `ficha-sem-rede-390.webp` | `ficha-sem-rede-1440.webp` |

As capturas do guia sem rede foram feitas com o servidor encerrado e o cache comum do
navegador vazio. Dados sintéticos.

Testes: `hub/e2e/guia-offline.spec.ts`, `hub/e2e/guia-servidor.spec.ts` e
`hub/tests/sw-atrativos.test.ts`. Troca de versão conferida à mão com dois builds
locais: visita na primeira, rede cortada, segunda publicada, rede de volta.

## Limites

- Precisa de uma visita com internet, com tempo para guardar a cópia (segundos).
- O aparelho pode apagar os caches se faltar espaço; no Safari, depois de
  7 dias de uso sem abrir o site.
- O mapa usa blocos de terceiros, que não são guardados.
