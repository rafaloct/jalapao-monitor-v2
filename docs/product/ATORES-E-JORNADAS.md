# Atores, jornadas e portas de entrada do ecossistema

Data: 14/12/2026. Base: `main` @ b919195.

Este documento parte da realidade de campo descrita em
[RELATOS-DINAMICAS-JALAPAO.md](../research/RELATOS-DINAMICAS-JALAPAO.md) e dos
papéis aprovados em [ACCESS_MATRIX.md](../security/ACCESS_MATRIX.md). Ele
responde a três perguntas para cada ator:

1. Onde ele está, com que aparelho e com que sinal?
2. O que ele precisa resolver, em poucos segundos?
3. Por qual porta ele entra hoje, e o que falta?

A regra que sai daqui é simples: **ninguém deve cair numa tela feita para outro
ator**. Hoje quem abre o endereço do Hub vê o painel da coordenação; quem
recebe o app não tem página de download; o guia não tem porta própria.

## Imersão: um dia no Jalapão

**6h40, Mateiros.** Joana, guia credenciada, sai com 2 caminhonetes e 13
turistas. Sinal Claro na cidade, zero na estrada. Antes de sair ela quer saber
quais fervedouros estão com fila e se alguma pousada ofereceu almoço para
grupo hoje. Hoje ela descobre pelo rádio e pelo WhatsApp de outros guias.

**8h50, Fervedouro do Soninho.** Seu Antônio, funcionário da família dona do
fervedouro, opera o tablet na sombra da recepção. Wi-Fi via Starlink, cai às
vezes. Chegam três grupos ao mesmo tempo. Ele precisa registrar os grupos em
segundos, ver quem está na água há quanto tempo e responder "falta muito?".
Não tem tempo de ler menu; precisa de botões grandes e de um aviso quando algo
não subiu.

**9h20, na fila do Soninho.** Marina, turista de Goiânia, pegou o papel com o
QR da senha. Ela quer saber a posição e a estimativa, e se tem outro atrativo
perto para não perder a manhã. Celular com 4G fraco: a página tem de abrir leve
e sem login.

**11h, Pousada em São Félix.** Dona Lúcia recebe reservas pelo WhatsApp, precisa
anotar o grupo, encomendar o jantar até as 16h e fechar o caixa à noite. Usa o
mesmo tablet para o fervedouro privativo dos hóspedes à noite.

**14h, Palmas (UFT).** Rafael, coordenação, acompanha ocupação, alertas de
80%/100% e os dados para o Plano de Manejo. Precisa de visão territorial,
exportação e auditoria; não precisa de botões de operação.

**15h, Associação comunitária.** Uma liderança quilombola precisa aprovar (ou
vetar) que um local da comunidade apareça no mapa público. Não opera fila.

**Todo o dia, recepção de Mateiros.** Uma TV mostra a situação dos atrativos,
sem ninguém mexendo nela.

## Matriz de atores

| Ator (papel) | Onde / aparelho / sinal | Precisa resolver | Porta hoje | Lacuna |
|---|---|---|---|---|
| Turista (`turista`) | Celular próprio; 4G fraco ou Wi-Fi do atrativo | Onde ir agora, posição na fila, o que tem perto (inclusive pousada e restaurante) | `/atrativos`, `/fila/<token>` por QR | Raiz do site leva ao painel da coordenação; sem página "comece aqui" |
| Guia / agência (`agencia_guia`) | Celular; sinal só na cidade | Situação de todos os atrativos de uma vez, ofertas do dia, consultar a senha do grupo | Nenhuma própria; usa `/atrativos` | Sem visão compacta "onde tem fila agora" nem ofertas reunidas |
| Operador de posto (`operador`) | Tablet do posto; Wi-Fi/Starlink instável | Registrar grupos, controlar tempo na água, cobrar quando ligado, imprimir senha | App Android (fervedouro, contador, reservas) | Sem página de download nem passo a passo público de instalação |
| Gestor do empreendimento (`gerente`/`gestor`) | Tablet do posto ou celular | Ligar cobrança, catálogo/diárias, fechamento do dia | Painel do Gestor dentro do app (escudo) | Só dentro do app; no Hub entra pelo mesmo painel da coordenação |
| Coordenação (`coordenador`) | Computador | Visão territorial, alertas, exportação, governança | `/` (painel) e `/pagamentos` | Funciona, mas é também o que o público vê |
| Liderança comunitária (`lideranca_comunitaria`) | Celular | Aprovar/vetar exposição pública de local da comunidade (CLPI) | Painel do app/PocketBase | Sem porta identificada no Hub |
| Telão (`display_tv`) | TV na recepção, sem pessoa | Mostrar situação ao vivo | `/tv` | Funciona; sem link a partir das outras páginas |
| Pesquisa (`pesquisador`) | Computador | Séries agregadas para o Plano de Manejo | Exportação no painel | Sem separação clara do painel operacional |

## Arquitetura de entrada proposta

```
jalapao.<domínio>/
├── /                  Portal: "Como você vai usar o Jalapão Monitor?"
│   ├── Sou turista     → /atrativos  (situação agora, perto de mim, pousadas/restaurantes no mapa)
│   │                     + "Já tenho senha da fila" → /fila
│   ├── Sou guia        → /guia        (todos os atrativos numa lista compacta + ofertas do dia + consultar senha)
│   ├── Trabalho num posto → /baixar   (app Android, instalação, primeiros passos, quem chamar)
│   ├── Gestão e coordenação → /painel (painel atual) · /pagamentos (com login)
│   └── Telão           → /tv
└── links cruzados: toda página pública tem "trocar perfil" para voltar ao portal
```

Princípios:

- **Sem login para o que é público** (turista, guia, telão). Login só onde há
  dado comercial ou operacional (`/pagamentos`, ações do gestor).
- **O portal lembra a escolha**, mas não prende: mostra "continuar como guia"
  e deixa trocar. Nada de redirecionar sozinho.
- **O app de campo continua sendo a ferramenta do posto.** O site não replica
  a operação; ele entrega o app (`/baixar`) e mostra o resultado.
- **Mesma regra de situação em todo lugar** (achado W05 da revisão de UX):
  o portal e a página do guia usam a mesma função de situação de `/atrativos`.
- **PII nunca nas portas públicas**, conforme a regra central da matriz de acesso.

## Ordem de entrega

1. Portal na raiz, painel movido para `/painel`, links cruzados — **este ciclo**.
2. `/baixar` com instruções; o link do APK vem de configuração do ambiente
   (`NEXT_PUBLIC_APP_APK_URL`), nunca fixo no código — **este ciclo**.
3. `/guia` com lista compacta e ofertas do dia, reaproveitando
   `public-attractions` e `daily-offers` — **este ciclo**.
4. App: link "página do turista/guia" e QR do portal no app do posto — próximo.
5. Porta da liderança comunitária no Hub (aprovação CLPI com login) — depende
   de decisão sobre exposição de dados comunitários; fica registrada aqui.
6. Contribuições públicas (fotos de visitantes sem login, guia colaborador
   coletando coordenadas e foto do dia, foto do dia do posto) — proposta em
   [CONTRIBUICOES-PUBLICAS.md](CONTRIBUICOES-PUBLICAS.md), telas no Figma.

## Fechamento do acesso anônimo (fases)

Hoje tablets e Hub leem e gravam no PocketBase sem login. Fechar isso sem
parar o campo exige esta ordem:

1. **Contas de posto** (`ops/pocketbase/criar-contas.py`, papel `operador`)
   e app com "Conta do posto": o tablet vincula uma vez e todos os clientes
   PocketBase do app passam a enviar o token, renovado sozinho antes de
   vencer (senha guardada no armazenamento seguro). Sem conta, o app segue
   anônimo como antes.
2. **Hub com conta de serviço** no servidor, para as páginas públicas
   continuarem mostrando só agregados quando a leitura anônima fechar.
3. **Regras do PocketBase** exigindo login para criar/editar (e, depois,
   para ler dados operacionais) — só quando todos os tablets em uso
   estiverem vinculados. Antes disso, um tablet sem conta pararia de
   sincronizar.
