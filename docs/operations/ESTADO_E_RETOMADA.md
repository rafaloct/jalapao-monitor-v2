# Estado e retomada — Jalapão Monitor

> **Documento de pausa/retomada.** Se o desenvolvimento parar para pesquisa ou
> campo, é aqui que o mantenedor e qualquer agente se reorientam sem depender
> de conversa antiga. Atualizar a cada fatia relevante, com evidência.
>
> **Última atualização: 2026-12-21.** Estado conferido contra `main` e as
> issues abertas nesta data. O que não tem evidência está marcado `[CONFIRMAR]`.

## 1. Onde estamos (resumo de 1 minuto)

- **Produto construído, piloto pago em preparação.** Não opera comercialmente
  na região, sem cliente contratado e sem receita declarados. Nunca afirmar
  o contrário em material externo.
- **Primeiro interlocutor real natural: um atrativo** (fervedouro/pousada),
  não associação nem prefeitura. Qualquer atrativo entra por caminho genérico
  cadastral: autocadastro → validação humana → chave trial → checkout → shadow.
- **Modelo comercial decidido:** mensalidade R$ 600/mês por atrativo;
  implantação opcional +R$ 3.000; tablet por conta do atrativo (aluguel
  TrioVia R$ 250/mês/unidade); shadow ≥14 dias com fallback em papel;
  piloto com saída explícita, nunca gratuito/eterno. Preço não publicado em site.
- **Dinheiro provado uma vez, sem repetir à toa:** Pix real de R$ 1 na conta
  PJ da TrioVia pago → webhook → ledger conciliado → estornado → ledger zerado
  (issue #168). Split comercial desligado até seller real.
- **Distribuição controlada, não aberta:** site/Git/APK direto e Play em teste
  fechado, com acompanhamento. Autonomia total do operador ainda não provada.

## 2. O que já está no ar / provado

| Frente | Estado | Evidência |
|---|---|---|
| App operador tablet (Flutter offline-first) | Builds internos validados em tablets A/B; fila, folio, reservas, galeria, ativação por chave | PRs e builds 20603–20609, tribunal de telas |
| App operador web | `triovia.org/app/` no ar, login/ativação/checkout sintéticos provados | PR #450 + deploy 2026-12-20 |
| Hub (painel, telão TV, público) | Produção e staging no Dokploy; TV kiosk com logo/rodapé oficiais | PR #451 |
| Autocadastro de atrativo + Google | Código e migration em produção; botão Google provado; aprovação sempre humana | PR #449 + deploy 2026-12-20 |
| Ativação por chave trial | Produção provada ponta a ponta com dado sintético (20/20) | PRs #430/#436 |
| Checkout acumulado (atrativo sem conta MP) | Implementado e deployado na pay-api, split desligado, sem dinheiro novo | PR #448 |
| Ponte WhatsApp do operador | Código mesclado e staging preparado; **rota de produção desligada** até configurar variáveis e decidir n8n | PRs #452–#454 |
| App turista Play (TWA) | 1.0.3/10003 aprovada na faixa fechada Alpha; 155 testadores listados; opt-in efetivo `[CONFIRMAR]` | Issue #268 |
| Apresentação pública | `triovia.org/jalapao/apresentacao/` — 24 telas, carrossel tela cheia | Portal TrioVia |
| Captação/fomento | CAF, ASIF Ignite e UFT Incubação submetidos em 2026-12-20; aguardando retorno | Fora do repo (registro do mantenedor) |

## 3. Mapa das 12 issues abertas (2026-12-21)

Saldo: **12 abertas, nenhuma nova sem necessidade reconhecida.** São
guarda-chuvas/épicos com fatias executáveis e gates misturados — não fechar
épico fingindo checklist; fechar fatia com evidência e baixar o saldo quando
o checklist inteiro cumprir.

| Issue | Tema | Bloqueio exato / próxima fatia |
|---|---|---|
| [#268](https://github.com/rafaloct/jalapao-monitor-v2/issues/268) | App turista Play/TWA | ≥12 opt-ins contínuos por 14 dias (relógio de produção) + modo avião presencial/USB. **Não enviar convites sem ordem expressa** |
| [#215](https://github.com/rafaloct/jalapao-monitor-v2/issues/215) | Fila/campo | Dado real e consolidação humana do atrativo piloto; barreira pessoas×veículos; equipe e tema de campo |
| [#168](https://github.com/rafaloct/jalapao-monitor-v2/issues/168) | Mercado Pago | `quality_evaluation` exige OAuth do dono/test seller; depois seller real, split, NF e go-live |
| [#160](https://github.com/rafaloct/jalapao-monitor-v2/issues/160) | Split/checkout | Modelo implementado/deployado; falta primeiro atrativo, NF/contador e cobrança em campo |
| [#46](https://github.com/rafaloct/jalapao-monitor-v2/issues/46) | Cloudflare/Zero Trust | Rate-limit aplicado nas duas contas; Access do Dokploy bloqueado por DNS only/certificado de origem/token |
| [#15](https://github.com/rafaloct/jalapao-monitor-v2/issues/15) | Piloto | Preço fechado; falta atrativo real cadastrado, contrato, shadow ≥14d e go/no-go |
| [#14](https://github.com/rafaloct/jalapao-monitor-v2/issues/14) | Infra/observabilidade | Fleet alert/scheduler prontos; falta canal de notificação e scheduler no ambiente real |
| [#13](https://github.com/rafaloct/jalapao-monitor-v2/issues/13) | Segurança/LGPD | Produção/MFA/purga agendada, substituto do encarregado, matriz contratual |
| [#11](https://github.com/rafaloct/jalapao-monitor-v2/issues/11) | Dados/pesquisa | Export sintético provado; falta `k_min` definitivo e pipeline com dado real |
| [#9](https://github.com/rafaloct/jalapao-monitor-v2/issues/9) | Governança territorial | Validação comunitária/territorial real |
| [#6](https://github.com/rafaloct/jalapao-monitor-v2/issues/6) | Recibos/impressora | Impressora térmica real em campo + decisão fiscal |
| [#1](https://github.com/rafaloct/jalapao-monitor-v2/issues/1) | Roadmap | Fecha só com os épicos filhos e DoD de produção |

## 4. Ordens permanentes e gates

Autorizações permanentes do mantenedor (2026-12-18, revogáveis), com auditoria
posterior e evidência de cada uso:

1. Mesclar PR com CI verde que não altere produção, preço, especificação ou dados reais.
2. Após merge que afete o app: build interno e OTA para staging sem nova audiência.
3. Redeployar staging e criar/limpar dados sintéticos identificados sem ambiguidade.
4. Fechar issue só com checklist de evidência cumprido, registrando ressalvas.
5. Encerrar e substituir agente travado sem atividade relevante por mais de 30 min.
6. Reportar por **campo, dinheiro e entrega** — PR/documento/harness são meios.

**Continuam gate expresso do mantenedor:** produção, dinheiro real,
produto/especificação, preço/modelo comercial, comunicação externa,
dados reais/LGPD e compromissos com cliente/prefeitura.

Regras que não caducam na pausa: sem segredo no git/chat; só dado sintético em
teste; sem PII de hóspede em folio/projeções; mock ≠ Mercado Pago real;
citação de autor ≠ endosso; foto de campo só com autorização e conferência
de origem (foto recente de outro campo não vira “Jalapão”).

## 5. Arquitetura e ambientes (ponteiros)

- Desenho: [../ARCHITECTURE.md](../ARCHITECTURE.md) · ADRs em [../adr/](../adr/)
  (offline-first com backend autoritativo; PocketBase vigente).
- Rodar/testar/buildar: [../DEVELOPMENT.md](../DEVELOPMENT.md).
- Ambientes/domínios: [ENVIRONMENTS.md](ENVIRONMENTS.md) — PocketBase, pay-api
  e Hub de produção no Dokploy desde 2026-12-25; o pay-api não é publicado por
  merge ([runbook §2.5](DOKPLOY_RUNBOOK.md)); staging sai de `develop`,
  produção de `main` (confirmar no painel antes de deploy).
- Split decidido: taxa TrioVia 1% líquido; atrativo sem conta MP no checkout
  acumulado com repasse 7d 2,5% / 15d 1,75% / 30d 1% (percentuais substituem
  o 1%). Base/marco/estorno/NF `[CONFIRMAR contador]`.
- Tablets de campo: A Galaxy Tab S4 (posto1), B/C Redmi Pad 2 (posto2/3),
  D Redmi Note 12 Pro (turista). Dono único de ADB por aparelho —
  [FIELD_HARNESS.md](FIELD_HARNESS.md). Nunca vários agentes no mesmo tablet.

## 6. Protocolo de pausa (pesquisa/campo)

Antes de pausar o desenvolvimento:

- [ ] Atualizar este documento (data, estado, mapa de issues, gates).
- [ ] Registrar em cada issue tocada: o que foi provado, o que falta, próximo passo.
- [ ] Nenhum PR draft órfão sem comentário de estado; nenhum dado sintético
      confundível com dado real em staging/produção.
- [ ] Perguntas de pesquisa/campo anotadas como hipótese a testar, não como
      decisão de produto. Achado de campo só vira especificação com gate do mantenedor.
- [ ] Fotos/relatos de campo arquivados com data, local e autorização de uso.

Durante a pausa, desenvolvimento novo só entra se destravar a pesquisa/campo
ou corrigir risco — sem frente lateral e sem issue nova por reflexo.

## 7. Protocolo de retomada (primeira sessão)

1. Ler este documento + [../README.md](../README.md) + [../../AGENTS.md](../../AGENTS.md).
2. Conferir o saldo de issues abertas e comparar com o mapa da seção 3;
   divergência vira atualização deste documento antes de codar.
3. Conferir `main` (SHA, CI verde) e PRs abertos; preservar trabalho alheio.
4. Escolher **uma** fatia executável sem gate (ou com gate já decidido),
   branch isolada, PR atômico, evidência no fechamento.
5. Reportar ao mantenedor: saldo e tendência, o que fechou, próxima fatia,
   gate que espera ele. Sem relato de “atividade” como progresso.

## 8. Próximos passos naturais (ordem sugerida)

1. **Campo:** shadow em Palmas antes de campo lotado; impressora real (#6);
   modo avião TWA presencial (#268); opt-ins Play conferidos sem enviar convite.
2. **Dinheiro:** primeiro atrativo cadastrado → cobrança validada em campo →
   NF/contador → go-live. Sem repetir Pix de teste sem necessidade.
3. **Entrega:** prova da ponte WhatsApp em staging e decisão do n8n antes de
   ligar qualquer rota; apresentação e autocadastro já no ar.
4. **Pesquisa:** transformar achados de campo/artigo em hipóteses testáveis
   ligadas às issues existentes (#11/#9/#215), sem criar frente nova.

## 9. Histórico resumido

- **2026-03:** início do monitoramento de fluxo; teste de campo inicial.
- **2026-11/12:** governança do repo, CI forte, folio offline, tribunal de telas,
  LGPD/Play/piloto decididos, CNPJ TrioVia ativo, prova de dinheiro real,
  checkout acumulado, autocadastro + Google, app web, ponte WhatsApp (código),
  apresentação completa e candidaturas de fomento submetidas.
- **2026-12-21:** capturas reais staging (OP-06 origem, OP-24 impressora,
  HUB-09 TV kiosk e demais telas) catalogadas e aplicadas ao pitch/Figma;
  app web staging no ar para captura com dados sintéticos.
- Detalhe por PR/build vive nas issues e nos comentários de evidência —
  este documento guarda só o fio condutor.
