# Cenários de contagem — saturação das situações reais de campo

Status: **proposta para decisão do coordenador** (2026-12-12).
Testes executáveis: `hub/tests/cenarios-contagem.test.ts` (cenário suportado = teste
normal; lacuna = teste `todo` com o código G… — roda, não derruba o CI, e passa a
valer quando a lacuna for resolvida).

## 1. O problema

O sistema conta **um número por local**. A realidade do Jalapão tem dois níveis que
não são a mesma coisa:

- **Pressão sobre o recurso natural** — quantas pessoas estão *na água do fervedouro*,
  *na cachoeira*, *na duna*. É o indicador do Plano de Manejo.
- **Ocupação da propriedade/complexo** — quantas pessoas estão *dentro do
  estabelecimento* (hóspedes, day use, restaurante, quem espera na fila).

Num fervedouro isolado os dois quase coincidem. Num complexo com pousada, restaurante
e fervedouro (ex.: Bela Vista, Jatobá, Formiga Ecolodge + Poço Encantado), a mesma
pessoa pode aparecer em três locais ao mesmo tempo, e os totais do território somam
três vezes.

## 2. Eixos que geram os cenários

| Eixo | Valores possíveis no campo |
|---|---|
| A. Composição | atrativo isolado · atrativo + restaurante · atrativo + pousada · complexo all-inclusive · vários atrativos na mesma propriedade (Fervedouro + Prainha Mumbuca) · comunidade (gestão coletiva, CLPI) · área pública com controle de acesso (Dunas, Serra — Naturatins) · atrativo sem operador (passarela da Cachoeira da Velha, prainhas públicas) |
| B. Perfil do visitante | day use independente · grupo de agência com condutor · hóspede · morador/comunitário · condutor/guia · trabalhador · criança/isento · fiscalização/pesquisa |
| C. Eventos | chegada → fila → uso → saída · usa o recurso duas vezes · sai para almoçar e volta · grupo se divide · grupos se juntam · troca de unidade dentro do complexo · pernoite (atravessa a meia-noite) · saída não registrada (encerramento estimado) · correção/registro retroativo |
| D. Tempo | ciclo de 20 min · janela exclusiva de hóspedes (ex.: 18h–8h) · horário de funcionamento · noturno · sazonalidade (cheia fecha atrativo) |
| E. Capacidade | física simultânea por unidade (água: 10) · da propriedade (leitos, lugares, estacionamento) · cota normativa diária · por turno · por condutor · fechamento temporário (chuva, manutenção, lotação) |
| F. Operação | 1 tablet no portão + 1 na água (dois pontos de contagem) · vários tablets no mesmo local · offline · troca de operador · tablet no local errado · fuso do aparelho |
| G. Cobrança | inclusa na diária · day use pago · pacote de agência · isento — **independente da contagem** e nunca condição de entrada |

## 3. Matriz: cenário × suporte atual

| # | Cenário | Situação hoje | Evidência |
|---|---|---|---|
| A1 | Atrativo isolado, entrada/saída | **Suportado** | teste A1 (agora, hoje, conservação) |
| B1 | Fervedouro fila → água → concluído | **Suportado** | teste B1 |
| B2 | Espelho do fervedouro não dobra a contagem | **Corrigido (PR #195)** | teste B1 "espelho" |
| B3 | Grupo retirado da fila não conta | **Suportado** | teste B1 "removido" |
| C1 | Hóspede no local; reserva cancelada não conta | **Suportado** | teste C1 |
| D1 | Noite exclusiva de hóspedes | **Parcial** | existe `guestExclusiveMode`, mas é configuração do tablet, não do local, e não registra o perfil do visitante |
| F1 | Horário gravado em UTC | **Corrigido (PR #195)** | `test/models/utc_serialization_test.dart` |
| F2 | Saída esquecida | **Parcial** | encerramento estimado existe; política não distingue pernoite (pousada) de day use |
| G1 | Hóspede na água conta 2× no território | **Lacuna** | teste `todo` G1 |
| G2 | Portaria do complexo + água somam a mesma pessoa | **Lacuna** | teste `todo` G2 |
| G3 | Perfil do visitante (day use, hóspede, agência, morador, condutor) | **Lacuna** | não há campo; só `pax` e origem |
| G4 | Reentrada: visitantes únicos × usos do recurso | **Lacuna** | teste `todo` G4 |
| G5 | Pernoite / política de encerramento por tipo | **Lacuna** | encerramento estimado é igual para todos |
| G6 | Capacidade por unidade e por propriedade | **Lacuna** | só `capacity_total` + norma por local |
| G7 | Grupo dividido entre unidades | **Lacuna** | teste `todo` G7 |
| G8 | Área pública contada na barreira (Naturatins) e atribuída ao atrativo | **Lacuna** | `barreira_controle` existe, sem vínculo com Dunas/Serra |
| G9 | Atrativo fechado/pausado declarado pelo operador | **A verificar** | o mapa tem `operatingState`; confirmar o fluxo no app |
| G10 | Cadastro: duplicatas, coordenadas genéricas, dono "a confirmar" | **Lacuna de dados** | Beija-Flor duplicado; 20 locais com coordenada aproximada |

## 4. Modelo proposto (mínimo que fecha as lacunas)

1. **Complexo (propriedade)** — coleção `complexes` ou campo `complex_id` em `places`,
   com o papel de cada local no complexo: `portaria`, `unidade_de_uso` (água,
   cachoeira), `hospedagem`, `alimentacao`. Locais isolados não precisam de complexo.
2. **Modo de contagem por local** (`counting_mode`): `ciclo_fila` (fervedouro),
   `entrada_saida` (cachoeira, praia), `reserva` (pousada, restaurante), `passagem`
   (barreira), `amostragem` (atrativo sem operador). Hoje isso é inferido do `type`.
3. **Grupo do dia** (`day_group_id`) — o mesmo grupo mantém o id ao reentrar, ao
   trocar de unidade no complexo e ao se dividir (com `pax` por parte). Resolve G2,
   G4 e G7 sem pedir ao operador nada além do código G-### que ele já usa.
4. **Perfil** (`audience`) por chegada: `day_use | hospede | agencia | morador |
   servico`, com padrão por local para não aumentar toques no tablet.
5. **Regras de acesso do local no servidor** (`access_rules`): janelas por perfil
   (ex.: 18h–8h só hóspede), substituindo o `guestExclusiveMode` local do tablet.
6. **Indicadores com definição única** (documento + funções puras com teste):
   - *Pressão no recurso* = pessoas nas unidades de uso (por unidade).
   - *Pessoas agora no território* = pessoas distintas por complexo (não a soma das unidades).
   - *Visitantes do dia* = grupos-do-dia distintos × pax; *usos* = entradas no recurso.
7. **Encerramento estimado por modo**: pousada não fecha à meia-noite; day use sim.

## 5. Decisões necessárias do coordenador

1. Confirmar que o indicador oficial do Plano de Manejo é a **pressão no recurso** e que o total do território conta **pessoas distintas**.
2. Quais complexos existem de fato (lista de propriedades e suas unidades) — o cadastro hoje não tem dono nem vínculo.
3. Perfis de visitante: os cinco propostos bastam? Qual o padrão por tipo de local?
4. Em complexo com portaria, quem conta: só a portaria, só a água, ou os dois com o mesmo grupo-do-dia?
5. Atrativos sem operador: amostragem (contagem em horários fixos) ou só contagem na barreira?

## 6. Ordem de implementação sugerida

1. Indicadores com definição única + testes (sem mudar o app).
2. `complex_id` + papel no cadastro (gestor) e totais por complexo no Hub (fecha G1).
3. Grupo-do-dia no app (fecha G2, G4, G7) — mudança de modelo Hive/PocketBase com migração.
4. Perfil e regras de acesso no servidor (G3, D1).
5. Política de encerramento por modo (G5) e capacidade por unidade/propriedade (G6).
