# Jalapão Monitor — autores/investidores (PT)

> Prints reais (assets locais; telão de hub/public/captacao/11_telao_recortado.webp). Identidade TrioVia. Sem tração inventada.


## Jalapão Monitor

`TRIOVIA · AUTORES & INVESTIDORES`
- Gestão de fluxo turístico e ordenamento territorial em território remoto do Cerrado brasileiro.
- Para autores citados e investidores: o que construímos, a evidência de campo — e o que ainda NÃO sabemos.
- Sem piloto contratado, sem cliente citável, sem receita. Mock/staging ≠ operação comercial.

`triovia.org/jalapao · github.com/rafaloct/jalapao-monitor-v2`


![Painel territorial web (captura 13/12/2026, triovia.org/jalapao)](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Painel territorial web (captura 13/12/2026, triovia.org/jalapao)*


## Cerrado, veredas e fervedouros

`TERRITÓRIO`
- Cerrado: savana tropical, hotspot de biodiversidade, “caixa d'água” do Brasil.
- Veredas: faixas úmidas com buritis, solo frágil ao pisoteio. Fervedouro: nascente cristalina sobre areia fina — poucos banhistas por vez, ciclos curtos.
- O atrativo é, ao mesmo tempo, ecossistema frágil e meio de vida local. Capacidade pequena não é detalhe: é o problema.

`nascente → vereda/buriti → fervedouro (capacidade pequena) → fila de grupos`


![Grupo na água: fila, cronômetro e ocupação](https://triovia.org/jalapao/assets/op-12-grupo-na-agua.png)
*Grupo na água: fila, cronômetro e ocupação*


## Parque Estadual do Jalapão em números

`TERRITÓRIO · NERUDS`
- PEJ: 158.970 ha, gestão Naturatins. Entorno: estradas de terra, 4x4, comunidades tradicionais/quilombolas, pousadas familiares, condutores locais.
- 53.966 visitantes em 2023 (NERUDS) — demanda real sobre atrativos de capacidade pequena e conectividade ruim.
- Lacuna aberta: capacidade de carga por atrativo ainda não está estabelecida — sem ela, cota é chute.

`PEJ 158970 ha · Naturatins · 53966 visitantes (2023)`


![Painel territorial do gestor](https://triovia.org/jalapao/assets/x-08-gestor-territorio.png)
*Painel territorial do gestor*


## Duas décadas de tentativas — e por que falharam

`NERUDS BOLETINS 01–05`
- 2018: voucher em papel — resistência dos operadores; controle manual não escala nem gera série histórica.
- Decreto 131/2019: previu sistema offline — não implantado. A norma reconheceu o problema; a entrega não veio.
- 2021: PPP cancelada. 2026: TTS (taxa) com liminar e depois reinstituída — instrumento fiscal sem contagem de fluxo continua cego.

`papel (2018) → decreto offline não implantado (2019) → PPP cancelada (2021) → TTS liminar/reinstituída (2026)`


## Fragmentação: ninguém vê o território inteiro

`NERUDS BOLETINS 01–05`
- Cada atrativo, pousada e condutor enxerga só o próprio portão. Uns lotam, outros esvaziam, ninguém redireciona com dado.
- Sem contagem na entrada não há fila justa, previsão de espera, nem evidência para política pública (B2G).
- Literatura pressupõe sensores/Wi-Fi/bilhetagem. Aqui: operador + tablet, sem internet, grupos de 4x4. Quanto da literatura sobrevive à transferência?

![Fila com posição, tempo aguardando e previsão](https://triovia.org/jalapao/assets/op-09-fila-3grupos.png)
*Fila com posição, tempo aguardando e previsão*


## Beija-Flor, 06/09/2026: offline funciona

`EVIDÊNCIA DE CAMPO · NERUDS`
- Teste de campo no atrativo Beija-Flor: 16 grupos, 145 visitantes registrados sem conectividade.
- Evidência TRL 6: protótipo demonstrado em ambiente relevante — não é piloto contratado nem operação comercial.
- É a prova mínima que faltava às tentativas anteriores: contar na entrada, offline, com operador local.

`06/09/2026 · 16 grupos · 145 visitantes · offline · TRL 6`


![Registros do dia com filtros (demonstração)](https://triovia.org/jalapao/assets/op-20-registros.png)
*Registros do dia com filtros (demonstração)*


## Ferramenta em uma página

`SISTEMA`
- Tablet offline-first conta entrada/saída, fila e reservas — a conectividade ruim é premissa de desenho, não exceção.
- PocketBase sincroniza quando há sinal: outbox, idempotência, sync-down entre tablets, “sincronizado às HH:MM”.
- Hub web: ocupação, pressão territorial, exportação agregada. Turista sem app: QR da fila e /conta.

`tablet (offline) → outbox → PocketBase → Hub / QR turista / telão / relatório`


![Painel territorial do gestor](https://triovia.org/jalapao/assets/x-08-gestor-territorio.png)
*Painel territorial do gestor*


## Exemplo: fervedouro, 10h

`FLUXO`
- Grupo de 8 chega de 4x4; operador registra no tablet sem internet. Fila de 3 grupos; QR no celular do grupo, sem app/cadastro.
- Espera longe da água, com posição e previsão. Timer libera a água; saída registrada; sync oportunista.
- Benefício direto ao turista: menos espera no sol, menos frustração, destino alternativo com espaço.

`chegada → fila (QR) → água (timer) → saída → próximo destino com espaço`


![QR da fila no tablet → posição no celular](https://triovia.org/jalapao/assets/op-05-qr-turista.png)
*QR da fila no tablet → posição no celular*


![Grupo na água com cronômetro](https://triovia.org/jalapao/assets/op-12-grupo-na-agua.png)
*Grupo na água com cronômetro*


## Telão territorial: 5 cenas, distribuído pelo território

`TELÃO KIOSK · /tv`
- Kiosk TV em /tv com 5 cenas (pressão, números, origem, fluxo e território) para pousadas, portões e pontos de apoio.
- Honesto: o telão NÃO é offline-first. Ele mantém o último snapshot sincronizado e exibe a idade do dado — sem inventar “tempo real” sem sinal.
- Sem PII no telão: só agregados por atrativo. T6 não é imposto a ninguém — adesão é voluntária (bottom-up).

`snapshot sincronizado → 5 cenas → decisão local (com idade do dado visível)`


![Telão kiosk /tv (hub/public/captacao/11_telao_recortado.webp)](https://triovia.org/jalapao/assets/11_telao_recortado.png)
*Telão kiosk /tv (hub/public/captacao/11_telao_recortado.webp)*


## Bottom-up: adesão do atrativo beneficia o turista

`ORDENAMENTO TERRITORIAL`
- Não impomos de cima: cada atrativo que adere passa a ser visível (ocupação, fila, alternativa próxima).
- Quem adere ganha fluxo redistribuído; o turista ganha espera previsível; o território ganha dado para ordenamento.
- Sugestão só se: aberto hoje + <80% da cota + aprovação comunitária (CLPI) + ≤60 min de 4x4. Listar ≠ recomendar.

`aberto ✓ → cota <80% ✓ → CLPI ✓ → ≤60min 4x4 ✓ → sugerir`


![Ocupação, fila e pressão diária no painel web](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Ocupação, fila e pressão diária no painel web*


## Conta da estadia (folio)

`FOLIO · ROI DO OPERADOR`
- Consumo lançado pelo operador, extrato itemizado, saldo sempre derivado, acerto total/parcial/misto. Cozinha: pedido → confirma → serve → lançamento.
- /conta/<token>: hóspede vê a conta e pede refeição, preço do servidor, sem PII.
- ROI aqui é do operador local (menos caderno, menos vazamento) — não prometemos retorno a investidor sem receita. Cobrança real aguarda CNPJ/Mercado Pago de produção.

`check-in → folio aberto → consumo/cozinha → extrato → acerto → settled`


![Contas da estadia (tablet)](https://triovia.org/jalapao/assets/folio-contas.png)
*Contas da estadia (tablet)*


![Extrato itemizado](https://triovia.org/jalapao/assets/folio-extrato.png)
*Extrato itemizado*


![Cozinha: covers e estados](https://triovia.org/jalapao/assets/folio-cozinha.png)
*Cozinha: covers e estados*


![Fechar conta: métodos e saldo](https://triovia.org/jalapao/assets/folio-fechar.png)
*Fechar conta: métodos e saldo*


## CLPI, privacidade e papéis

`GOVERNANÇA`
- Nenhum ponto público sem aprovação da comunidade (CLPI); residências podem ser vetadas.
- Turista é quantidade, não cadastro: código temporário, sem nome/CPF/telefone (LGPD). Dados públicos agregados.
- Papéis por território e conta de serviço com menor privilégio. Correção sempre com motivo; desfazer em 30 s com evento compensatório — nada se apaga.

![Cadastro de local: pendente até aprovação](https://triovia.org/jalapao/assets/g-01-novo-local.png)
*Cadastro de local: pendente até aprovação*


![Histórico do dia e sincronização (demonstração)](https://triovia.org/jalapao/assets/g-02-historico-hoje.png)
*Histórico do dia e sincronização (demonstração)*


## Literatura como abstração — citação ≠ endosso

`LITERATURA`
- 335 entradas mapeadas por epic (LITERATURE_MAP), com ressalvas de transferência para território offline.
- Treiblmaier→limiares por ator; Trihas/Cavada-Not→fallback humano; Gajdošík→partilha antes de big data; Tussyadiah→privacidade por desenho.
- Registramos o que abstraímos, descartamos e por quê. A pergunta ao autor é onde forçamos o modelo além do que ele sustenta.

`estudo → abstração → função no sistema → ressalva → pergunta ao autor`


## Evidência e limites

`LIMITES HONESTOS`
- Evidência: campo Beija-Flor TRL 6 (16 grupos/145 visitantes offline), 2 tablets reais em bancada, staging sintético, telão /tv com snapshot.
- Não temos: piloto contratado, cliente citável, receita, cobrança real, capacidade de carga por atrativo, indicador de pressão fechado.
- Falhas reais esperadas: erro humano, operador ausente, bateria, conectividade pior que o previsto.

![Evidência de bancada, não operação comercial](https://triovia.org/jalapao/assets/g-02-historico-hoje.png)
*Evidência de bancada, não operação comercial*


## Inovato e referências — só o que é fato

`ECOSSISTEMA · SEM INVENTAR`
- Inovato: consta apenas Tutor TDS em pré-incubação na Unidade Turismo Inteligente. Não afirmamos Jalapão Monitor como produto Inovato.
- Anexo 3 localizado é do Restaura Amazônia (FBDS) — NÃO é do Jalapão. Usamos só como referência rotulada de governança geoespacial.
- Pedimos a quem tiver: nome exato do Anexo 3 aplicável ao Jalapão, se existir, para corrigir a citação.

`Inovato = Tutor TDS pré-incubação · Anexo 3 = Restaura Amazônia/FBDS (referência)`


## O que pedimos a você

`CONVITE`
- Autor: comente nossa leitura — correção factual, ressalva de transferência, discordância ou aplicação perdida. Divergência fica registrada.
- Investidor/gestor B2G: o próximo passo é adesão bottom-up de atrativos + capacidade de carga — não venda de licença sem campo.
- Issue “autor citado”, PR documental ou resposta ao e-mail. Obrigado pelo texto completo.

`github.com/rafaloct/jalapao-monitor-v2 · triovia.org/jalapao`
