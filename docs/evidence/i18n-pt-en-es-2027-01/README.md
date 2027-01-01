# Evidência: páginas públicas em PT/EN/ES (01/01/2027)

Capturas do build local contra o PocketBase falso (`hub/e2e/mock-pb.mjs`,
dados sintéticos) e clima falso com um aviso do INMET. Cada imagem traz PT, EN
e ES lado a lado, na mesma largura. Blocos lisos no lugar da foto são o
arquivo falso do mock.

| Arquivo | O que mostra |
|---|---|
| `<rota>-390px` / `<rota>-1366px` | portal, atrativos (com aviso INMET, clima, luz e mapa), hospedagem, dois detalhes, inexistente (404), offline, privacidade, termos, guia, baixar, participar, cadastro, login (com erro de papel), fila, senha da fila, conta inválida |
| `tv*-1920px`, `tv-390px` | telão: quadro, lugar em foco, as quatro cenas e o painel Configurar |
| `mapa-{camadas,legenda,marcador}-troca-{m,d}` | a **mesma página** em PT → EN → ES → PT, com painel e marcador abertos |
| `ficha-hospedagem-{m,d}` | ficha de pousada |
| `lista-vazia-{m,d}` | busca sem resultado, trocando de idioma sem perder a busca |

162 capturas; nenhuma com rolagem lateral, erro de hidratação ou erro de
JavaScript.
