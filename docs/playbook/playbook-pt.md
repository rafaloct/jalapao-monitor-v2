# Jalapão Monitor — Playbook Oficial

**Gestão de fluxo turístico e ordenamento territorial onde a internet não chega**

`TRIOVIA · AUTORES, INVESTIDORES E GESTÃO PÚBLICA · DEZEMBRO 2026`

> Sem piloto contratado, sem cliente citável, sem receita. Mock/staging ≠ operação comercial. Cobrança real aguarda CNPJ da TrioVia → Mercado Pago de produção.


## 01 · A DOR — 10h da manhã, beira de um fervedouro

Um grupo de oito pessoas desce do 4x4 depois de horas de estrada de areia. Na água cristalina sobre areia fina cabem poucos banhistas por vez, em ciclos curtos — e já há três grupos esperando no sol, sem saber a posição na fila nem quanto falta. A poucos quilômetros, outro fervedouro está vazio. Ninguém sabe disso: cada atrativo enxerga só o próprio portão.

Essa é a dor central do Jalapão: demanda real — 53.966 visitantes em 2023 no Parque Estadual do Jalapão (NERUDS) — sobre atrativos de capacidade pequena, ecossistemas frágeis e conectividade ruim. O turista perde o dia na fila errada, o operador perde fluxo, a comunidade perde renda e o gestor público decide sem dado.

- Turista: espera sem previsão, frustração, dia desperdiçado.
- Operador/condutor: fila injusta, conflito no portão, caderno de papel.
- Território: uns atrativos lotam e degradam; outros esvaziam.
- Gestão pública: taxa e norma sem contagem de fluxo = política cega.

![Fila com posição, tempo aguardando e previsão — tela real do tablet do operador.](assets/op-09-fila-3grupos.png)
*Fila com posição, tempo aguardando e previsão — tela real do tablet do operador.*

> **Capacidade pequena não é detalhe: é o problema.**


## 02 · O TERRITÓRIO — Cerrado, veredas e um parque de 158.970 hectares

O Cerrado é savana tropical, hotspot de biodiversidade e a “caixa d’água” do Brasil. As veredas — faixas úmidas de buritis — têm solo frágil ao pisoteio. O fervedouro é nascente cristalina sobre areia fina: poucos banhistas, ciclos curtos, experiência única e ecossistema sensível ao mesmo tempo.

O Parque Estadual do Jalapão (PEJ) tem 158.970 ha sob gestão do Naturatins. No entorno: estradas de terra, 4x4, comunidades tradicionais e quilombolas, pousadas familiares e condutores locais. As cotas vigentes vêm da norma: Dunas do Jalapão, 600 pessoas/dia (200 manhã · 400 tarde; entrada 06h–10h e 14h–17h30); Serra do Espírito Santo, 250/dia (até 15% desacompanhados; 05h–09h e 14h–16h) — IN Naturatins 02/2024, DOE-TO nº 6.574, de 21/05/2024. Fervedouros e cachoeiras privadas seguem a licença ambiental de cada atrativo. As cotas da INC 03/2021 e da IN 010/2023 foram revogadas e ficam só no histórico.

- Lacuna aberta e declarada: o Plano de Manejo registra que não há estudo de capacidade de carga por atrativo — sem ela, cota é chute.
- Perto é estrada, não linha reta: 5 km no mapa podem ser 40 km de areia. Alternativas são calculadas em km de estrada e minutos de 4x4.
- Em Mateiros, atrativo natural pede condutor/guia, até 10 pessoas por profissional; Dunas e Serra exigem voucher, agendamento e condutor credenciado.

![Painel territorial do gestor: ocupação e pressão diária por tipo de atrativo.](assets/x-08-gestor-territorio.png)
*Painel territorial do gestor: ocupação e pressão diária por tipo de atrativo.*

> **Fonte: triovia.org/jalapao (cotas e regras) · NERUDS (visitantes 2023).**


## 03 · O QUE JÁ FOI TENTADO — Duas décadas de tentativas — e por que falharam

Os boletins técnicos 01–05 do NERUDS/UFT documentam a sequência. Em 2018, o voucher em papel encontrou resistência dos operadores: controle manual não escala nem gera série histórica. O Decreto 131/2019 previu sistema offline — e não foi implantado: a norma reconheceu o problema, a entrega não veio. Em 2021, a PPP foi cancelada. Em 2026, a TTS (taxa) sofreu liminar e depois foi reinstituída — instrumento fiscal sem contagem de fluxo continua cego.

O padrão das falhas não é falta de norma nem de intenção. É desenho que pressupõe o que o território não tem: internet estável, bilhetagem central, adesão imposta de cima. A literatura internacional de gestão de fluxo pressupõe sensores, Wi-Fi e catracas. Aqui há operador, tablet, grupos de 4x4 e sinal que vai e volta. A pergunta que guia o projeto: quanto da literatura sobrevive à transferência para um território offline?

- Papel (2018) → resistência, sem série histórica.
- Decreto offline não implantado (2019) → norma sem entrega.
- PPP cancelada (2021) → modelo sem lastro local.
- TTS com liminar e reinstituída (2026) → fiscal sem fluxo.

![Registros do dia com filtros — o que o papel nunca gerou: série auditável.](assets/op-20-registros.png)
*Registros do dia com filtros — o que o papel nunca gerou: série auditável.*

> **Fonte: NERUDS, boletins 01–05 (neruds.org).**


## 04 · DESIGN THINKING — Idealizar a partir de quem está no portão

O desenho partiu das pessoas, não da tecnologia. Empatia: o operador que recebe o grupo no sol, o condutor que precisa decidir o roteiro, a pousada familiar que fecha a conta no caderno, o turista sem app e sem cadastro, a comunidade que pode vetar o próprio ponto no mapa. Definição: contar na entrada, offline, com quem já está lá — e transformar esse único registro em fila justa, previsão de espera, redistribuição e relatório.

Ideação com restrição real: conectividade ruim é premissa de desenho, não exceção. Prototipagem em tablet real, em bancada e em campo. Teste onde importa: no atrativo, sem sinal. Os princípios que saíram desse ciclo são inegociáveis no produto: offline-first de verdade; turista é quantidade, não cadastro; nenhum ponto público sem aprovação da comunidade (CLPI); listar não é recomendar; correção sempre com motivo e nada se apaga.

- Persona operador: um toque por grupo, fila e timer visíveis a metros de distância.
- Persona turista: QR no celular, sem app, sem nome, sem CPF.
- Persona gestor: território inteiro em um painel, dado agregado.
- Persona comunidade: aprovação prévia e poder de veto (CLPI).

![Grupo na água: fila, cronômetro e ocupação — a tela do portão.](assets/op-12-grupo-na-agua.png)
*Grupo na água: fila, cronômetro e ocupação — a tela do portão.*

> **Design thinking aqui não é workshop: é restrição de campo virando requisito.**


## 05 · A SOLUÇÃO — Um registro na entrada alimenta o território inteiro

O tablet do posto — Flutter, offline-first — conta entrada e saída, fila, reservas e a conta da estadia, sem internet. Quando há sinal, o PocketBase sincroniza: outbox, idempotência, sync-down entre tablets do mesmo posto e o indicador “sincronizado às HH:MM” para o operador saber a idade do próprio dado. A sincronização roda a cada 30 segundos quando há sinal.

Do mesmo registro nascem: o Hub web do gestor (ocupação, pressão territorial, exportação CSV), as páginas públicas dos atrativos, o QR da fila no celular do turista, a conta da estadia em /conta/<token> e o telão kiosk de TV. Nenhuma página pública mostra nome ou telefone de visitantes; dado de pagamento só com login.

- Tablet offline-first → outbox → PocketBase → Hub / QR / telão / relatório.
- 2 tablets reais validados em bancada (Galaxy Tab S4 e Redmi Pad 2).
- 34 páginas públicas de atrativos no ar (12/12/2026).
- 4/4 serviços respondendo na verificação de produção (19/11/2026).

![Painel territorial na web — captura de 13/12/2026, triovia.org/jalapao.](assets/g-03-painel-web-ao-vivo.png)
*Painel territorial na web — captura de 13/12/2026, triovia.org/jalapao.*

> **Fontes: triovia.org/jalapao §04 (evidência, com data e fonte).**


## 06 · A JORNADA — O mesmo dia, com o sistema no portão

10h: o grupo de oito chega de 4x4. O operador registra no tablet, sem internet, e o grupo recebe um QR. A fila tem três grupos; o celular mostra posição e previsão — a espera acontece longe da beira d’água, na sombra, com informação. O timer libera a água no ciclo certo; a saída é registrada; a sincronização é oportunista, quando o sinal aparece.

Ao sair, o sistema pode sugerir o próximo destino com espaço — mas só sob a trava ecológica (capítulo 08). Para o operador, o dia fecha sozinho: total, grupos, permanência mediana e ajustes com motivo, prontos para o relatório. Para o turista, o benefício é direto: menos espera no sol, menos frustração, mais parque no mesmo dia.

- Chegada → registro offline → fila (QR) → água (timer) → saída → próximo destino com espaço.
- Cachoeiras sem fila usam contador por toque: chegadas, vagas e giro diário.

![QR da fila no tablet → posição no celular do grupo, sem app e sem cadastro.](assets/op-05-qr-turista.png)
*QR da fila no tablet → posição no celular do grupo, sem app e sem cadastro.*

> **“Menos tempo na fila, mais tempo no Jalapão.” — triovia.org/jalapao**


## 07 · O TELÃO — Telão kiosk distribuído: o território na parede

O telão em tela cheia (jalapao.triovia.org → “Telão da recepção”, rota /tv) foi desenhado para viver distribuído pelo território: recepção de pousada, portão de atrativo, ponto de apoio, sede de associação. Cinco cenas rotativas — pressão, números, origem, fluxo e território — mostram onde há espaço agora, para a decisão acontecer onde o turista está, não só no painel do gestor.

Honestidade técnica: o telão NÃO é offline-first. Ele mantém o último snapshot sincronizado e exibe a idade do dado na tela — sem inventar “tempo real” onde não há sinal. Só agregados por atrativo, nenhum dado pessoal. E ninguém é obrigado a instalar: a adesão é voluntária, porque o valor aparece para quem adere.

- Snapshot sincronizado → 5 cenas → decisão local, com idade do dado visível.
- Sem PII: ocupação e fila agregadas por atrativo.
- TV comum + navegador em tela cheia: custo de entrada baixo.

![Telão kiosk /tv — captura real do sistema (hub/public/captacao).](assets/11_telao_recortado.png)
*Telão kiosk /tv — captura real do sistema (hub/public/captacao).*

> **Telão ao vivo: jalapao.triovia.org**


## 08 · ORDENAMENTO — Bottom-up: quem adere, aparece; quem aparece, recebe fluxo

Não impomos de cima. Cada atrativo que adere passa a ser visível — ocupação, fila, alternativa próxima — e ganha fluxo redistribuído de quem está cheio. O turista ganha espera previsível. O território ganha, pela primeira vez, dado para ordenamento territorial. A rede cresce pelo benefício de cada nó, não por decreto.

Mas redistribuir sem regra empurra gente para nascente frágil e território quilombola. Por isso a trava ecológica: o sistema só sugere um destino quando (1) está ativo e aberto hoje, (2) usou menos de 80% da cota do dia, (3) tem aprovação da comunidade quando é território tradicional e (4) fica a até 60 min de estrada 4x4. Listar não é recomendar — e as sugestões são distribuídas para não criar comboio no mesmo fervedouro.

O ordenamento é federado, como o território: o COMURJA reúne os municípios da região desde abril de 2021, mas cada um regula do seu jeito — Mateiros tem voucher e TTS, Dianópolis tem voucher próprio, Lizarda tem cadastro sem taxa. O sistema separa os dados por município e aplica a regra de cada um: um painel, a regra de cada município.

- Aberto hoje ✓ → cota <80% ✓ → CLPI ✓ → ≤60 min de 4x4 ✓ → sugerir.
- Pressão territorial visível antes de virar degradação.

![Atrativos no celular do visitante: onde há espaço, em minutos de 4x4.](assets/atrativos-celular.jpg)
*Atrativos no celular do visitante: onde há espaço, em minutos de 4x4.*

> **Fonte: triovia.org/jalapao §01 e §03 (trava ecológica e COMURJA).**


## 09 · A CONTA DA ESTADIA — Folio: o ROI de quem opera no território

A mesma infraestrutura resolve a dor diária da pousada e do restaurante: a conta da estadia (folio). Consumo lançado pelo operador, extrato itemizado, saldo sempre derivado dos lançamentos, acerto total, parcial ou misto. A cozinha trabalha em fluxo — pedido, confirma, serve, lança. O hóspede acompanha em /conta/<token>, pede refeição com preço vindo do servidor, sem expor dado pessoal.

O ROI aqui é do operador local — menos caderno, menos vazamento, fechamento em minutos — e é isso que sustenta a adesão bottom-up: a ferramenta paga o próprio uso antes de qualquer política pública. Não prometemos retorno a investidor sem receita: a cobrança real (Mercado Pago de produção) aguarda o CNPJ da TrioVia, em constituição. Mock de pagamento é mock — nunca foi apresentado como cobrança real.

- Check-in → folio aberto → consumo/cozinha → extrato → acerto → settled.
- Desfazer exclusão/cancelamento em 30 s, com evento compensatório auditado.

![Extrato itemizado da conta da estadia — tela real do tablet.](assets/folio-extrato.png)
*Extrato itemizado da conta da estadia — tela real do tablet.*

> **Gate declarado: CNPJ → Mercado Pago produção → cobrança validada em campo.**


## 10 · GOVERNANÇA — CLPI, LGPD e a norma virando relatório

Nenhum ponto aparece sem a comunidade aprovar: locais levantados em campo entram como pendentes e só ficam públicos com aprovação da associação — como a ASCOFAGAITA. Residências podem ser vetadas. O turista é uma quantidade, não um cadastro: código temporário, sem nome, CPF, telefone ou e-mail (LGPD, Lei 13.709/2018); em pousadas e restaurantes, a reserva pode ser anônima. O painel público mostra só números agregados e pontos aprovados, em formato aberto (LAI, Lei 12.527/2011), e a série medida em campo é o insumo que falta ao estudo de capacidade de carga do Plano de Manejo (SNUC, Lei 9.985/2000).

A norma já exige o que o papel não entrega — e o desenho é o relatório sair do mesmo registro da entrada, sem planilha paralela: envio diário à SEDEMATUR (Decreto Mateiros 131/2019, art. 5º — fila offline pronta, recibo diário a fazer); prestação mensal do voucher (Lei Mateiros 154/2017, art. 2º — planejado); relatório trimestral e anual da TTS (Decreto 099/2026, arts. 12–15 — a partir de 01/01/2027 e de decisão judicial); monitoramento de impactos da visitação (Lei 15.180/2025, art. 3º, XII — painel e CSV já existem). Hoje o painel da coordenação já exporta CSV; os relatórios oficiais estão em desenvolvimento e fora do recorte do piloto proposto.

- Papéis por território e conta de serviço com menor privilégio.
- Correção sempre com motivo; nada se apaga — trilha de auditoria completa.

![Cadastro de local: entra pendente até a aprovação da comunidade.](assets/g-01-novo-local.png)
*Cadastro de local: entra pendente até a aprovação da comunidade.*

> **Fonte: triovia.org/jalapao §03 e §06.**


## 11 · EVIDÊNCIA — O que já foi testado, com data e fonte

Em 06/09/2026, no atrativo Beija-Flor, o teste de campo registrou 16 grupos e 145 visitantes sem conectividade — evidência TRL 6: protótipo demonstrado em ambiente relevante. Não é piloto contratado nem operação comercial, e o piloto em campo ainda não começou: por isso não publicamos números de visitação como se fossem operação.

A bancada confirma o resto: 2 tablets reais no teste de portaria e água em ambiente de testes (12/12/2026), 34 páginas públicas de atrativos no ar (12/12/2026), sincronização a cada 30 s quando há sinal, 4/4 serviços respondendo na verificação de produção (19/11/2026). A previsão de fila por IA segue em pesquisa e depende de mais séries de dados — não é vendida como pronta.

- Beija-Flor, 06/09/2026: 16 grupos · 145 visitantes · offline · TRL 6.
- Tablets dos postos com heartbeat: sem notícia há mais de 30 min, o tablet aparece no topo do painel.

![Painel “Tablets dos postos”: 2 tablets em dia, versão e último envio.](assets/tablets-postos.jpg)
*Painel “Tablets dos postos”: 2 tablets em dia, versão e último envio.*

> **Fontes: NERUDS boletim 04 (campo) · triovia.org/jalapao §04.**


## 12 · LIMITES HONESTOS — O que não temos — dito antes de você perguntar

Não temos piloto contratado, cliente citável nem receita. Não temos cobrança real: o pagamento validado até aqui é mock/staging, e mock ≠ Mercado Pago. Não temos capacidade de carga por atrativo nem indicador de pressão fechado — temos o instrumento para medir, não a medida. O telão não é offline-first. A previsão por IA é pesquisa.

Falhas reais esperadas, nomeadas: erro humano no portão, operador ausente, bateria, conectividade pior que o previsto, dois tablets no mesmo atrativo gerando duplicidade a validar. O caminho crítico é humano e operacional, não de código: CNPJ da TrioVia → Mercado Pago de produção → cobrança validada em campo; LGPD em rascunho a fechar; validação em tablet real no roteiro de campo; adesão bottom-up dos primeiros atrativos.

- Quem investe ou cita este projeto deve fazê-lo pelo que ele é: TRL 6 com evidência de campo e gates declarados.

![Histórico do dia e sincronização (dados de demonstração).](assets/g-02-historico-hoje.png)
*Histórico do dia e sincronização (dados de demonstração).*

> **Limite honesto é parte do produto: é o que separa evidência de marketing.**


## 13 · PESQUISA — Literatura como abstração — citação não é endosso

O projeto é pesquisa aplicada do NERUDS/UFT, com apoio da FAPT e da SEPLAN, de abril de 2025 a março de 2027; os boletins técnicos 01–05 registram cada etapa — do gerenciamento de fluxo com IA à linha do tempo legal do voucher, da revisão internacional ao teste de campo e ao roteiro do Monitor V2 com transparência ativa. A equipe: Cleiton Silva Ferreira Milagres (coordenação geral), Poliana Oliveira Cardoso e Renata Rauta Petarly (pesquisa/extensão), Rafael Luciano da Silva, Pedro Augusto Miranda Borges e Lynda Carvalho Lopes (discentes).

Mapeamos 335 entradas da literatura por epic, com ressalvas de transferência para território offline, e registramos o que abstraímos, o que descartamos e por quê — limiares por ator, fallback humano, partilha antes de big data, privacidade por desenho. Citar um autor não é ser endossado por ele: a pergunta que fazemos a cada autor citado é onde forçamos o modelo além do que ele sustenta.

- Estudo → abstração → função no sistema → ressalva → pergunta ao autor.
- Divergência de autor citado fica registrada, não escondida.

![Escuta territorial em outro campo: conversa em mesa com mapa e documentos. Fotos enviadas por Rafael; local e pessoas não identificados nesta legenda.](assets/campo-escuta-05.jpg)
*Escuta territorial em outro campo: conversa em mesa com mapa e documentos. Fotos enviadas por Rafael; local e pessoas não identificados nesta legenda.*

> **Fonte: triovia.org/jalapao §07 (NERUDS, equipe e boletins).**


## 14 · O CONVITE — Próximos passos — e o que pedimos a você

O próximo passo não é vender licença sem campo. É adesão bottom-up dos primeiros atrativos, telão distribuído nos pontos de apoio, capacidade de carga construída com a série medida e o gate do CNPJ destravando a cobrança real. A TrioVia — três sócios operadores, engenharia própria e operação contínua — constrói e opera: “software não falha na tela; falha quando ninguém opera depois do deploy.”

A autores citados: comentem nossa leitura — correção factual, ressalva de transferência, discordância ou aplicação perdida. A investidores e gestores B2G: o convite é acompanhar a adesão e a medição, com os limites da página anterior na mesa. A atrativos, pousadas e condutores: o tablet conta, a fila anda, a conta fecha — e o território inteiro passa a enxergar onde há espaço.

- triovia.org/jalapao · jalapao.triovia.org · github.com/rafaloct/jalapao-monitor-v2
- Identidade visual: Swiss-Style Mineral Grid 2026 (triovia.org/identidade-visual).

![Escuta territorial em outro campo: roda de conversa sob árvore. Fotos enviadas por Rafael; local e pessoas não identificados nesta legenda.](assets/campo-escuta-09.jpg)
*Escuta territorial em outro campo: roda de conversa sob árvore. Fotos enviadas por Rafael; local e pessoas não identificados nesta legenda.*

> **Explore mais o Jalapão. Saiba onde tem espaço agora.**


## GALERIA · CAMPO E ESCUTA TERRITORIAL — Outro campo, a mesma escuta antes da tecnologia

Dez registros enviados por Rafael, de outro campo, substituem as fotos antes legendadas como “local a confirmar”. Eles mostram o trabalho que antecede qualquer sistema: sentar, ouvir, olhar o mapa e preencher papel com quem vive o território. Local e pessoas não são identificados nas legendas; as imagens não são apresentadas como um atrativo específico do Jalapão.


![Conversa em mesa durante escuta territorial em outro campo.](assets/campo-escuta-01.jpg)
*Conversa em mesa durante escuta territorial em outro campo.*


![Mapa e formulários sobre a mesa durante a escuta territorial.](assets/campo-escuta-02.jpg)
*Mapa e formulários sobre a mesa durante a escuta territorial.*


![Leitura de documentos e mapa em mesa de trabalho de campo.](assets/campo-escuta-03.jpg)
*Leitura de documentos e mapa em mesa de trabalho de campo.*


![Outra vista da leitura de documentos e mapa em campo.](assets/campo-escuta-04.jpg)
*Outra vista da leitura de documentos e mapa em campo.*


![Grupo reunido em mesa com mapa, em outro campo.](assets/campo-escuta-05.jpg)
*Grupo reunido em mesa com mapa, em outro campo.*


![Outra vista do grupo reunido em mesa com mapa.](assets/campo-escuta-06.jpg)
*Outra vista do grupo reunido em mesa com mapa.*


![Roda de conversa em ambiente interno durante a escuta territorial.](assets/campo-escuta-07.jpg)
*Roda de conversa em ambiente interno durante a escuta territorial.*


![Outra vista da roda de conversa em ambiente interno.](assets/campo-escuta-08.jpg)
*Outra vista da roda de conversa em ambiente interno.*


![Roda de conversa sob árvore em outro campo.](assets/campo-escuta-09.jpg)
*Roda de conversa sob árvore em outro campo.*


![Outra vista da roda de conversa em quintal, sob árvore.](assets/campo-escuta-10.jpg)
*Outra vista da roda de conversa em quintal, sob árvore.*


## Fontes / Sources

- triovia.org/jalapao — página oficial do produto (dor, trava ecológica, cotas, relatórios, evidência, governança, NERUDS).
- jalapao.triovia.org — hub público e telão da recepção (/tv).
- triovia.org/identidade-visual — Manual Oficial de Marca & Design System TrioVia 2026 (Swiss-Style Mineral Grid; #FBF9F5, #C85A17, #0B4F59, #1F7A5C, #D99B26; Space Grotesk / JetBrains Mono).
- triovia.org — tese, ciclo em 5 etapas, 6 sistemas, equipe societária.
- NERUDS/UFT, boletins técnicos 01–05 (neruds.org) — tentativas históricas e teste de campo Beija-Flor.
- Screenshots: telas reais do tablet/Hub/telão (assets do projeto e hub/public/captacao); dados de demonstração onde indicado. Fotos de campo/escuta territorial: 10 registros de outro campo enviados por Rafael em 18/12/2026, incorporados sem identificar local nem pessoas; não são apresentados como um atrativo específico do Jalapão.