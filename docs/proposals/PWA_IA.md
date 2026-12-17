# Arquitetura de Informação — PWA do Turista (`Jalapão Monitor`)

- **Status:** `PROPOSED` — tarefa [Issue #91](https://github.com/rafaloct/jalapao-monitor-v2/issues/91) (Epic [#7](https://github.com/rafaloct/jalapao-monitor-v2/issues/7), item 7.2 da [decomposição](./EPIC_DECOMPOSITION.md)).
- **Dependência:** contrato canônico de conteúdo público [`public-place-content.md`](../contracts/public-place-content.md) (#90).
- **Escopo:** especificação **independente de framework** da arquitetura de informação (IA), dos fluxos de entrada (lista, busca, QR e link direto), da máquina de estados de exibição, dos requisitos mensuráveis de acessibilidade (WCAG 2.1 AA) e do comportamento em conectividade ruim ou offline para a experiência pública do `turista`.
- **Referências cruzadas:**
  - [Política de Timezone](../TIMEZONE_POLICY.md) (horários exibidos sempre em Brasília / BRT = UTC-3)
  - [Matriz de Acesso](../security/ACCESS_MATRIX.md) (papel `turista`, classe única `publico`, zero PII)
  - [Contrato de consulta pública de voucher/token](../contracts/public-voucher-query.md) (#92)
  - [Revisão UX de campo e web](../product/REVISAO-UX-2026-12.md) (achados W01–W19)

---

## 1. Princípios da experiência pública do turista

1. **Zero cadastro, zero PII:** o turista consulta atrativos e sua posição na fila sem login, sem criação de conta e sem exposição de dados pessoais de terceiros.
2. **Honestidade operacional acima de otimismo visual:** ausência de dados recentes ou falha de conexão **nunca** é exibida como `"Livre"` ou `"0 pessoas"`. O PWA distingue explicitamente cinco situações de atrativo e o estado de rede.
3. **Alinhamento semântico entre telas:** a mesma situação pública (`aberto`, `pausado`, `lotado`, `sem_registro`, `encerrado`) usa os mesmos limiares e rótulos em lista, detalhe, consulta de fila e telão.
4. **Leveza para 3G/4G instável:** primeira pintura útil em texto antes de mídia pesada; miniaturas dimensionadas por viewport; sem dependência de framework específico para rotas, cache ou renderização de estado.
5. **Multilíngue nativo (`pt`, `en`, `es`):** idioma padrão Português (`pt-BR`), com seletor persistido localmente (preferência explícita sobre cabeçalho de idioma do navegador), preservando nomes próprios dos atrativos.

---

## 2. Mapa de rotas e visões (agnóstico de framework)

| Visão | Rota canônica | Entrada principal | Objetivo do turista |
|---|---|---|---|
| **Descoberta / Lista territorial** | `/atrativos` | Link direto, atalho do PWA instalado, QR territorial | Ver todos os atrativos públicos ordenados/filtrados por município, tipo ou proximidade, com situação imediata |
| **Detalhe do atrativo** | `/atrativos/{id}` | Cartão da lista, QR na portaria/material impresso, link compartilhado | Responder *"dá para ir agora?"* na primeira dobra e consultar regras, horário, acessibilidade, avisos e região |
| **Consulta de fila (busca)** | `/fila` | Link no topo/rodapé da lista, orientação verbal do monitor | Informar número do grupo (`G-###`, digitando apenas os dígitos) + atrativo para saber posição e faixa de espera |
| **Ticket / posição por QR** | `/fila/{token}` | Leitura do QR impresso na guarita ou compartilhamento | Abrir direto a posição e o andamento do próprio grupo, com opção de alerta quando estiver próximo da vez |
| **Atrativo indisponível (404)** | `/atrativos/{id}` (não encontrado) | Link expirado ou atrativo inativo/restrito | Explicar que a página pública não está disponível no momento e oferecer retorno à lista |
| **Offline / fallback de navegação** | `/atrativos/offline` | Service Worker ao navegar sem cache e sem rede | Explicar a falta de conexão sem erro genérico do navegador e permitir tentar novamente |
| **Termos e Privacidade** | `/termos`, `/privacidade` | Rodapé institucional persistente | Informar base legal (pesquisa UFT/FAPT/SEPLAN), ausência de rastreamento pessoal e créditos de mídia |

---

## 3. Hierarquia de informação por visão

### 3.1 Lista territorial (`/atrativos`)

Ordem de leitura de cima para baixo:

1. **Link de salto ("Pular para o conteúdo")** + cabeçalho compacto com marca, seletor de idioma (`PT / EN / ES`) e atalho direto **"Já está na fila? Ver sua posição"**.
2. **Faixa de contexto de atualização / rede:**
   - Online: *"Atualizado às HH:MM (horário de Brasília)"*.
   - Falha de atualização com cache/SSR prévio: alerta não bloqueante *"Não foi possível atualizar — dados de HH:MM BRT"*.
3. **Filtros acessíveis:** busca textual, chips por tipo de atrativo, seletor de município e opção *"Perto de mim"* (geolocalização estritamente opcional e sob consentimento explícito no navegador, sem envio contínuo).
4. **Grade de cartões de atrativos** (um marco semântico `<h2>` por cartão):
   - Foto em miniatura leve (ou placeholder gráfico por tipo quando sem foto, com `alt` descritivo).
   - Nome do atrativo, tipo e município.
   - **Selo de situação pública** (cor + ícone + texto, nunca só cor).
   - Sublinha objetiva: contagem agregada quando aplicável (ex.: *"4 na água · 1 grupo na fila"*), horário de último registro BRT ou motivo de fechado/sem registro.
   - Avisos/ofertas do dia ativos, se houver.
5. **Rodapé institucional:** resumo da pesquisa de extensão, aviso de estimativa operacional e links para Termos e Privacidade.

### 3.2 Detalhe do atrativo (`/atrativos/{id}`)

Regra da **primeira dobra** (mobile 390 px, achado W03): o turista deve ver a resposta de *"dá para ir agora?"* sem precisar rolar abaixo da foto.

1. **Cabeçalho visual compacto** (proporção limitada na tela estreita) com degradê escuro garantindo contraste ≥ 4,5:1 para rótulo de tipo/município, `<h1>` com nome do atrativo e crédito fotográfico.
2. **Bloco "Situação agora"** imediatamente visível (região `aria-live="polite"`):
   - Selo de situação (`aberto`, `pausado`, `lotado`, `sem_registro`, `encerrado`).
   - Indicadores agregados (`Na água agora`, `Na fila`, faixa estimada de espera, `limite de visitação` — nunca chamado de "capacidade ambiental").
   - Carimbo temporal em BRT: *"Último movimento registrado às HH:MM (horário de Brasília)"* e nota de estimativa operacional.
3. **Avisos vigentes e "No Jalapão hoje"** (se ativos e dentro da validade BRT).
4. **Informações práticas (`public_place_profile.info`):**
   - Horário de funcionamento.
   - Regras do local e orientações ambientais.
   - Acessibilidade e infraestrutura (omitir sub-blocos ausentes; exibir `"não informado"` / `unknown` quando declarado assim, nunca inventar disponibilidade).
   - Proveniência e data de verificação por bloco, conforme [`public-place-content.md`](../contracts/public-place-content.md) §7.
5. **Bloco "Perto daqui" / alternativas:** até 3 atrativos próximos com situação conhecida (priorizando alternativas com espaço livre quando o local atual estiver lotado ou pausado).

### 3.3 Entrada por QR / link direto (`/fila/{token}` e `/fila`)

- **QR da fila (`/fila/{token}`):**
  1. Identificação do atrativo e código efêmero do próprio grupo (`G-###` ou `P-xxxxxxxxxx`).
  2. Estado atual em destaque: `Na fila (posição N)` / `Na água agora` / `Atendimento encerrado` / `Sem registro de hoje`.
  3. Quantidade agregada de grupos e pessoas à frente + **faixa de espera** (ex.: `~35–55 min`, nunca minuto único preciso).
  4. Controle explícito de alerta/notificação (quando suportado pelo dispositivo e permitido pelo usuário; caso contrário, orientação clara para manter a página aberta ou acompanhar pelo telão).
- **Lookup manual (`/fila`):**
  1. Campo de número do grupo com prefixo visual fixo `G-`, teclado numérico e exemplo curto (`42`).
  2. Seletor do atrativo.
  3. Botão principal **Consultar** e resposta com erro amigável ou redirecionamento/exibição da posição (obedecendo o contrato anti-enumeration de [`public-voucher-query.md`](../contracts/public-voucher-query.md)).

---

## 4. Estados públicos do atrativo e regras de transição

Todos os estados derivam do backend autoritativo e seguem ordem estrita de precedência (alinhada a [`public-place-content.md`](../contracts/public-place-content.md) §4):

| Estado público | Condição de origem | Rótulo sugerido (`pt`) | O que exibir na UI | O que é proibido exibir |
|---|---|---|---|---|
| **`encerrado`** (`closed`) | Fora do horário de funcionamento BRT, fechamento temporário decidido ou atrativo inativo | `Fechado agora` | Horário de abertura previsto ou texto verificado do fechamento temporário | Lotação ou fila ativa do turno anterior como se estivesse aberto |
| **`pausado`** (`paused`) | Sessão aberta com aviso/decisão vigente de suspensão temporária (ex.: chuva, manutenção) | `Pausado temporariamente` | Motivo curto verificado (`reason_text`) e orientação de aguardar nova atualização | Promessa de horário de reabertura sem aviso formal |
| **`lotado`** (`full`) | Ocupação ≥ limite de visitação **ou** fila ≥ limite de fila | `Lotado` | Contagem atual + fila + faixa de espera + atrativos próximos com espaço | Rótulo `"Livre"` ou botão enganoso de entrada imediata |
| **`aberto`** (`open`) | Sessão aberta, dentro do horário BRT, sem pausa e abaixo do limite | `Livre` (0–49% e sem fila) ou `Movimentado` (≥50% ou com fila abaixo do teto) | Ocupação agregada, fila (se houver) e horário do último registro BRT | Exibir `"Livre"` sem registro recente dentro da janela válida |
| **`sem_registro`** (`unknown`) | Sem movimento ou leitura válida recente dentro da janela (`stale_after`) no dia BRT | `Sem registro recente` | *"Nenhum movimento registrado hoje"* (ou último registro com aviso de desatualização) | Mostrar `"0"` ou `"Livre"` por falta de dado (achado W06) |

**Regra separada para falha de servidor/rede:** indisponibilidade de API ou falta de internet do usuário **não** altera o estado do atrativo para `sem_registro`. A interface exibe explicitamente o banner de erro de conexão mantendo, quando disponíveis em cache, o último estado conhecido e seu horário BRT.

---

## 5. Requisitos mensuráveis de acessibilidade (WCAG 2.1 nível AA)

Toda implementação das visões definidas neste documento deve atender objetivamente aos critérios abaixo:

| Critério | Meta mensurável | Verificação recomendada |
|---|---|---|
| **Contraste de texto normal** | Razão ≥ **4,5:1** entre texto e fundo (inclusive textos e selos sobre fotos com degradê escuro) | Auditoria de contraste computado em claro/escuro e sobre imagens claras |
| **Contraste de texto grande e componentes de UI** | Razão ≥ **3,0:1** para títulos ≥ 18 pt (ou 14 pt negrito), ícones informativos e bordas de campos/botões | Inspeção de estilos computados |
| **Área de toque (alvos interativos)** | Mínimo **44 × 44 px** (CSS) para botões, chips de filtro, seletores, links de ação e controles do rodapé (achado W16) | Medição de `getBoundingClientRect()` em viewport 390×844 |
| **Foco visível de teclado** | Contorno `:focus-visible` ≥ **2 px** sólidos com deslocamento ≥ **2 px** e contraste ≥ 3:1 em todos os elementos focáveis (proibido `outline: none` sem substituto) | Navegação completa por `Tab` / `Shift+Tab` |
| **Semântica e hierarquia** | Exatamente um `<h1>` por página, cabeçalhos sequenciais (`<h2>`, `<h3>`), marcos `<header>`, `<nav>`, `<main>`, `<footer>` e link "Pular para o conteúdo" funcional | Auditoria de árvore de acessibilidade / axe |
| **Regiões vivas e erros** | Contagens dinâmicas e atualizações periódicas em `aria-live="polite"`; alertas críticos apenas quando houver erro real (proibido `role="alert"` vazio no DOM, achado W17) | Inspeção do DOM em estado inicial e após atualização |
| **Idioma e texto alternativo** | `<html lang>` refletindo `pt-BR` / `en` / `es`; todas as imagens informativas com `alt` descritivo e decorativas com `alt=""` | Validação HTML/E2E nas três línguas |
| **Redução de movimento** | Respeitar `prefers-reduced-motion: reduce` desativando transições não essenciais | Teste com emulação de mídia |
| **Legibilidade base** | Corpo de texto ≥ **16 px**; rótulos auxiliares ≥ **14 px** (textos de crédito/meta nunca abaixo de 12 px) | Verificação em mobile 390 px e desktop 1280 px |

---

## 6. Conectividade ruim, cache e modo offline

Mesmo com Wi-Fi disponível na maior parte das portarias, o turista percorre trechos de estrada sem sinal antes da chegada e pode sofrer oscilações no aparelho. O comportamento segue quatro regras:

1. **App Shell instalável (PWA):** manifesto web válido (`display: standalone`, ícones, `start_url: /atrativos`) e Service Worker com escopo restrito às rotas públicas (`/atrativos`, `/fila`).
2. **Estratégia de rede por tipo de dado:**
   - **Assets estáticos (CSS, fontes locais, ícones, scripts):** cache com revalidação em segundo plano (*stale-while-revalidate* ou versionado por build), garantindo abertura instantânea sem depender de CDNs externos.
   - **Páginas HTML e dados operacionais (`/atrativos`, `/atrativos/{id}`, `/api/fila/posicao`):** prioridade de rede com timeout curto (*network-first* com cache apenas para leitura assistida, **nunca** `Cache-Control` longo em `/api/fila/posicao`, onde a resposta da API usa `no-store`).
3. **Degradação explícita com carimbo temporal BRT:**
   - Se a primeira carga offline não tiver página em cache, o Service Worker serve `/atrativos/offline` com botão **"Tentar de novo"** que força nova tentativa de rede.
   - Se a página já estiver aberta e uma atualização em segundo plano falhar (rede caiu ou servidor fora), **não apagar** os dados já visíveis na tela; exibir banner persistente: *"Sem conexão ou falha ao atualizar · exibindo dados de HH:MM (horário de Brasília)"* e retomar o ciclo automático quando a rede voltar (`online` event + botão manual).
   - Se o dado em tela estiver mais antigo que a janela de validade operacional (`stale_after`), sinalizar visualmente que a situação é histórica e pode não refletir a fila atual na portaria.
4. **Preservação de entrada do usuário:**
   - Em `/fila`, falhas de rede durante consulta mantêm o número do grupo e o atrativo selecionados no formulário para nova tentativa com um toque.
   - Caso exista fila local de envio offline de ações permitidas ao turista (ex.: outbox de contribuição voluntária em `/atrativos/{id}`), os envios pendentes permanecem salvos localmente com contagem visível e só drenam após retorno da conectividade, sem bloquear o restante da navegação.

---

## 7. Checklist de verificação para futura evolução do PWA

- [ ] Nenhum estado de erro ou ausência de leitura exibido como `"Livre"` ou ocupação zero.
- [ ] Horários renderizados exclusivamente via utilitário BRT (`America/Sao_Paulo`), com carimbo visível quando houver cache/desatualização.
- [ ] Contraste, alvos ≥ 44 px, `:focus-visible` ≥ 2 px e ausência de `role="alert"` vazio verificados nas larguras 390, 800 e 1280 px.
- [ ] Fluxos de `/atrativos`, `/atrativos/{id}`, `/fila` e `/fila/{token}` operando nas três línguas (`pt`, `en`, `es`) sem vazamento de PII.
