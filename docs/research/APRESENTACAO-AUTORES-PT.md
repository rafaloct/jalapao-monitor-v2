# Jalapão Monitor — apresentação visual aos autores (PT)

> Prints reais de triovia.org/jalapao e tablet/folio (print no PDF local; imagem: painel web). Sem tração inventada.


## Jalapão Monitor — apresentação aos autores citados
- Gestão de fluxo turístico em território remoto do Cerrado brasileiro
- Pesquisa de extensão UFT/FAPT/SEPLAN · TrioVia · repositório público
- O que construímos, onde seu estudo entra — e o que ainda NÃO sabemos. Sem piloto contratado, sem cliente citável, sem receita.

![Painel territorial web ao vivo (captura 13/12/2026, triovia.org/jalapao)](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Painel territorial web ao vivo (captura 13/12/2026, triovia.org/jalapao)*


## 1 · Cerrado, veredas e fervedouros
- Cerrado: savana tropical, hotspot de biodiversidade, 'caixa d'água' do Brasil.
- Veredas: faixas úmidas com buritis, solo frágil ao pisoteio.
- Fervedouro: nascente cristalina sobre areia fina — poucos banhistas por vez, ciclos curtos. O atrativo é ecossistema frágil e meio de vida local.

`nascente → vereda/buriti → fervedouro (capacidade pequena) → fila de grupos`


![Grupo na água: fila, cronômetro e ocupação em tempo real](https://triovia.org/jalapao/assets/op-12-grupo-na-agua.png)
*Grupo na água: fila, cronômetro e ocupação em tempo real*


## 2 · Território e regulação local
- PEJ e entorno (Tocantins): estradas de terra, 4x4, conectividade intermitente.
- Comunidades tradicionais/quilombolas, pousadas familiares, condutores locais.
- Mateiros: guia/condutor obrigatório, máx. 10 pessoas/profissional. Dunas cota 600/dia; Serra do Espírito Santo 250/dia (IN Naturatins 02/2024).

`norma vigente → cota versionada → contador → sugestão só <80% da cota`


![Cadastro de local: entra pendente até aprovação](https://triovia.org/jalapao/assets/g-01-novo-local.png)
*Cadastro de local: entra pendente até aprovação*


## 3 · O problema: lotação invisível
- Sem contagem na entrada, ninguém sabe quantos estão num fervedouro agora nem para onde redirecionar.
- Filas sem informação, uns atrativos cheios, outros vazios, nenhuma série histórica.
- Literatura pressupõe sensores/Wi-Fi/bilhetagem. Aqui: operador + tablet, sem internet, grupos de 4x4. Quanto da literatura sobrevive à transferência?

![Fila com posição, tempo aguardando e previsão](https://triovia.org/jalapao/assets/op-09-fila-3grupos.png)
*Fila com posição, tempo aguardando e previsão*


## 4 · Ferramenta em uma página
- Tablet offline-first conta entrada/saída, fila e reservas.
- PocketBase sincroniza quando há sinal (outbox, idempotência, sync-down entre tablets).
- Hub web: ocupação, pressão territorial, exportação agregada. Turista sem app: QR da fila e /conta.

`tablet (offline) → outbox → PocketBase → Hub / QR turista / relatório`


![Painel territorial do gestor](https://triovia.org/jalapao/assets/x-08-gestor-territorio.png)
*Painel territorial do gestor*


## 5 · Exemplo de fluxo — fervedouro, 10h
- Grupo de 8 chega de 4x4; operador registra no tablet sem internet.
- Fila: 3 grupos; QR no celular do grupo, sem app/cadastro, espera longe da água.
- Timer libera a água; saída registrada; sync oportunista mostra 'sincronizado às HH:MM'.

`chegada → fila (QR) → água (timer) → saída → próximo destino com espaço`


![QR da fila no tablet → posição no celular](https://triovia.org/jalapao/assets/op-05-qr-turista.png)
*QR da fila no tablet → posição no celular*


![Grupo na água com cronômetro](https://triovia.org/jalapao/assets/op-12-grupo-na-agua.png)
*Grupo na água com cronômetro*


## 6 · Exemplo — cachoeira sem fila e registros
- Cachoeiras: chegadas, vagas em tempo real e giro diário por toque.
- Correções sempre com motivo; desfazer em 30s com evento compensatório — nada se apaga.
- Fechamento do dia vira relatório/CSV com trilha de auditoria (oficial ainda em desenvolvimento).

![Contador de cachoeira](https://triovia.org/jalapao/assets/x-01-contador-cachoeira.png)
*Contador de cachoeira*


![Registros do dia com filtros](https://triovia.org/jalapao/assets/op-20-registros.png)
*Registros do dia com filtros*


## 7 · Hub e trava ecológica
- Sugestão só se: aberto hoje + <80% da cota + aprovação comunitária em território tradicional + ≤60 min de 4x4.
- Perto é estrada, não linha reta: km e minutos de 4x4 no mesmo corredor.
- Listar não é recomendar: sugestões distribuídas para não criar comboio.

`aberto ✓ → cota <80% ✓ → CLPI ✓ → ≤60min 4x4 ✓ → sugerir`


![Ocupação, fila e pressão diária no painel web](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Ocupação, fila e pressão diária no painel web*


## 8 · Folio: conta da estadia
- Consumo lançado pelo operador, extrato itemizado, saldo sempre derivado, acerto total/parcial/misto.
- Cozinha: pedido → confirma → serve → lançamento; cutoff padrão 16:00.
- /conta/<token>: hóspede vê conta e pede refeição, preço do servidor, sem PII. Mock/staging ≠ Mercado Pago real; CNPJ gate.

`check-in → folio (print no PDF local; imagem: painel web) aberto → consumo/cozinha → extrato → acerto → settled`


![Contas da estadia (tablet)](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Contas da estadia (tablet)*


![Extrato itemizado](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Extrato itemizado*


![Cozinha: covers e estados](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Cozinha: covers e estados*


![Fechar conta: métodos e saldo](https://triovia.org/jalapao/assets/g-03-painel-web-ao-vivo.png)
*Fechar conta: métodos e saldo*


## 9 · Governança, CLPI e privacidade
- Nenhum ponto público sem aprovação da comunidade (CLPI); residências podem ser vetadas.
- Turista é quantidade, não cadastro: código temporário, sem nome/CPF/telefone (LGPD).
- Dados públicos agregados; papéis por território; conta de serviço com menor privilégio.

![Histórico do dia e sincronização (dados de demonstração)](https://triovia.org/jalapao/assets/g-02-historico-hoje.png)
*Histórico do dia e sincronização (dados de demonstração)*


## 10 · Literatura como abstração
- 335 entradas; promoções mapeadas por epic em LITERATURE_MAP, com ressalvas de transferência.
- Treiblmaier→limiares por ator; Trihas/Cavada-Not→fallback humano; Gajdošík→partilha antes de big data; Tussyadiah→privacidade por desenho.
- Registramos o que abstraímos, descartamos e por quê. Citação ≠ endosso.

`estudo → abstração → função no sistema → ressalva → pergunta ao autor`


## 11 · Evidência e limites honestos
- Testado: 2 tablets reais em ambiente de testes (12/12/2026), 34 páginas públicas, sync 30s com sinal, staging sintético.
- Não: piloto contratado, cliente citável, receita, cobrança real, indicador de pressão (#9/#11 lacuna aberta).
- Falhas reais: erro humano, operador ausente, bateria. Meta mar/2027 é objetivo, não tração.

![Evidência de bancada, não operação comercial](https://triovia.org/jalapao/assets/g-02-historico-hoje.png)
*Evidência de bancada, não operação comercial*


## 12 · O que pedimos a você
- Comente nossa leitura: correção factual, ressalva de transferência, discordância ou aplicação perdida.
- Onde forçamos seu modelo além do que ele sustenta? Que dado mínimo você exigiria?
- Issue template 'autor citado', PR documental ou resposta ao e-mail. Divergência fica registrada.

`github.com/rafaloct/jalapao-monitor-v2 · triovia.org/jalapao · obrigado pelo texto completo`
