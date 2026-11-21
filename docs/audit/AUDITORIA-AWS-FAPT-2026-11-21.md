Crítica Técnica e Arquitetura AWS para o Jalapão Monitor
-

# O Jalapão Monitor acerta na operação offline, mas exige arquitetura AWS auditável e camada de voucher para cumprir o marco legal

Auditoria técnica das 8 telas do protótipo v2 (app Flutter e Hub Next.js) cruzada com o Relatório Parcial do Edital FAPT/SEPLAN nº 02/2024 (UFT/NERUDS, novembro de 2026) e com a legislação vigente de Voucher Único e Taxa de Turismo Sustentável em Mateiros, São Félix do Tocantins e no Estado do Tocantins.

Veredito técnico: o protótipo atual resolve muito bem a ergonomia de campo sem internet — validada no piloto do Fervedouro Beija-Flor com 16 grupos e 145 visitantes — e já materializa a base da LGPD ao dispensar CPF na contagem. Contudo, o sistema ainda opera como um contador isolado de lotação , desacoplado das regras de poder de polícia da LC nº 003/2026 e do Decreto nº 099/2026 de Mateiros, da validação por condutor do Decreto nº 131/2019 e da separação exigida entre monitoramento público e cartografia social quilombola.
Sair do PocketBase single-node em VPS para uma arquitetura AWS serverless enxuta em São Paulo ( sa-east-1 ) custa cerca de US$ 32/mês na fase piloto, elimina gargalos de sincronização em pico de temporada e habilita validação criptográfica offline de vouchers via AWS KMS, trilha imutável de auditoria e isolamento WORM para os 21 marcos territoriais da ASCOFAGAITA.

20%
Aderência atual do protótipo às leis vigentes de voucher, isenções da TTS e validação obrigatória por condutor credenciado — o maior gargalo entre o software em campo e o marco jurídico mapeado no Anexo XII.

## A interface de campo já está madura, mas há conflitos de estado, brechas de LGPD e lacunas de modelagem

A inspeção cruzada das seis telas do aplicativo tablet ( TAB-01 ) e das duas versões do Hub territorial (desktop 1440px e mobile 390px) revela um contraste nítido: o desenho operacional para sol forte, ciclos de 20 minutos e alertas de saída está pronto para uso real, enquanto a camada de integridade de dados e governança apresenta cinco falhas estruturais que impedem uso oficial por prefeituras e pelo Naturatins.

Prontidão do campo offline (85%) contrasta com o atraso na camada de voucher/TTS (20%) e IA (15%)

0%
25%
50%
75%
100%
Grau de atendimento observado nas 8 telas e no Anexo XII

width = 360 * 0.85 = 306 -->
Operação offline em campo

85%

width = 270 -->
Privacidade e LGPD básica

75%

width = 216 -->
Governança comunitária CLPI

60%

width = 126 -->
Prontidão de escala AWS

35%

width = 72 -->
Leis de voucher e TTS

20%

width = 54 -->
Camada preditiva de IA

15%

Avaliação qualitativa estruturada a partir das 8 telas do Jalapão Monitor v2 e dos requisitos R1–R7 do Edital FAPT/SEPLAN nº 02/2024 (Anexo XII, nov./2026).

### Cinco críticas diretas às telas atuais

Conflito de capacidade de carga entre app e Hub: a Cachoeira do Formiga aparece com limite de 25 banhistas no tablet ( 14/25 ) e de 100 pessoas no Hub desktop ( 76/100 ). O Fervedouro Buritis exibe 10/10 no seletor e no painel gestor, mas 9/10 na tela de operação. Sem uma tabela normativa única sincronizada, o dado perde validade fiscal e científica.
- Risco de exposição indireta na LGPD: embora o sistema não peça CPF, o campo de identificação exibe nomes como "Família Veredas", "Família Cerrado" e "Casal Mangaba". Em operação real, operadores digitam sobrenomes verdadeiros, criando dado pessoal identificável sem necessidade (violando a minimização do Art. 6º, III da LGPD e do Decreto nº 099/2026).
- Schema incompleto para o território real: o seletor lista apenas fervedouro, cachoeira, restaurante e loja. Falta o tipo praia_fluvial (exigido pelas três prainhas mapeadas com a ASCOFAGAITA) e barreira_controle (postos da TTS previstos no Decreto nº 099/2026).
- Ajuste manual sem trilha de auditoria: o controle "segure p/ ajustar" na contagem da água permite alterar a lotação sem justificativa nem log imutável, enfraquecendo a prova administrativa do poder de polícia e sujando o futuro baseline dos modelos Random Forest / XGBoost.
- Redirecionamento espacial sem trava ecológica: o alerta do Hub sugerindo "Redirecionar para Fervedouro Macaúbas (40%)" considera apenas lotação instantânea, ignorando distância em estrada de areia 4x4, cota diária máxima e aprovação comunitária — o risco exato de concentração algorítmica alertado no Anexo XII.

### Quatro acertos que devem ser preservados na AWS

- Ergonomia de alto contraste e fluxo em dois passos: a separação "1. Fila de Espera" e "2. Na Água" com cronômetro vencido ( +3:15 CHAMAR SAÍDA ) e botões rápidos ( 1, 2, 4, 10 ) reduz erros sob sol intenso e provou eficácia no piloto de 06/09/2026.
- Tratamento de grupos sem check-out: o alerta de permanência superior a 4h com botão "Encerrar (estimado)" na tela de reservas impede que "grupos zumbis" distorçam a ocupação real do território.
- Funil de consentimento em código: a aba PENDENTES (1) no Painel do Gestor já cria a base técnica do CLPI ( pending -> active ), impedindo publicação automática de pontos comunitários sem aval prévio.
- Visibilidade explícita do sincronismo pendente: o indicador 1 pend. no topo e o selo Sync: Pendente no tablet no histórico dão confiança ao operador em zonas sem sinal celular e facilitam o envio diário previsto no Decreto nº 131/2019.

## As leis de voucher e TTS de Mateiros já autorizam o app offline, mas exigem papéis legais e controle de isenções

O achado mais relevante do Anexo XII muda o posicionamento do software: a Taxa de Turismo Sustentável de Mateiros não está suspensa — foi reinstituída em 4 de setembro de 2026 sob fundamento de poder de polícia administrativa (LC nº 003/2026 e Decreto nº 099/2026), e o controle por aplicativo offline operado por guias já existe desde o Decreto nº 131/2019. A matriz abaixo traduz cada norma mapeada em requisito concreto de engenharia.

| Norma vigente (Anexo XII)
| Exigência legal para o sistema
| Status no protótipo
| Oportunidade de evolução na AWS

| Mateiros — Lei nº 154/2017 e Decreto nº 131/2019
| Voucher Único obrigatório; validação exclusiva por guias/condutores via app Android/iOS offline; envio diário de dados à SEDEMATUR.
| PARCIAL (SÓ OFFLINE)
| Adicionar leitura de QR Code de voucher offline (validado por chave pública AWS KMS) e gerar recibo diário assinado em lote para a SEDEMATUR.

| Mateiros — LC nº 003/2026 e Decreto nº 099/2026
| TTS por poder de polícia; bilhetes físicos/digitais; distinção entre agente arrecadador (sem poder de polícia) e fiscal; lista pública de áreas controladas; isenções (morador, <10, 65+, PcD, servidor); LGPD expressa.
| AUSENTE
| Criar RBAC no Amazon Cognito separando papéis; incluir contador anonimizado de isenções no check-in; publicar no Hub a lista oficial de áreas controladas; trocar nome de família por código efêmero (G-014).

| Mateiros — Lei nº 174/2019 e PEJ — IN Naturatins nº 010/2023
| Obrigatoriedade de Condutor Ambiental Local ou Guia Cadastur nos atrativos naturais, Dunas e Serra do Espírito Santo; agendamento e voucher digital.
| AUSENTE
| Vincular cada grupo em entrada ao identificador de credenciamento do condutor (Cadastur/AJCA) sem expor dados pessoais do turista no painel público.

| Tocantins — INC nº 03/2021 e IN Sectur-TO nº 001/2022
| Capacidade de carga diária oficial (200/dia Dunas, Cachoeira da Velha e Prainha; 100/dia Serra do Espírito Santo) e Voucher Digital estadual.
| DIVERGENTE
| Centralizar capacidade instantânea e diária em tabela normativa versionada no banco AWS e expor webhook/API compatível com o Voucher Digital da Sectur-TO.

| Regional — São Félix (sem taxa), Dianópolis (Lei nº 1.558/2023), Lizarda (Dec. 025–027/2026) e COMURJA
| Assimetria regulatória entre municípios; exigência de estudo de capacidade de carga (Dianópolis) e governança consorciada.
| MONOMUNICÍPIO
| Adotar arquitetura multi-tenant por município (tenant_id): Mateiros opera com TTS + Voucher, enquanto São Félix roda em modo "monitoramento participativo sem taxa", pronto para futura adesão ao COMURJA.

| CLPI e Cartografia Social (ASCOFAGAITA / Povoado do Prata)
| Soberania comunitária sobre o que vai ao mapa público, bloqueio de residências privadas e isolamento de dados fundiários (FCP/INCRA).
| EM BASE (PENDENTES)
| Exigir assinatura da associação comunitária no fluxo pending -> active e segregar o GeoJSON comunitário e TCLEs em bucket S3 WORM com criptografia KMS dedicada.

Misturar restaurante privado, fiscalização tributária municipal e cartografia social quilombola no mesmo banco single-node é o caminho mais curto para repetir a rejeição das tentativas de 2018, 2021 e junho de 2026.
Princípio de separação de domínios derivado do histórico decenal do Anexo XII

## Migrar do PocketBase em VPS para AWS serverless desacopla o campo offline da auditoria pública e da cartografia social

Hoje o sistema roda em PocketBase (SQLite embarcado) via Dokploy em VPS compartilhada, com o Hub puxando atualizações a cada 30 segundos. Essa topologia foi excelente para validar o protótipo em um fervedouro, mas carrega três fragilidades para o ordenamento territorial real: contenção de escrita no SQLite quando dezenas de tablets descarregam rajadas offline ao recuperar sinal Starlink/Wi-Fi em férias de julho ( 53.966+ visitantes/ano no PEJ), ausência de trilha imutável (WORM) para auditar ajustes manuais e coabitação de dados públicos com arquivos sensíveis comunitários no mesmo volume ( pb_data ).

Arquitetura AWS em quatro camadas separa telemetria pública de visitação do cofre WORM da cartografia social

Topologia recomendada na região AWS sa-east-1 (São Paulo): 1) Campo offline (Flutter + SQLite local + validação QR via chave pública KMS); 2) Ingestão idempotente (API Gateway + SQS + Lambda); 3) Persistência segregada (banco operacional append-only vs. S3 Object Lock para ASCOFAGAITA + EventBridge executando monitor_delta.py); 4) Hub Next.js via CloudFront com RBAC multiator no Cognito.

O grande diferencial técnico na AWS para atender simultaneamente o Decreto nº 131/2019 e o Decreto nº 099/2026 é a validação offline por assinatura assimétrica (ECDSA/Ed25519 via AWS KMS) . Em vez de o tablet consultar a internet a cada turista na barreira do Rio Formiga ou no Fervedouro Buritis, o emissor do voucher (prefeitura ou portal estadual) assina um token compacto em QR Code contendo apenas município, validade (até 8 dias), número de visitantes e categoria de isenção — sem CPF. O app Flutter verifica a assinatura localmente com a chave pública embutida e enfileira o evento de uso em um outbox local idempotente (UUID por evento), descarregado em lote para o Amazon SQS assim que houver conectividade, substituindo o polling contínuo de 30 segundos.

| Camada do sistema
| Stack atual (VPS/Dokploy)
| Arquitetura alvo AWS (sa-east-1)
| Ganho direto para o projeto Jalapão

| Ingestão e Sync Offline
| PocketBase REST direto + polling 30s
| API Gateway (HTTP API) + SQS FIFO + Lambda
| Absorve rajadas de sincronização de 50+ tablets sem travar escrita; garante idempotência e recibo diário para SEDEMATUR.

| Validação de Voucher/TTS
| Inexistente no protótipo
| AWS KMS (chave assimétrica ECDSA) + QR offline no Flutter
| Valida bilhetes físicos/digitais e isenções do Dec. 099/2026 sem 4G, com zero coleta de CPF ou nome no atrativo.

| Dados Operacionais e Geo
| SQLite único (pb_data)
| DynamoDB On-Demand (Fase 1A) ou RDS PostgreSQL + PostGIS (Fase 1B)
| Trilha append-only imutável para ajustes manuais; PostGIS habilita cruzamento nativo com limites do PEJ, CAR e APP de veredas.

| Cartografia Social e Ética
| Mesmo ecossistema / arquivos locais
| S3 segregado com Object Lock (WORM) + SSE-KMS
| Isola pontos_mapa_falado.geojson, áudios e TCLEs da camada pública; dá lastro probatório para FCP e INCRA.

| Identidade e Governança
| Login simples (Coord. Campo)
| Amazon Cognito (grupos RBAC + MFA para gestores)
| Separa poder de polícia (SEDEMATUR/Naturatins), agente arrecadador, condutor Cadastur, operador e veto comunitário (ASCOFAGAITA).

| Vigilância Normativa
| Script local / cron em VPS (monitor_delta.py)
| EventBridge Scheduler + Lambda Python + S3 versionado + SNS
| Roda semanalmente quase de graça (< US$ 1/mês) e alerta no Hub se Mateiros ou São Félix publicarem novo decreto no Diário Oficial.

| Hub Web e IA Preditiva
| Next.js em container Dokploy; sem IA
| Amplify / CloudFront + S3 Parquet + Athena + Lambda Container (XGBoost)
| Latência baixa no Tocantins; relatórios automáticos para o Mapa do Turismo (MTur) e previsões D+1/D+7 em lote sem pagar GPU 24/7.

## A migração cabe no edital de R$ 50 mil: a Fase 1 serverless custa cerca de US$ 32/mês em São Paulo

Um erro frequente ao levar projetos universitários para a AWS é provisionar clusters ECS/EKS, bancos RDS Multi-AZ e endpoints SageMaker ligados 24 horas — o que rapidamente ultrapassa US$ 300/mês e inviabiliza a sustentabilidade pós-edital. Como o fluxo do Jalapão é altamente sazonal e ocorre em horário comercial (08h–18h BRT), uma arquitetura orientada a eventos e sob demanda mantém o custo mensal comparável ao de uma VPS, mas com segurança, residência de dados no Brasil (LGPD/Lei nº 14.129/2021) e auditabilidade institucional.

Fase 1A serverless (US$ 32/mês) entrega governança AWS por metade do custo do PostGIS gerenciado

-

2.3px per USD) -->
$0
$50
$100
$150
Estimativa de custo mensal de infraestrutura (US$/mês, região sa-east-1)

41.4px -->
Atual: VPS Dokploy + PocketBase

~$18/mês

73.6px -->
AWS Fase 1A: Serverless (Piloto)

~$32/mês (Recomendada)

142.6px -->
AWS Fase 1B: + RDS PostGIS

~$62/mês

310.5px -->
AWS Fase 2: COMURJA + IA Batch

~$135/mês

Estimativas referenciais de operação contínua em sa-east-1 (nov./2026) assumindo até 15 mil visitantes/mês em alta temporada na Fase 1 e 9 municípios consorciados (COMURJA) com Athena e treinamento mensal de modelos tabulares em lote na Fase 2. Não inclui a instância EC2 já dedicada a CI/CD e loops autônomos de desenvolvimento.

### Regra de ouro para a EC2 de desenvolvimento

A instância EC2 usada para loops autônomos de engenharia e runner de CI/CD deve permanecer estritamente isolada como ambiente de build e homologação. Hospedar o banco de produção territorial dentro da mesma EC2 de desenvolvimento compromete a separação de segurança exigida pela LGPD e expõe o monitoramento oficial a quedas durante compilações.

### Separação comercial para sustentabilidade financeira

O relatório aponta interesse de proprietários locais (como restaurantes e atrativos) em módulos de reservas e controle de caixa. Na AWS, esse módulo pode operar como um serviço comercial desacoplado (SaaS opcional) que ajuda a custear a nuvem após o término da bolsa FAPT em março de 2027, sem misturar faturamento privado com o painel público de ordenamento ambiental.

## Roadmap de oportunidades até março de 2027 e escala intermunicipal

Sequenciamento pragmático para fechar as metas remanescentes do Edital FAPT/SEPLAN nº 02/2024 (coleta GPS em Mateiros, campo no Povoado do Prata em São Félix e consolidação do baseline de IA) já sobre infraestrutura AWS auditável.

### Horizonte 1 · Nov–Dez/2026

Saneamento de dados e fundação AWS

Adicionar tipos praia_fluvial e barreira_controle no schema e unificar a tabela de capacidade de carga (eliminando divergência 25 vs. 100 na Formiga).
- Trocar rótulos livres de grupos por códigos efêmeros ( G-001 ) e tornar todo ajuste manual um evento auditável com motivo obrigatório.
- Subir monitor_delta.py no EventBridge + Lambda e criar o bucket S3 Object Lock para os 21 marcos e TCLEs da ASCOFAGAITA.

### Horizonte 2 · Jan–Fev/2027

Voucher offline, RBAC e campo São Félix

- Implantar Amazon Cognito com 6 papéis e regra de aprovação comunitária obrigatória no pending -> active (ASCOFAGAITA e Povoado do Prata).
- Lançar validação offline de QR Voucher/TTS via AWS KMS, registro de condutor Cadastur/AJCA e contagem anonimizada de isenções do Decreto nº 099/2026.
- Ativar tenant_id de São Félix do Tocantins em modo "monitoramento participativo sem taxa" durante o DRP do Povoado do Prata.

### Horizonte 3 · Mar/2027+

COMURJA, MTur e IA com trava ética

- Ativar S3 Parquet + Athena para exportar automaticamente séries anuais compatíveis com a manutenção dos municípios no Mapa do Turismo Brasileiro (MTur).
- Treinar modelos Random Forest / XGBoost em lote (Lambda Container) após acumular baseline real, com trava ética que proíbe redirecionar fluxo para atrativos acima de 80% da cota diária ou sem status active .
- Desacoplar o módulo de reservas/caixa de restaurantes como camada privada opcional para sustentabilidade financeira pós-edital.

## Referências normativas e documentais

- UFT / NERUDS — Edital FAPT/SEPLAN nº 02/2024 (REDE DESER): Relatório Técnico-Científico Parcial (ANEXO XII), projeto O uso da inteligência artificial e os desafios no gerenciamento do fluxo de visitantes em áreas de interesse turístico no Jalapão , Palmas/TO, 04 nov. 2026 (documento anexado pelo usuário).
- Mateiros (TO): Lei Municipal nº 154/2017 (Voucher Único obrigatório, Ed. 0055); Lei Municipal nº 174/2019 (obrigatoriedade de condutor ambiental local/guia); Decreto Municipal nº 131/2019 (app offline de controle de fluxo validado por guias e envio diário à SEDEMATUR, Ed. 0211); Lei Complementar nº 003/2026 e Decreto Municipal nº 099/2026 (reinstituição da TTS por poder de polícia, agentes arrecadadores, isenções e cláusula LGPD, Ed. 0952 e 0956 — verificados via API Barco Digital de Mateiros, conforme Anexo XII).
- Estado do Tocantins: Lei Estadual nº 1.203/2001 (criação do PEJ); INC nº 03/2021 (Naturatins/Adetuc — capacidade de carga diária por atrativo); IN Sectur-TO nº 001/2022 (Voucher Digital do Jalapão); IN Naturatins nº 010/2023 (agendamento, voucher digital e obrigatoriedade de condutor nas Dunas e Serra do Espírito Santo).
- Macrorregião do Jalapão e COMURJA: Lei Municipal nº 1.558/2023 de Dianópolis (Voucher Único e estudo de capacidade de carga); Decretos nº 025–027/2026 de Lizarda; Leis nº 294/2021 e nº 349/2026 de São Félix do Tocantins; Decreto nº 068/2026 de Aurora do Tocantins (assento setorial no COMTUR).
- Legislação Federal aplicável: Lei nº 9.985/2000 (SNUC); Lei nº 12.651/2012 (APPs de veredas e nascentes); Lei nº 13.709/2018 (LGPD, arts. 6º e 11); Lei nº 14.129/2021 (Governo Digital); Lei nº 15.180/2025 (Política Nacional de Incentivo à Visitação a UCs); consulta legislativa registrada no Anexo XII junto à API de Dados Abertos do Senado Federal .
