# Revisão de UX do Jalapão Monitor (dezembro de 2026)

Revisão feita em 12/12/2026, das 21:05 às 21:15 (horário de Brasília), sobre o que estava em produção em https://jalapao.ipexdesenvolvimento.cloud e sobre as capturas do app em `docs/evidence/ui-redesign/`. É só leitura: nenhum código foi alterado, nenhum login, formulário, entrada na fila ou registro foi feito.

Referência de código: `main` em `a85c965` (12/12 21:03, "Merge PR #208"). Este arquivo foi aberto contra `develop`, que está 72 commits atrás de `main`.

## Resumo

1. **Peso das fotos:** a lista `/atrativos` baixa 4,4 MB no celular; em Slow 4G a primeira foto só aparece aos 21 s, porque as fotos vão em 1920 px para cartões de 356 px.
2. **Números sem hora real:** "Atualizado às 21:13" é a hora da consulta, não do último registro; às 21h o Ceiça aparecia com 8 banhistas na água e o telão anunciava "espera de até 556 min" no Encanto.
3. **Mesmo atrativo, situações diferentes:** no mesmo minuto o Ceiça era "Movimentado" na página e "LIVRE" no telão, e a Jalapinha era "Sem registro agora" na lista e "Livre, 0 banhistas" no detalhe.
4. **Melhorias de maior retorno:** (1) servir miniaturas de 600×400 nos cartões e 800 px no topo do detalhe (esforço P); (2) uma única regra de situação para página, telão e app, com "último registro às HH:MM" e "fora do horário" (esforço M);
5. (3) no app de campo, alvos de 48 dp com distância entre ações opostas (ÁGUA × remover, ENTROU × SAIU) e um vocabulário único para pessoas, grupos e ciclo (esforço M).

## Como foi medido

- **Navegador:** Microsoft Edge sem interface, comandado pelo protocolo DevTools a partir de um script Node, no PC do mantenedor. Nada foi instalado.
- **Tamanhos:** celular 390×844, tablet 1280×800, TV 1920×1080 (só `/tv`).
- **Slow 4G:** perfil do DevTools (latência 562,5 ms, 1,44 Mbps de descida, 675 kbps de subida), cache limpo, sem limitar a CPU.
- **Zoom 200%:** simulado reduzindo a largura em CSS pela metade e dobrando a densidade de pixels. Não é o zoom do navegador.
- **Contraste:** calculado com as cores reais computadas (fórmula WCAG). Texto sobre foto foi medido nos pixels da captura, porque a cor de fundo não existe no CSS.
- **Foco por teclado:** sequência de Tab registrando o elemento focado e o estilo do contorno.
- **Falta de dados:** repetição das páginas com as chamadas `*/api/*` bloqueadas no navegador. Isso também bloqueia as fotos do PocketBase, então as falhas de imagem nesses testes são efeito do teste.
- **Volume:** de 5 a 7 carregamentos por página, entre 13 e 92 requisições cada. Nenhuma URL de admin, de API ou do PocketBase foi aberta diretamente (as fotos e as chamadas que a própria página faz foram carregadas por ela).
- **Capturas:** as imagens de medição ficaram fora do repositório (não mostram pessoas, mas pesam). Os nomes citados na coluna "Evidência" são das imagens guardadas pelo revisor.
- **App de campo:** só pelas capturas do repositório, que são renderizações do teste de widget (`test/widgets/ui_redesign_capture_test.dart`), não fotos de um tablet real.

### Data de cada captura do app

| Arquivo | Data (git log) | Commit |
|---|---|---|
| `app-after-*` e `app-before-*` (session-selector, dashboard, counter, reservations, history, gestor-monitorar) | 21/11/2026 20:47 | a572597 |
| `app-dyn-01-dashboard.png` e `app-dyn-01-dashboard-guest-exclusive.png` | 07/12/2026 18:12 | 95b73e9 |
| `hub-*-1440` e `hub-*-390` | 21/11/2026 19:19 | 33eadab |
| `tv-place-1440.png` | 24/11/2026 13:15 | b6aa854 |

Nenhuma captura é posterior a 12/12. Ficam de fora o QR da fila e o LOCALIZAR Nº (e7b867d e 28f18c8, 12/12), o ingresso por categoria (a27eac6), a câmera de QR e Registros (cbd67b9, 11/12) e a origem oficial (86f33a6). `HUB_TV1_EVIDENCE.md` cita seis capturas do telão (`tv-territorio-1920`, `tv-territorio-1440`, `tv-territorio-mobile-390`, `tv-place-1920`, `tv-place-mobile-390`, `tv-reduced-motion-1440`) que não existem na pasta.

## Achados observados

A coluna "Observado" traz só o que foi visto ou medido. O que é suposição está na seção "Hipóteses", com o mesmo id.

Gravidade: **bloqueia** (impede a tarefa ou leva a um registro ou decisão errada), **atrapalha** (atrasa, confunde ou fere um critério), **cosmético**. Esforço: P (horas), M (dias), G (semanas).

### Web pública

| id | Tela/URL | Perfil | Tamanho | Observado | Evidência | Gravidade | Sugestão | Esforço |
|---|---|---|---|---|---|---|---|---|
| W01 | `/atrativos` | Turista | 390, Slow 4G | Página com 39 requisições e 4.394 KB, dos quais 4.170 KB são fotos. Texto aparece em 2,3 s, a primeira foto (Cachoeira da Fumaça) aos 21,1 s, carga completa aos 26,7 s. As fotos chegam em 1920×1080 e 1920×1280 para cartões exibidos em 356×237. Em rede normal, 2,8 a 4,9 MB. | `lista-390-slow4g`: FCP 2,28 s, LCP 21,1 s, CLS 0,001 | bloqueia | Servir miniatura do PocketBase (`?thumb=600x400`, que já está em `CARD_PHOTO_THUMB`) e conferir se o tamanho está liberado na coleção `places`; `sizes`/`srcset` para 1x e 2x. | P |
| W02 | `/atrativos/<id>` (Fumaça, Ceiça) | Turista | 390, Slow 4G | Foto do topo em 1920×1440 exibida em 390×439. Fumaça: 16 req, 1.075 KB, LCP 7,6 s. Ceiça: 16 req, 1.339 KB, LCP 9,3 s. Página sem foto (Jalapinha): 219 KB, LCP 1,86 s. | `det-fumaca-390-slow4g`, `det-ceica-390-slow4g`, `det-semfoto-390-slow4g` | atrapalha | Miniatura de 800 px de largura com `srcset` até 1600; manter a original só no link "ver foto". | P |
| W03 | `/atrativos/<id>` | Turista | 390 | A foto ocupa a primeira tela inteira; "Situação agora", que responde "dá para ir agora?", fica abaixo da dobra. | `det-ceica-390.png` | atrapalha | Mostrar a situação (selo e "último registro") dentro ou logo abaixo do título, na primeira tela. | P |
| W04 | `/atrativos/<id>` | Turista | 390 | Texto sobre a foto: o rótulo "FERVEDOURO · MATEIROS" (14 px, peso 600, branco) chega a 4,17:1 no pior pixel (mediana 15,3:1); título 6,84:1 no pior pixel. | medição de pixels em `web-det-ceica-390.png` | cosmético | Escurecer o degradê atrás do texto para garantir 4,5:1 em qualquer foto. | P |
| W05 | `/atrativos` e `/tv` | Turista, gestão | 390, 1920 | No mesmo minuto o Fervedouro do Ceiça aparecia como "Movimentado" na página e como "LIVRE" no telão (4/10 na água, 4 na fila). O Encanto, "Movimentado" na página e "LIVRE" no telão com 8 na fila. No código, a página usa `computeSituation` (movimentado se há fila ou ocupação ≥ 50%) e o telão usa outra régua (`CapacityLevel`). | `lista-390`, `tv-1920.png` (21:13), `hub/src/lib/public-attractions.ts:184`, `hub/src/components/tv/TvTerritoryView.tsx:48` | bloqueia | Uma só função de situação, usada pela página, pelo telão e pelo app, com o mesmo limiar e as mesmas palavras. | M |
| W06 | `/atrativos`, `/atrativos/<id>`, `/tv` | Turista | 390, 1920 | Cachoeira da Jalapinha: "Sem registro agora" na lista às 21:05 e às 21:13; "Livre · Há espaço agora · 0 banhistas" no detalhe às 21:12; "00/25 LIVRE" no telão às 21:13. Todas as cachoeiras aparecem no telão como "00/25 LIVRE". Um zero que pode ser falta de medição aparece como dado. | `lista-390`, `lista-390-semapi`, `det-semfoto-390`, `tv-1920` | bloqueia | Quando não há registro no dia, mostrar "sem medição hoje" em todos os lugares, nunca "0" nem "Livre". | M |
| W07 | `/atrativos`, `/atrativos/<id>`, `/tv` | Turista, gestão | todos | "Atualizado às HH:MM" é a hora em que a página buscou os dados (a cada 60 s), não a hora do último registro de campo. Nenhuma tela mostra horário de funcionamento. Às 21:05–21:13 o Ceiça tinha "NA ÁGUA AGORA 8 banhistas" e "NA FILA 1 grupo, 4 pessoas" na página. | `LiveSituation.tsx` (`REFRESH_MS = 60_000`), `det-ceica-390` | bloqueia | Mostrar "último registro às HH:MM"; fora do horário do atrativo, mostrar "fechado agora" em vez de lotação. | M |
| W08 | `/tv` | Gestão, turista | 1920 | Faixa de avisos do telão: "Fervedouro do Encanto: fila de 8 pessoas · espera de até 556 min" (mais de 9 horas). | `tv-1920.png`, texto da faixa | bloqueia | Limitar a estimativa a um teto plausível ou trocar por "espera sem estimativa"; investigar a origem do valor. | P |
| W09 | `/tv` | Gestão | 1920 | Rodapé "AGORA 20 pessoas" soma água e fila (4 + 4 + 12), mas a coluna "AGORA" de cada linha mostra só quem está na água (04). A mesma palavra tem dois sentidos na mesma tela. | `tv-1920.png` | atrapalha | Rodapé "No local (água + fila)" ou duas cifras: "Na água" e "Na fila". | P |
| W10 | `/atrativos`, `/tv` | Turista, gestão | 390, 1920 | A lista diz "34 atrativos"; o telão diz "37 locais". "Fervedouro Beija-Flor" aparece duas vezes na lista e em "Perto daqui" (ids `et41yrm3g2n10bb` e `ihqus0vqfwipj73`). | `lista-390`, `tv-1920` | atrapalha | Mesmo filtro de locais públicos nas duas telas; resolver o cadastro duplicado (G3 em CENARIOS-DE-CONTAGEM). | M |
| W11 | `/tv` sem dados | Gestão | 1920 | Com a API bloqueada, o telão diz "Nenhum atrativo ativo sincronizado. Este painel atualiza automaticamente a cada 20 s assim que houver atrativos ativos disponíveis no servidor PocketBase." e mantém "Atualizado às 21:13". | `tv-1920-semapi` | atrapalha | Mostrar "Sem conexão desde HH:MM" com os últimos dados conhecidos; tirar "PocketBase" do texto público. | P |
| W12 | `/atrativos` sem dados | Turista | 390 | Com a API bloqueada, a lista continua com os dados que vieram do servidor e "Atualizado às 21:13", sem avisar que a atualização falhou. | `lista-390-semapi` | cosmético | Avisar "não foi possível atualizar" depois da primeira falha. | P |
| W13 | `/tv` | Gestão | 1920, 1280 | Contraste baixo no tema escuro: traço de fila vazia "—" 2,08:1 (24 px), "/10" e "/25" 3,58:1 (20 px peso 600), contador "37" 3,75:1 (22 px). | `tv-1920` e `tv-1280`, cores computadas | atrapalha | Subir o cinza de `#4a4945`/`#6e6c68` para pelo menos 4,5:1 sobre `#111214`. | P |
| W14 | `/tv` | Gestão | 1920 | Os botões de página, tela cheia e "Configurar" ficam por cima da faixa de avisos e cortam o texto; "Configurar" fica visível no quiosque público. As fotos dos atrativos chegam em até 1920×1440 para avatares de 48×48. 12 blocos do mapa abortados a cada carga. | `tv-1920.png`, lista de imagens e falhas | cosmético | Esconder os controles após alguns segundos sem mouse; miniatura de 96 px; os blocos abortados são do Leaflet e podem ser ignorados. | P |
| W15 | `/fila` | Turista | 390 | O campo do código mostra o exemplo "G-042" mas abre teclado numérico, onde não dá para digitar "G-". O código aceita "42" sozinho. | `FilaLookupClient.tsx` (`inputMode="numeric"`, `placeholder="G-042"`) | cosmético | Rótulo "Número do grupo" e exemplo "42", com o "G-" fixo antes do campo. | P |
| W16 | `/fila` | Turista | 390 | O campo e a lista de atrativos têm `focus:outline-none`; o foco aparece só pela troca de cor da borda. O link do rodapé "É dono de atrativo? Conheça o sistema →" tem 16 px de altura (texto de 12 px). | `fila-390-focus*`, estilos computados | cosmético | Contorno de foco visível de 2 px; link com área de toque de pelo menos 24 px de altura. | P |
| W17 | `/atrativos` | Turista | 390, 1280 | Navegação por teclado boa: "Pular para o conteúdo", contorno de 2 px `#9c4a1e` em ordem lógica, H1 e H2 por cartão, `aria-live` na contagem e na hora, `lang="pt-BR"`. Chips de filtro, lista de municípios e botão "Filtrar" com 44 px de altura. Há um elemento `role="alert"` vazio na página. | `lista-390` e `lista-1280` (foco e marcos) | cosmético | Manter; remover o `role="alert"` vazio ou só criá-lo quando houver erro. | P |
| W18 | `/atrativos` | Turista | 390 | Categoria e município conflitam com a própria descrição: Jalapinha "Mateiros" e "em São Félix do Tocantins"; Cachoeira dos Buritis "Ponte Alta" e "em Mateiros"; Poço Azul "Novo Acordo" e "no coração de Mateiros"; Alecrim "Mateiros" e "a poucos minutos de São Félix". Dunas do Jalapão, Serra da Catedral, Serra do Espírito Santo e Pedra Furada aparecem como "Atrativo Cultural"; Cânion Suçuapara como "Cachoeira". | texto de `lista-390` e detalhes | atrapalha | Revisar o cadastro com a equipe de campo; criar tipo "Paisagem natural" para serras e dunas. | M |
| W19 | `/atrativos/<id-inexistente>` | Turista | 390 | Página "Página não disponível · Este atrativo não tem página pública no momento" com link para a lista. | `det-inexistente-390` | (ok) | Manter. | — |

### App de campo (capturas de 21/11 e 07/12)

Medidas em dp tiradas das capturas (1280×800 dp, densidade 1). Valem para a versão capturada, não necessariamente para a atual.

| id | Tela | Perfil | Tamanho | Observado | Evidência | Gravidade | Sugestão | Esforço |
|---|---|---|---|---|---|---|---|---|
| A01 | Fervedouro (fila) | Monitor | 1280×800 | O botão ÁGUA tem cerca de 80×36 dp e fica a cerca de 10 dp do "X" de remover grupo (cerca de 50×50). Um toque errado tira o grupo da fila em vez de mandá-lo para a água. | `app-after-dashboard.png` | bloqueia | ÁGUA com pelo menos 48 dp de altura; remover longe da ação principal, com confirmação ou desfazer. | P |
| A02 | Fervedouro (água) | Monitor | 1280×800 | O cartão do grupo na água diz "Toque p/ saída": o cartão inteiro registra a saída. Não aparece opção de desfazer na captura. Ajuste fica escondido em "segure p/ ajustar". | `app-after-dashboard.png` | atrapalha | Botão "Registrar saída" explícito no cartão e barra "Desfazer" por alguns segundos após registrar. | M |
| A03 | Fervedouro | Monitor | 1280×800 | O mesmo momento aparece com três nomes: "Ciclo vencido · liberar 5 pax", chip "CHAMAR SAÍDA" (137×26 dp) e cronômetro "+3:15". A tela mistura PAX, pax, banhistas, pessoas, grupos e visitantes. | `app-after-dashboard.png`, `app-dyn-01-dashboard.png` | atrapalha | Glossário único (pessoas, grupo, na água, na fila, tempo esgotado) aplicado ao app, ao telão e às páginas. | M |
| A04 | Todas | Monitor | 1280×800 | Texto de apoio com 9 a 11 px de altura de letra nas capturas; no código há 2 usos de 10 sp, 14 de 11 sp e 46 de 12 sp em `lib/screens`, `lib/widgets` e `lib/theme`. | medição nas capturas; busca por `fontSize` | atrapalha | Mínimo de 14 sp para qualquer texto que o monitor precise ler, 12 sp só para legenda opcional. | M |
| A05 | Cabeçalho (fervedouro, contador) | Monitor | 1280×800 | Ações do cabeçalho só com ícone (calendário, pessoas, escudo, histórico, trocar local) e o selo "1 pend." | `app-after-dashboard.png`, `app-after-counter.png` | atrapalha | Rótulo de texto sob cada ícone; "1 registro aguardando envio" por extenso. | P |
| A06 | Contador (cachoeira) | Monitor | 1280×800 | O cabeçalho mostra "14/25 · LIVRE · 56%" rotulado como banhistas, mas soma um grupo em "CHEGOU" que ainda não entrou. | `app-after-counter.png` | atrapalha | Separar "na água" de "chegando", como no fervedouro. | M |
| A07 | Contador (cachoeira) | Monitor | 1280×800 | SAIU (vermelho, 96×47 dp) fica ao lado de ENTROU (112×47 dp) no mesmo grupo. O passo "1 / 25" não diz o que conta. Botões rápidos 1, 2, 4, 10 com 44×44 dp. | `app-after-counter.png` | atrapalha | Separar entrada e saída em áreas distintas, alvos de 48 dp, rótulo "pessoas no grupo". | P |
| A08 | Contador, gestor | Monitor, coordenação | 1280×800 | Termos técnicos à mostra: "GIRO DIÁRIO 1,0×", "PRESSÃO DIÁRIA (GIRO) 0,8×", chips "Giro 2,0×". | `app-after-counter.png`, `app-after-gestor-monitorar.png` | cosmético | "Visitas hoje ÷ capacidade" ou "o local já recebeu 2 vezes a sua capacidade hoje". | P |
| A09 | Seleção de local, gestor | Monitor, coordenação | 1280×800 | "44 / 87 visitantes agora" e "OCUPAÇÃO AGORA 44 / 87" somam fervedouros, cachoeira, restaurante e loja. A decisão de 12/12 (CENARIOS-DE-CONTAGEM §0) manda somar só atrativos. As capturas são anteriores à decisão. | `app-after-session-selector.png`, `app-after-gestor-monitorar.png` | atrapalha | Conferir no código atual e, se ainda somar, separar "atrativos" de "pousadas e restaurantes". | P |
| A10 | Reservas | Monitor | 1280×800 | "Cancelar" (184×45 dp) ao lado de "CHECK-IN" (375×47 dp); "Encerrar (estimado)" 170×43 dp; o mesmo grupo aparece como "12 pessoas" e "8 PAX"; abreviações "EM 9m" e "ATRASO 12m". | `app-after-reservations.png` | atrapalha | Cancelar em menu secundário com confirmação; "chega em 9 min", "atrasado 12 min"; uma só contagem por grupo. | P |
| A11 | Histórico | Monitor, coordenação | 1280×800 | Na captura de 21/11 o histórico mostra nome do grupo e cidade de origem; na de 07/12 o painel usa códigos (G-001). Expandir é só um chevron. "EXPORTAR CSV" 185×48 dp. | `app-after-history.png`, `app-dyn-01-dashboard.png` | cosmético | Manter códigos no lugar de nomes em todas as telas; linha inteira tocável para expandir. | P |
| A12 | Fervedouro, modo exclusivo | Monitor | 1280×800 | No modo de grupo exclusivo, a caixa do cronômetro mostra "LIVRE", a mesma palavra da situação do local, com outro sentido. | `app-dyn-01-dashboard-guest-exclusive.png` | cosmético | "Sem grupo na água" na caixa do cronômetro. | P |
| A13 | Todas | Monitor | 1280×800 | Todos os textos medidos passam 4,5:1, mas vários ficam perto: "ATRASO 12m" `#b71c1c` sobre `#ffccbc` 4,57:1; "4h 40min" `#8d4e00` sobre `#b2ebf2` 4,98:1; "Toque p/ saída" `#b71c1c` sobre `#b2ebf2` 5,02:1; âmbar `#8d4e00` sobre `#f3e0dc` 5,12:1. | medição de pixels nas capturas | atrapalha | Mirar 7:1 (AAA) nos textos de estado, por causa do sol. | P |

## Hipóteses (não verificadas)

- **H-W01:** a miniatura `600x400` não está liberada nos "thumbs" da coleção `places` do PocketBase, por isso a original é servida. Verificar a configuração da coleção.
- **H-W07:** os 8 banhistas no Ceiça às 21h são visitas abertas sem saída registrada ou dados de teste em produção. Verificar os registros abertos do dia.
- **H-W08:** os 556 min vêm de um ciclo de banho calculado com visitas sem saída (o tempo cresce enquanto a visita fica aberta).
- **H-A02:** não há desfazer para a saída registrada por toque no cartão; a captura não mostra, mas o código atual pode ter.
- **H-A09:** a soma de restaurante e loja no total do território pode já ter mudado depois de 12/12.
- **H-F01:** não foi encontrado limite de taxa em `/api/fila/posicao` (busca por "rate" e "429" no `hub/`). Seria possível percorrer códigos de grupo; a resposta só traz posição e estimativa, sem dado pessoal, então o risco é baixo.

## Privacidade (LGPD)

- Páginas públicas e telão: nenhum nome, telefone ou dado de terceiro visto. A consulta da fila devolve só agregados (posição, grupos e pessoas à frente, estimativa). O crédito de foto traz o nome da fotógrafa, o que é esperado.
- Telão e página mostram a contagem por atrativo em tempo real. Num lugar vazio, "4 na água" e "1 grupo na fila" descrevem um grupo pequeno no horário exato. Sugestão: no telão público, arredondar ou mostrar faixa ("até 5") quando houver só um grupo.
- App: a captura de 21/11 mostra nomes de grupo e cidade de origem no histórico; a de 07/12 já usa códigos. A exportação CSV não foi aberta.

## O que não deu para avaliar

- **Tablet real ao sol e com luva molhada:** não houve SM-T835; tamanhos e contraste vieram das capturas, que são renderizações de teste.
- **Telas do app depois de 12/12:** QR da fila, LOCALIZAR Nº, ingresso por categoria, câmera de QR e Registros não aparecem em nenhuma captura.
- **Ícones da captura de 07/12:** aparecem como quadrados vazios (fonte de ícones não carregada no teste).
- **Painel do coordenador no hub:** pede login, e login estava proibido.
- **Pagamentos e login do hub:** não abertos, por regra.
- **Slow 4G num celular real:** a emulação não limita a CPU nem simula perda de pacotes; num celular de entrada o tempo deve ser maior.
- **Zoom 200% de verdade:** foi simulado pela largura. O detector acusou um elemento além da largura na lista e no detalhe do Ceiça, mas a página não rolou para o lado e a primeira tela não tem corte. Resultado inconclusivo.
- **Leitor de tela:** sem NVDA, TalkBack ou VoiceOver; só nomes acessíveis, marcos e `aria-live` pelo código da página.
- **Telão numa TV:** só no navegador em 1920×1080, sem distância de leitura real nem tela de TV.
- **Números de uso:** não há dados de uso reais nesta revisão; nenhum número de visitantes aqui é estatística.

## Tarefa principal de cada perfil

| Perfil | Tarefa | Passos vistos | Risco de erro de registro ou de leitura |
|---|---|---|---|
| Turista | Saber se dá para ir agora | Lista: 0 cliques (selo no cartão). Detalhe: 1 clique e rolar uma tela inteira (W03). | Ler "Livre" ou "0" onde não houve medição (W06) e números de 21h tomados como atuais (W07). |
| Turista | Ver a posição na fila | 3 ações: número, atrativo, "Consultar". | Exemplo "G-042" com teclado numérico (W15). |
| Monitor, fervedouro | Grupo da fila para a água e saída | Pelas capturas: "NOVO GRUPO", ÁGUA, toque no cartão para a saída. Contagem exata depende das telas de 12/12, que não foram capturadas. | Remover em vez de mandar para a água (A01); saída por toque acidental (A02); esquecer a saída gera "há mais de 4h sem check-out" e números à noite (W07). |
| Monitor, cachoeira | Entrada e saída | CHEGOU, depois ENTROU; SAIU no mesmo cartão. | SAIU colado em ENTROU (A07); grupo chegando contado como banhista (A06). |
| Coordenação e gestão | Ler a situação do território | Telão sem interação. | Mesma palavra com dois sentidos (W09), total diferente da lista (W10), regra de situação diferente da página (W05). |
