# Redesenho da visão do guia (`/guia`) — 02/01/2027

Página auditada: `/guia`, em `https://jalapao.triovia.org/guia`. Persona e
tarefa: Joana, guia, na cidade antes de sair (`docs/product/ATORES-E-JORNADAS.md`):
onde tem fila agora, há almoço para o grupo, qual a senha do meu grupo.

## Auditoria (antes de mudar)

| # | Gravidade | Achado | Como foi visto |
|---|---|---|---|
| 1 | Alta | Só o selo era ao vivo. Número da fila, ordem, seção e resumo ficavam parados no que o servidor entregou: com 21 pessoas na fila, a Cachoeira da Velha dizia "Lotado" **e** "Sem fila", recolhida em "sem registro" | `antes-contradicao-ao-vivo-390.webp` (resposta da API simulada) |
| 2 | Alta | "Sem fila" em local onde ninguém mediu, contra a regra "sem registro não vira disponibilidade" (#516) | Idem |
| 3 | Alta | No estado real de produção (33 de 33 sem registro) a página ficava vazia: todos os atrativos dentro de um `<details>` fechado de 24 px | `antes-producao-390.webp` |
| 4 | Alta | O guia saía e não voltava: a ficha e a consulta de senha só ofereciam a lista do turista | Navegação e código |
| 5 | Média | "0 de 33 atrativos com fila agora" sem nenhuma medição soa como "tudo livre" | `antes-producao-390.webp` |
| 6 | Média | Links de atrativo com 20 px de altura, "Pousadas…" com 17 px | Medição no navegador |
| 7 | Média | Topo de 160 px no celular antes do título; senha, a ação principal, com peso de filtro | Captura |
| 8 | Média | Sem busca nem município: 33 nomes em ordem única | Captura |
| 9 | Média | Sem servidor: nenhum botão para tentar de novo e sem rodapé | `antes-sem-servidor-390.webp` |
| 10 | Média | Sem estado de carregamento: em produção, 1,55 s de tela em branco até o primeiro conteúdo (servidor respondeu em 0,7 a 0,9 s) | Medição, uma carga por largura |
| 11 | Baixa | "Pousadas e restaurantes no mapa" abre uma lista, não o mapa; o mapa prometido no portal não aparecia | Navegação |
| 12 | Baixa | Oferta vencida continuava na tela enquanto a página ficasse aberta; falha na consulta parecia "sem oferta" | Código |

Sem defeito: contraste do texto (≥ 4,8:1), rolagem lateral, erros de console e
traduções PT/EN/ES.

## Crítica do Gemini: tentada, não obtida

**O Gemini não avaliou esta página.** Tentativas de 02/01/2027:

| Caminho | Resultado |
|---|---|
| CLI do projeto, `agy` (`loop-agy.sh`) | Não instalado no ambiente, sem login em `~/.gemini` |
| API `generativelanguage.googleapis.com`, sem credencial | `403 PERMISSION_DENIED`, devolvido pelo Google (a rede do ambiente é irrestrita) |
| Formulário seguro de credencial, `x-goog-api-key` | Cabeçalho não aceito pelo formulário |
| Formulário seguro de credencial, `Authorization: Bearer` | Recusado; o mantenedor confirmou a decisão de não fornecer chave nova nesta entrega |
| Modelos do Figma Weave | Conta do Figma não vinculada ao Weave |
| Servidores AnythingLLM (dois) | Responderam HTML em vez de JSON |
| Chave citada no repositório | Só `GOOGLE_VISION_API_KEY`, restrita à Vision API; o cofre não foi consultado |

Substituta declarada: a crítica abaixo é do próprio executor (Claude) sobre as
capturas, antes e depois do primeiro rascunho.

| Ponto | Decisão |
|---|---|
| Responder "onde tem fila" na primeira tela, com destaque único | Aceito: painel de resumo |
| Resumo diz "2 atrativos" mas não quais; no celular as filas ficam abaixo das ofertas | Aceito no 2º rascunho: até três nomes, com link |
| Selo pula de lugar conforme o tamanho do nome | Aceito: posição fixa por largura |
| Ações somem ao rolar a lista no desktop | Aceito: coluna fixa |
| Repetir "Sem registro recente" em 33 linhas é ruído | Aceito: o título da seção diz; só "Fechado agora" tem selo |
| Agrupar por município, que é como o guia monta o dia | Aceito |
| Mostrar ocupação frente ao limite | Aceito: dado já público na ficha |
| Foto em cada atrativo | Recusado: o guia conhece os lugares e usa 4G fraco |
| Botão "melhor opção agora" | Recusado: recomendação automática contraria o `AGENTS.md` |
| Três cartões de números no topo | Recusado: antipadrão do `DESIGN.md` |
| Cores ou fontes novas | Recusado: só tokens existentes |
| Página do guia funcionar sem sinal (service worker) | Adiado: o atual cobre só `/atrativos`; muda o cache e pede tarefa própria |

## Depois

| Estado | Captura |
|---|---|
| Com dados | `depois-dados-390.webp`, `depois-dados-1440.webp` |
| Sem nenhum registro (o de produção hoje) | `depois-sem-registro-390.webp`, `depois-sem-registro-1440.webp` |
| Atualização ao vivo (mesmo caso do achado 1) | `depois-ao-vivo-390.webp` |
| Carregando | `depois-carregando-390.webp` |
| Sem servidor | `depois-sem-servidor-390.webp` |

Dados das capturas "depois" e das "antes" que não são de produção: sintéticos.
Comportamento coberto por `hub/e2e/guia.spec.ts` e `hub/tests/portal.test.ts`.
