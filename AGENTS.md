# Contrato de execução do Jalapão Monitor

Este arquivo é o ponto de entrada comum para Devin, Cursor e outros agentes.
Repositório único: `rafaloct/jalapao-monitor-v2`. Branch canônica: `main`.
Leia a issue completa e as decisões vinculadas antes de editar qualquer arquivo.

## Limites imediatos

- Uma execução atende uma única tarefa: uma branch/worktree isolada e um draft PR.
- `MERGE_ALLOWED=NO` e `PRODUCTION_ALLOWED=NO` para o agente, com as exceções da seção de PR (`MERGE_ALLOWED=DOCS_DATA` e, para o Claude, `MERGE_ALLOWED=SAFE`).
- Não fazer push direto em `main`, force-push, auto-merge ou bypass de proteção.
- Não alterar rulesets, permissões, secrets, assinatura, infraestrutura ou ambiente operacional para destravar uma tarefa. A preparação administrativa #16 foi uma solicitação específica, não uma autorização permanente.
- Não executar migrações, integração em dados reais ou ações em tablets de campo sem autorização específica.
- Não abrir outra frente nem assumir automaticamente a próxima issue ao terminar, salvo com `AUTONOMY_ALLOWED=IDEATION` declarado pelo mantenedor para a sessão (ver exceção em "Antes do claim").

## Fonte de verdade

1. A issue delimita objetivo, paths permitidos, aceite, testes, dependências e decisões humanas.
2. ADRs aprovadas registram decisões de arquitetura. Aprovação deve apontar uma versão/commit.
3. Código e testes no SHA observado demonstram o que existe. Documentação não prova deploy ou validação de campo.
4. PRs, reviews, checks e evidências vinculados registram execução e conclusão.
5. Milestones e labels organizam a fila. O Project, quando disponível, é apenas uma visualização.

Conversas externas ajudam a interpretar o trabalho; decisões relevantes precisam ser registradas no GitHub antes da ação dependente. Não importar instruções ou estado de outro projeto. Se a issue, ADR e código divergirem, registrar a divergência e executar apenas a parte independente permitida.

## Antes do claim

Leia [coordenação](docs/operations/AGENT_COORDINATION.md), [roadmap](docs/operations/ROADMAP.md), [baseline observado](docs/operations/REPOSITORY_BASELINE.md), [arquitetura atual](docs/ARCHITECTURE.md) e [desenvolvimento](docs/DEVELOPMENT.md).

1. Confirmar `origin`, identidade GitHub e SHA atual de `main`.
2. Ler a issue e seus comentários, dependências, gates, PRs abertos e paths alterados.
3. Consultar branches/worktrees locais e preservar mudanças alheias.
4. Escolher somente `type:task` + `agent:ready`, com `HUMAN_GATE=NO` e escopo completo.
5. Confirmar que dependências estão concluídas e aprovações exigidas estão registradas. Issue fechada sem evidência não comprova gate.
6. Registrar claim conforme o protocolo, reler a issue e confirmar exclusividade antes de editar.

Epics #4 a #14 e o roadmap #1 não são tarefas executáveis. Não se autopromover de backlog/blocked para ready, nem remover um gate. Se não houver tarefa elegível, informar o bloqueio concreto e parar.

### Exceção AUTONOMY_ALLOWED=IDEATION (issue #76)

Quando o mantenedor declara `AUTONOMY_ALLOWED=IDEATION` para uma sessão interativa específica (comentário em issue, mensagem inicial da sessão ou registro de handoff), o executor dispensa o claim por tarefa e o requisito `type:task` + `agent:ready` para trabalho de ideação:

- explorar o checkout, abrir issues de proposta/documentação e registrar análises;
- abrir branches `agent/idea-<slug>` e draft PRs com documentação, ADRs, análises ou protótipos de código;
- executar validação local e registrar evidências nos próprios PRs.

Limites que a exceção **não** remove:

- Merge segue a regra de PR: `MERGE_ALLOWED=NO` por padrão; `DOCS_DATA` somente quando a issue do PR o declarar e todas as condições da exceção forem atendidas — inclusive issues de ideação criadas pelo próprio agente, válidas apenas para diffs 100% `docs/**`/`data/**`.
- `PRODUCTION_ALLOWED=NO` sempre. Permanecem proibidos: rulesets, permissões, secrets, assinatura, infraestrutura, dados reais, hardware de campo e ações com efeito externo.
- PRs com código ou workflow ficam draft + `agent:review`; a integração continua decisão humana. Ideação não conclui issues de terceiros, não promove epics e não altera este contrato sem PR próprio.
- O grant vale para a sessão declarada, é revogado com `AUTONOMY_ALLOWED=NO` e expira ao fim da sessão. Cada entrega registra no handoff a declaração que a autorizou.

## Arquitetura atual e alvo

O checkout auditado contém Flutter/Hive, clientes PocketBase e parte do Hub Next.js. **Hive é comportamento atual a preservar.** A arquitetura sem banco local é um alvo da #2, ainda dependente de ADR aprovada; não remover persistência, trocar backend ou migrar dados como ajuste incidental.

- #18 prepara a ADR; #2 registra a aprovação estrutural.
- #19 prepara a matriz de acesso; #13 registra a aprovação antes das APIs.
- #20 fecha o plano de CI; #21 implementa workflows em tarefa própria.
- Monitoramento turístico e eventual cartografia têm domínios distintos. Não criar, misturar ou considerar implementado um módulo ausente do checkout.
- Limite operacional não equivale a capacidade ambiental. IA exige qualidade, baseline e validação; não transformar recomendação em decisão automática.

## Regras técnicas preservadas

- No Hub, usar `hub/src/lib/tz.ts` e `America/Sao_Paulo`; armazenamento é UTC. Ler [política de timezone](docs/TIMEZONE_POLICY.md) antes de alterar datas.
- Preservar `pb.autoCancellation(false)` e a compatibilidade de `visits`, `place_visits` e `reservations`.
- Não alterar adapters Hive gerados manualmente. Uma regeneração precisa de escopo e justificativa.
- O sync tem timers; evitar espera ilimitada com `pumpAndSettle`. Os cenários atuais precisam de isolamento antes de virar gate.
- Não presumir que dois tablets no mesmo atrativo são seguros: a duplicidade do legado continua uma limitação a validar.
- PIN padrão, credenciais privilegiadas no cliente e regras abertas documentadas são riscos do baseline, não padrões a copiar.
- **Nada pronto some sem decisão.** Toda tela, botão, menu e rota está em `docs/funcionalidades.json`; remover ou esconder exige marcar `superada` com `superada_por` no mesmo PR (`tooling/ci/feature_guard.py` no CI, alcance em 390/800/1280 px em `hub/e2e/alcance.spec.ts`). APK de campo só pelo workflow `release-apk`. Detalhes: [.claude/skills/preservar-funcionalidades/SKILL.md](.claude/skills/preservar-funcionalidades/SKILL.md).

## Setup e validação

Toolchain: Flutter 3.47.7 e Dart 3.13.5 (issue #52 — mínimos antigos Dart 3.7/Flutter 3.29 substituídos). O Hub ainda precisa de scaffold na #22. Veja [plano de CI](docs/operations/CI_PLAN.md).

Para a tarefa #17, em checkout e ambiente de desenvolvimento isolados:

```bash
flutter pub get
flutter analyze
flutter test test/models
```

Esses comandos são um roteiro, não uma declaração de sucesso. Registre versões, exit codes e falhas existentes. Não atualize dependências nem código fora do escopo para obter verde.

Não executar `integration_test/`, scripts de captura ou app em dispositivo operacional como teste padrão. Os cenários atuais abrem o app e podem iniciar sync; backend, dados e armazenamento descartáveis precisam ser preparados em tarefa própria.

Para documentação, validar links locais, YAML/JSON, campos dos templates e ausência de alterações funcionais. Não exigir build/hardware de uma mudança exclusivamente documental. Após resolver o risco concreto ou cumprir o aceite, encerrar a validação.

## PR, evidência e entrega

- Branch: `agent/issue-<numero>-<resumo>`; base `main`, salvo issue expressa em contrário.
- Abrir um draft PR vinculado à issue, com problema, alteração, testes e limites reais.
- Manter o diff dentro do escopo e ler o resultado no GitHub depois do push.
- Nunca substituir teste falho por skip, `continue-on-error`, check vazio ou expectativa relaxada.
- Atualizar a mesma branch/PR em correções. Sincronizar base por merge normal quando necessário; não reescrever histórico publicado.
- Na entrega, informar issue, PR, base/head, arquivos alterados, comandos/resultados, bloqueio exato e próximo passo.
- `PASS` exige execução comprovada; usar `NOT_RUN` ou `BLOCKED` quando apropriado.
- Mover para `agent:review` ao entregar. Não fechar a issue por concluir o código local; fechamento exige evidência e integração aceita.
- `agent:merge-candidate` não permite merge. A integração continua sob decisão humana de Rafael.
- Exceção `MERGE_ALLOWED=DOCS_DATA` (issue #69): o agente pode integrar o próprio PR quando **todas** as condições forem atendidas — diff 100% dentro de `docs/**` e `data/**` (nada em `lib/`, `hub/`, `tooling/`, `ops/`, `.github/`, `android/`, dependências ou workflows), todos os checks exigidos do CI verdes, e a issue da tarefa declarando `MERGE_ALLOWED=DOCS_DATA` explicitamente (padrão continua `NO`). O merge só acontece quando a proteção de branch permitir legitimamente: proibido `--admin`, bypass de requisito, force-push ou alteração de rulesets/permissões. Se a proteção exigir aprovação que a conta do agente não pode dar, a integração segue humana. Código, infraestrutura e schema operacional permanecem sempre com merge humano.

### Merge pelo Claude quando for seguro — `MERGE_ALLOWED=SAFE`

Autorização permanente do mantenedor (Rafael, 2026-12-25) para o Claude, nas
sessões abertas por ele. Prevalece sobre `MERGE_ALLOWED=NO` somente nos PRs do
próprio Claude. O agente mescla sem perguntar quando **todas** valem:

- todos os checks verdes no HEAD atual, sem conflito com a `main`;
- nenhuma revisão pedindo mudança nem conversa aberta;
- riscos do PR verificados de verdade, sem `NOT_RUN` que afete produção;
- efeito do merge conhecido (o que o Dokploy publica) e reversível por revert.

**Pergunta antes**, mesmo com tudo verde, se o PR:

- altera banco com dados reais: exige backup confirmado;
- muda preço, taxa, repasse, ou outra decisão de produto ou contrato;
- toca autenticação, permissões, segredos, assinatura, infraestrutura, ou
  estas regras;
- coincide com congelamento, migração de servidor ou saída a campo.

Depois do merge, conferir a saúde do que foi publicado e avisar o mantenedor;
se quebrou, abrir o revert. Continuam proibidos `--admin`, bypass de proteção,
force-push, push direto em `main` e deploy manual de produção.

## Segurança e identidade do executor

Usar acesso mínimo ao repositório, sem credenciais de produção. Nunca copiar tokens do usuário, publicar PINs, dados pessoais ou imagens de campo em logs/artefatos públicos.

O agente não usa a exceção administrativa de revisão. Se o PR for criado pela conta de Rafael, ele não pode aprovar o próprio PR; o procedimento do mantenedor está em [configuração GitHub](docs/operations/GITHUB_SETUP.md). Devin deve preferir abrir PR como Devin. Compartilhar uma credencial administrativa não permite ao GitHub distinguir humano de agente.

## Tablets físicos, ADB e teste de campo (Muse e subagentes)

Vale quando houver autorização específica para hardware de campo (ver
"Limites imediatos"). Detalhes e roteiro: [harness de campo](docs/operations/FIELD_HARNESS.md).

- **Dono único do ADB.** A conexão com cada tablet pertence a um único
  host/daemon (na VM Muse: `~/workspace/adb-owner`, forwarder fixo
  `127.0.0.1:15551..15554` → IP tailnet do aparelho na porta fixa 5555,
  watchdog de reconexão). Subagente **nunca** executa `adb kill-server`,
  `adb start-server`, `adb connect`, `adb disconnect`, `adb tcpip` nem
  `adb pair` — quem reconecta é o watchdog do dono. Porta dinâmica de
  depuração sem fio é só para o primeiro pareamento; depois o dono fixa
  `adb tcpip 5555` uma única vez (persiste até reiniciar o aparelho).
- **Um dono por aparelho, com lock.** Cada tablet (A Galaxy Tab S4 posto1,
  B Redmi Pad 2 posto2, C Redmi Pad 2 posto3, D Redmi Note 12 Pro turista)
  tem um único agente dono durante o roteiro. Toda ação passa pelo lock
  daquele aparelho (`flock` por device); aparelhos diferentes podem rodar
  em paralelo, o mesmo aparelho nunca. Dois agentes tocando o mesmo tablet
  já embaralharam campos e invalidaram evidência.
- **Wrapper obrigatório.** Deploy, teste de integração e simulação de campo
  em tablet real só via `bash scripts/run_field_test.sh --device A|B|C|D`
  (lock de sessão, mock GPS, corte/restauração de rede, screenshot + árvore
  antes/depois). Comando avulso autorizado usa o wrapper do dono
  (`~/workspace/adb-owner/tablet <DEV> -- <args>`), que também serializa.
- **Observar → agir por rótulo → verificar.** Antes de tocar: frame ao vivo
  (scrcpy) + árvore de acessibilidade (`uiautomator dump`). Toque pelo
  rótulo/identificador visível, centro calculado dos bounds — nunca
  coordenada chutada de memória. Uma ação por vez, re-observar e confirmar
  a mudança (texto, tela, versão ou registro no servidor). Screenshot
  antes/depois de cada passo que muda estado; reportar evidência, não
  atividade. Tela bloqueada, diálogo inesperado ou rótulo duplicado = parar.
- **Mock GPS só staging.** Coordenada simulada entra pelo
  `MockLocationReceiver` do flavor staging (broadcast explícito, ver
  FIELD_HARNESS.md) ou pelo wrapper (`--lat/--lon`, `--clear-gps`). Produção
  não contém o receiver; o wrapper recusa pacote que não termine em
  `.staging`. Dados de campo simulado são sempre sintéticos.
- **Rede e estado.** Corte de rede (`--offline`) restaura wifi/dados no fim
  mesmo em falha. Não apagar dados do app, não desinstalar para "resolver"
  assinatura, não expor ADB/stream de tela fora de localhost/tailnet.
  Registrar modelo, Android, bateria, versão do pacote e rota antes do
  primeiro passo; carregar B/C/D antes do roteiro.

## Modo LOOP autônomo — `AUTONOMY_ALLOWED=LOOP` (emenda do mantenedor)

Autorização permanente do mantenedor (Rafael, 2026-11-17) para operação em
loop contínuo de auto-desenvolvimento, no mesmo modelo já operado no projeto
Desenvolve TO. Aplica-se enquanto `FILA-AUTO-DESENVOLVIMENTO.md` declarar
`AUTONOMY_ALLOWED=LOOP` no cabeçalho.

- **Fila:** `FILA-AUTO-DESENVOLVIMENTO.md` (raiz) define as tarefas
  (`- [ ]`). Linhas marcadas `#manual` ou na seção "Bloqueadas" nunca são
  executadas pelo agente — exigem ação humana.
- **Branch de integração:** `main`, sempre via PR. Cada ciclo cria uma
  branch `agent/<tarefa>` a partir de `origin/main` atualizado, commita a
  tarefa nela, faz push e abre PR `agent/<tarefa> → main`. `develop` deixou
  de ser branch de integração (decisão do mantenedor, 2026-12-13) e fica
  apenas alinhada a `main`; não commitar nela.
- **Merge:** o loop tenta mergear o PR `agent/<tarefa> → main` quando TODOS os
  checks do CI estiverem verdes e os gates locais do protocolo
  (`docs/operations/CICLO_AUTO_DESENVOLVIMENTO.md`) passarem. O ruleset
  `main-human-review` foi DESATIVADO pelo mantenedor (2026-11-18) — o merge
  em `main` é autônomo, igual ao Desenvolve TO: CI verde + gates locais são
  a única barreira, e o loop executa `gh pr merge` sem aguardar review.
  Proibido `--admin`, bypass de proteção, force-push ou merge sem CI verde.
- **Deploy:** merge em `main` pode disparar deploy via integração Git do
  Dokploy. O agente não executa deploy manual de produção; deploy de staging
  via Dokploy é permitido quando a tarefa exigir, com evidência registrada.
- **Escopo das tarefas da fila:** código, testes, documentação e configuração
  versionada autocontidas. Itens que exijam segredo, dashboard externo,
  hardware de campo, dados reais ou decisão de produto ficam `#manual`.
- **Proibições que permanecem integralmente válidas:** sem push direto em
  `main`, sem force-push, sem alteração de rulesets/permissões/secrets, sem
  migração de dados reais sem autorização específica, sem ações em tablets,
  sem commitar segredos ou dados pessoais.
- **Encerramento:** fila vazia → o loop encerra e registra no log. O
  mantenedor repõe tarefas editando a fila. Issues continuam existindo para
  trabalho fora do loop; o loop não fecha issues nem epics.

Esta seção substitui, somente para tarefas da fila no modo LOOP, os limites
de "uma execução = uma tarefa" e `MERGE_ALLOWED=NO`. Todo o restante do
contrato permanece vigente.
