> Registro histórico de observações. A fila executável está nas [Issues e no roadmap #1](https://github.com/rafaloct/jalapao-monitor-v2/issues/1). Antes de implementar um item abaixo, vinculá-lo a uma tarefa com escopo, dependências, aceite e gate conforme [AGENTS.md](../AGENTS.md). Um checkbox aqui não comprova execução ou autorização.

# Backlog — Melhorias Pós-Teste de Campo

> Auditoria vs `main` `b612645` (2026-12-18): [audit/CHECKLIST-215-BACKLOG-2026-12-18.md](audit/CHECKLIST-215-BACKLOG-2026-12-18.md) — checkboxes abaixo só marcados onde o código comprova; ativação em produção/campo é gate humano.

Este arquivo documenta melhorias identificadas antes e durante o desenvolvimento.
Após o teste de campo (25/03/2026), novas observações devem ser adicionadas aqui.

## Prioridade Alta (identificadas antes do campo)

### APP

- [ ] **Proteção de duplicata multi-tablet:** folio tem sync-down/convergência (#320); lock otimista genérico de `visits` não comprovado — ver auditoria acima.
- [x] **Remoção de grupo por engano:** "Desfazer" com janela de 30s implementado (#322; evidência em [audit/CHECKLIST-215-BACKLOG-2026-12-18.md](audit/CHECKLIST-215-BACKLOG-2026-12-18.md)).
- [x] **Indicador de sync mais claro:** timestamp "Sincronizado às HH:MM" implementado (#321; evidência na auditoria acima).
- [ ] **Foto na sessão:** upload implementado no código (galeria até 5 fotos, #341/#323); resta aplicar a migration `1798500000` e validar tablet→Hub (gate humano).

### HUB

- [x] **Autenticação por usuário:** login email/senha via PocketBase `users` implementado no Hub (provisionamento de contas é operação; evidência na auditoria acima).
- [ ] **Alertas em tempo real:** Notificar coordenador quando capacidade de um fervedouro atingir 80% ou 100%.
- [ ] **Dashboard mobile:** Hub é otimizado para desktop. Criar visualização responsiva para smartphone do coordenador.
- [ ] **Relatório PDF:** Além do CSV, gerar relatório formatado por dia com estatísticas resumidas.

## Prioridade Média

- [ ] **Histórico de capacidade:** Registrar quando a capacidade de um local foi alterada pelo gestor, para análise histórica correta.
- [ ] **Modo offline do Hub:** service workers só nas páginas públicas (`/atrativos`, `/guia`, fila); painel do coordenador offline segue pendente.
- [ ] **Configuração de ciclo de banho por fervedouro:** Atualmente hardcoded em 20min. Tornar configurável por local via GestorScreen.
- [ ] **Internacionalização:** Hub público pt/en/es (`/atrativos`, fila); EN para operador de tablet segue pendente.

## Prioridade Baixa / Fase 3

- [ ] **API pública para pesquisadores:** Endpoint REST autenticado para exportar dados agregados anonimizados.
- [ ] **Dashboard comparativo entre temporadas:** Comparar dados de 2026 vs 2027+.
- [ ] **Integração com sistema de ingressos:** Se houver bilheteria, correlacionar com dados de fluxo.
- [ ] **Análise preditiva de filas:** Com dados históricos suficientes, prever pico de demanda por horário.

---

## Observações do Teste de Campo (preencher após 25/03/2026)

> **TODO:** Após o teste de campo, registrar aqui:
> - Problemas encontrados pelos monitores em campo
> - Funcionalidades que faltaram
> - Fluxos que precisam ser simplificados
> - Dados coletados que não estavam previstos no schema
> - Feedback dos coordenadores sobre o Hub

---

## Bugs conhecidos (resolvidos antes do campo)

| Bug | Solução | Arquivo |
|---|---|---|
| `_buildEmptyState` 17px overflow | `FittedBox(fit: BoxFit.scaleDown)` | `place_reservation_screen.dart` |
| CANCELAR off-screen em dialogs landscape | `ConstrainedBox(82%) + SingleChildScrollView` | `place_reservation_screen.dart` |
| `pumpAndSettle` loop infinito nos testes | `4×pump(500ms)` em `snap()` | `integration_test/baseline_operational_walkthrough.dart` |
| CounterScreen 5.1px overflow | `SingleChildScrollView` no AlertDialog | `counter_screen.dart` |
| GPS dialog sobrepondo tela ao abrir | Removido `_getGPS()` do `initState` | `place_form_screen.dart` |
| Hub exibindo horários em UTC | Criado `src/lib/tz.ts`, todos os helpers migrados para BRT | Hub |
| `convertLegacyVisits` mapeando `fila` → `exited` | Corrigido para `queued` | `places-service.ts` |
