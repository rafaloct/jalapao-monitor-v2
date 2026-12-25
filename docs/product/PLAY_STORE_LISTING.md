# Ficha da Play Store — app do turista (TWA de `/atrativos`)

> **Status:** ficha aprovada por Rafael em 2026-12-19 (PLAY-1 a PLAY-5); código da TWA mesclado. Publicação, faixas de teste e questionários no Play Console são atos do mantenedor e não foram submetidos por agente. Checklist: [`PLAY_TESTE_FECHADO_CHECKLIST.md`](./PLAY_TESTE_FECHADO_CHECKLIST.md).
> Preparado em 12/12/2026 a partir do `main` em `a0409a2` (páginas públicas
> criadas no commit `8cb808b`, de 12/12/2026).

## 0. Qual app é este (e qual não é)

| | App do turista (esta ficha) | App de campo dos monitores |
|---|---|---|
| O que é | TWA (Trusted Web Activity) que abre as páginas públicas `/atrativos` e `/atrativos/[id]` do hub | App Flutter offline-first dos tablets |
| Pacote | `org.triovia.jalapao.atrativos` (decidido em 14/12/2026), diferente do app de campo | `br.gov.to.jalapao.jalapao_monitor` (e `.staging`) |
| Público | Turista, agência, gestor público | Monitores de campo |
| Distribuição | Play Store (ficha pública) | Fora da Play Store, pelo MDM Headwind (`docs/operations/HEADWIND-MDM-SETUP.md`) |

Nenhum texto, captura ou resposta desta ficha deve mencionar ou mostrar o app
de campo, o painel operacional (`/`), a TV (`/tv`), `/login` ou `/pagamentos`.

### Estado de cada peça

| Peça | Estado em 12/12/2026 | Fonte |
|---|---|---|
| Páginas `/atrativos` e `/atrativos/[id]` | Existem no `main` | `hub/src/app/atrativos/` |
| Situação ao vivo (atualiza a cada 60 s) | Existe | `hub/src/components/atrativos/LiveSituation.tsx`, `hub/src/app/api/atrativos/situacao/route.ts` |
| `sitemap.xml`, `robots.txt`, JSON-LD | **Em desenvolvimento** (outra frente, item B) | — |
| Web App Manifest e ícones | Feito na #268 (14/12/2026): `/atrativos/manifest.webmanifest`, ligado só no layout de `/atrativos`; ícones já existiam em `hub/public/` | `hub/src/lib/tourist-twa.ts`, `hub/src/app/atrativos/manifest.webmanifest/route.ts` |
| `/.well-known/assetlinks.json` | Feito na #268; lê `TWA_PACKAGE` e `TWA_SHA256_FINGERPRINTS` do ambiente e devolve `[]` sem elas. Valores padrão públicos (pacote e impressões digitais) versionados em `ops/dokploy/docker-compose.yml`; o env do Dokploy só é necessário para trocá-los — confirmar o deploy ao vivo | `hub/src/app/.well-known/assetlinks.json/route.ts` |
| Projeto Android da TWA (Bubblewrap) | `twa-manifest.json` com placeholders na #268; projeto Gradle gerado fora do git; **sem keystore** | `apps/tourist-twa/` |
| Página de política de privacidade | Feita na #268 em `/atrativos/privacidade` (legada `/privacidade` redireciona); contato vem de `PRIVACY_CONTACT_EMAIL` | `hub/src/app/atrativos/privacidade/page.tsx` |
| Posição na fila `/fila/<token>` | Existe, mas fica **fora** desta primeira versão (ver §9) | `docs/contracts/queue-notification.md` |

## 1. Título (máx. 30 caracteres)

**Atrativos do Jalapão** — 20 caracteres.

Alternativas para teste A/B (§10):

- `Jalapão: situação dos atrativos` — 31, **não cabe**; não usar.
- `Jalapão Agora: atrativos` — 24.
- `Atrativos do Jalapão (TO)` — 25.

O título repete o nome que o site já usa no cabeçalho e no `<title>` de
`hub/src/app/atrativos/layout.tsx`.

## 2. Descrição curta (máx. 80 caracteres)

**Veja como está cada atrativo do Jalapão agora e escolha a melhor hora de ir.** — 76 caracteres.

Alternativa para teste: `Fervedouros, cachoeiras e serras do Jalapão: situação agora e melhor horário.` — 77.

## 3. Descrição completa (máx. 4000 caracteres)

Texto pronto para colar (contagem: ver §12). Só descreve o que as páginas
fazem hoje no `main`; não traz número de visitação nem de atrativos, porque
a lista muda conforme a governança pública de cada local.

```text
Planeje sua visita ao Território do Jalapão, no Tocantins, sabendo como está cada lugar antes de sair.

Atrativos do Jalapão reúne fervedouros, cachoeiras, praias fluviais, serras, dunas e atrativos culturais do território. Para cada um, você vê a situação de agora, o melhor horário e como visitar com responsabilidade.

SITUAÇÃO AGORA
Cada atrativo mostra um selo simples:
• Livre: há espaço agora.
• Movimentado: pode haver espera.
• Lotado: o local está no limite de visitação ou atingiu o limite do dia.
• Sem registro agora: ainda não há registro de visitas hoje, e o local pode estar sem monitoramento.
Na página do atrativo, você vê quantas pessoas estão no local, o limite de visitação quando houver, e quantos grupos esperam na fila. Nos fervedouros, aparece quantas pessoas estão na água. Os números se atualizam sozinhos a cada minuto, com o horário da última atualização em horário de Brasília.

MELHOR HORÁRIO
Indicação geral dos roteiros do território: início da manhã, manhã, tarde, fim de tarde perto do pôr do sol ou qualquer horário de funcionamento. Confirme sempre com o local ou com o seu condutor.

COMO VISITAR COM RESPONSABILIDADE
Orientações para cada tipo de lugar. Nos fervedouros, por exemplo: não use protetor solar, repelente ou cremes antes de entrar e respeite o tempo de permanência na água. Em todos: respeite o limite de visitação e a ordem da fila, siga o monitor ou o condutor, leve seu lixo de volta e peça licença antes de fotografar pessoas e casas.

PLANEJE E COMBINE O ROTEIRO
• Filtre por tipo de atrativo e por município.
• Abra o local no Google Maps.
• Veja outros atrativos perto dali, com o tempo estimado por estrada e a situação de cada um.

DE ONDE VÊM OS DADOS
A situação é registrada pelos monitores de campo do Jalapão Monitor, plataforma da TrioVia (ANTRANPOTECH SOLUCOES E PROJETOS TRIO VIA LTDA) sobre o fluxo turístico e o Plano de Manejo do território. É uma estimativa operacional, não uma reserva: o app não vende ingresso nem garante vaga.

SEM CADASTRO
Não é preciso criar conta nem fazer login para usar o app. É preciso estar conectado à internet para ver a situação de agora.

Visitar quando há espaço protege as nascentes e melhora a sua experiência. Bom passeio pelo Jalapão!

Fotos dos atrativos: créditos e licenças indicados na página de cada local.
```

**Linhas que só entram quando forem verdade** (não incluir agora):

- "Posição da sua fila no celular" — só se `/fila` entrar no escopo da TWA (§9).
- Qualquer número de atrativos, de visitantes ou de municípios.

## 4. Palavras-chave

A Play Store não tem campo de palavras-chave: elas valem pelo uso natural no
título, na descrição curta e na descrição completa. Termos já presentes nos
textos acima e nas próprias páginas:

- Principais: Jalapão, atrativos do Jalapão, fervedouro, cachoeira, Tocantins.
- Secundárias: Mateiros, São Félix do Tocantins, Ponte Alta do Tocantins (só os municípios que aparecem no filtro da página no dia do envio), dunas, serra, praia fluvial, fila do fervedouro, melhor horário, turismo responsável.
- Não usar: nome de concorrente, "oficial", "governo", "reserva", "ingresso" (o app não vende), nem termos repetidos em lista.

> Os municípios citados precisam ser conferidos no filtro "Município" de
> `/atrativos` (dados de `hub/src/data/place-municipio.json`) antes de entrar
> em qualquer texto.

## 5. Categoria e classificação

- **Tipo:** App. **Categoria:** Viagens e local.
- **Tags sugeridas no Console:** guia de viagem, natureza, turismo (escolher as disponíveis no Console no dia).
- **Classificação indicativa:** responder o questionário IARC. O conteúdo não tem violência, linguagem imprópria, compras nem interação entre usuários; a expectativa é classificação Livre, a confirmar pelo próprio questionário.
- **Anúncios:** não contém. **Compras no app:** não. **Público-alvo:** adultos e famílias; não é um app voltado a crianças.
- **Contato do desenvolvedor:** `adm@triovia.org` (decidido em 2026-12-19); site `https://guia.triovia.org/atrativos`; não usar e-mail pessoal.

## 6. Roteiro das 6 capturas de tela

Formato: celular em retrato, 1080 × 1920 px (9:16), PNG, sem moldura de
aparelho e sem barra de endereço (captura feita na TWA já verificada ou em
modo app do Chrome). Uma frase curta de legenda no topo, em Outfit 600, cor
`#9C4A1E` (cor de tema do site) sobre o fundo claro do site.

| # | Tela | O que precisa aparecer | Legenda (sugestão) |
|---|---|---|---|
| 1 | `/atrativos` (topo) | Título "Descubra o Jalapão com calma e cuidado" e os dois primeiros cards com o selo de situação | "Veja como está cada atrativo agora" |
| 2 | `/atrativos?tipo=fervedouro` | Botões de tipo com "Fervedouros" ativo, filtro de município e a lista | "Filtre por tipo e município" |
| 3 | Página de um fervedouro com foto licenciada (ex.: Fervedouro dos Buritis, foto CC BY-SA 4.0) | Foto no topo, nome, município e a linha de crédito da foto | "Fotos com crédito de cada autor" |
| 4 | Mesma página, bloco "Situação agora" | Selo, "Na água agora", "Na fila", limite de visitação e "Atualizado às … (horário de Brasília)" | "Situação ao vivo, atualizada a cada minuto" |
| 5 | Blocos "Melhor horário" e "Como visitar com responsabilidade" | Faixa de horário e as dicas do fervedouro | "Melhor horário e visita responsável" |
| 6 | "Planeje sua visita" e "Perto daqui" | Botão "Abrir no Google Maps" e lista de atrativos próximos com tempo por estrada | "Monte o roteiro com o que está perto" |

Regras para as capturas:

- Só fotos com licença registrada em `hub/src/data/place-media.json` e no pacote de `ops/places-media/` (`principal-photos.tsv`). Hoje há 22 fotos principais com licença registrada: CC BY-SA (2.0, 3.0, 4.0), uma em domínio público e duas do portal oficial municipal com "atribuição recomendada"; **evitar estas duas** em material de loja até haver autorização expressa.
- O crédito da foto tem de aparecer na captura (a página já mostra "Foto: autor · licença"). Se uma foto CC BY-SA for usada em captura ou arte, acrescentar ao fim da descrição completa uma linha com autor e licença, copiados de `place-media.json`, e recontar os caracteres.
- Nenhum rosto de turista ou monitor, nenhum nome de grupo, nenhum dado de pagamento, nenhuma URL de admin ou IP.
- Evitar atrativos de comunidades tradicionais em material promocional sem consentimento da comunidade (governança CLPI em `docs/contracts/public-place-content.md`).
- Os números da situação são reais no momento da captura. Se o atrativo estiver "Sem registro agora", trocar de atrativo ou de horário; não editar números na imagem.
- Ambiente: produção, depois da TWA verificada. Registrar data e hora da captura no PR que adicionar as imagens.

## 7. Arte de destaque 1024 × 500 (briefing)

- **Objetivo:** dizer em um olhar "situação dos atrativos do Jalapão agora".
- **Imagem de fundo, opção A:** foto do Fervedouro Rio Sono (domínio público, crédito "MTur Destinos" em `place-media.json`). Menor risco de licença para uso promocional; manter o crédito na descrição.
- **Opção B:** sem foto. Gradiente terroso das páginas (`#9C4A1E` → `#D87D4A` → `#00ACC1`, mesmos tons de `AttractionMedia.tsx`) com os ícones SVG de `hub/public/atrativos/`. O commit `598acc4` os descreve como "ícones próprios dos atrativos"; confirmar a autoria antes do uso na loja.
- **Opção C (evitar por ora):** foto CC BY-SA. A licença exige crédito e compartilhamento pela mesma licença também da arte derivada.
- **Texto:** "Atrativos do Jalapão" (Outfit 700) e, menor, "Situação agora · melhor horário · visita responsável" (Inter 500). Fontes já usadas no hub, com licença OFL.
- **Selos:** reproduzir os três selos "Livre", "Movimentado" e "Lotado" com as cores do site, como elemento gráfico.
- **Área segura:** texto e selos no centro, longe das bordas (a Play pode cortar ou sobrepor o botão de vídeo).
- **Não usar:** moldura de celular, logotipo de governo ou universidade sem autorização de uso de marca, rostos, preço, a palavra "oficial".
- **Ícone do app (512 × 512):** ponto da marca do cabeçalho (círculo `#9C4A1E`) sobre fundo claro, com versão "maskable" para o manifesto. A criar.

## 8. Formulário de Segurança de dados (rascunho de respostas)

Base: o que as páginas `/atrativos` fazem hoje no código.

| Fato verificado no código | Onde |
|---|---|
| Nenhum formulário, conta, login ou cadastro nas páginas públicas | `hub/src/app/atrativos/` |
| Nenhum SDK de análise ou publicidade no hub (sem gtag, GTM, Firebase, Sentry etc.) | busca em `hub/src` e `hub/package.json` |
| Cookie só existe para `/login` e `/pagamentos` (sessão do coordenador), fora do escopo da TWA | `hub/src/lib/auth.ts`, `hub/src/middleware.ts` |
| O único pedido que o navegador faz sozinho é `GET /api/atrativos/situacao` a cada 60 s, sem parâmetros; a resposta traz só dados agregados por atrativo | `LiveSituation.tsx`, `route.ts` |
| Fontes servidas pelo próprio site (`next/font`) | `hub/src/app/layout.tsx` |
| Fotos carregadas do PocketBase do projeto | `AttractionMedia.tsx`, `place-media.ts` |
| "Abrir no Google Maps" é link externo; o Google só recebe dados se a pessoa tocar nele | `public-attractions.ts` (`mapLinkFor`) |
| "Perto de mim" pede a localização do aparelho só quando tocado; a ordenação por distância é feita no aparelho e a posição não é enviada ao servidor | `AtrativosMapa.tsx` (`navigator.geolocation`, `sortByDistance`) |
| Mapas usam imagens do OpenStreetMap e da CARTO, que recebem o IP e a área visível (não a posição do usuário) | `map-tiles.ts`, `TerritoryMapInner.tsx` |

### Atualização obrigatória com as contribuições públicas (CTB-1)

Com o envio de fotos sem login (`docs/product/CONTRIBUICOES-PUBLICAS.md`), a
resposta 1 abaixo **deixa de valer** assim que `TURNSTILE_SITE_KEY` for
configurada em produção. Atualizar o formulário **antes** de ligar o envio:

| Tipo de dado (Play) | Coletado? | Opcional? | Efêmero? | Finalidade | Base no código |
|---|---|---|---|---|---|
| Fotos e vídeos › Fotos | Sim, só se a pessoa enviar | Sim | Não | Funcionalidade do app (publicada após revisão); pesquisa | `api/contribuicoes/foto`, `place_media` |
| Localização › Localização precisa | Sim, só se a pessoa confirmar "estou no local" | Sim | **Sim**: o servidor calcula a distância até o atrativo e descarta a coordenada | Prevenção de fraude/spam | `contrib/pipeline.ts` (`distance_m`) |
| IDs do dispositivo ou outros | Sim (id aleatório do navegador, gravado só como hash com sal) | Não, para quem envia foto | Não | Prevenção de fraude, segurança (limites diários) | `contrib/client.ts` `deviceId`, `config.ts` `hashDevice` |
| Atividade no app › Outro conteúdo gerado pelo usuário | Legenda opcional (até 140) | Sim | Não | Funcionalidade do app | `checkCaption` |

Compartilhamento: nenhum com terceiros para fins próprios. Google Cloud
Vision (análise de conteúdo e rostos) e Cloudflare Turnstile (anti-robô)
são prestadores de serviço do projeto. A foto aprovada é **publicada** na
página do atrativo com licença CC BY 4.0 (D2), e isso é dito no envio.
Exclusão: pedido pelo contato da política (`PRIVACY_CONTACT_EMAIL`, hoje
`adm@triovia.org` em `/atrativos/privacidade` e `/atrativos/termos`), informando a data e o
atrativo (não há conta).

Enviado na Play Console em 15/12/2026: coleta = Sim; criptografia em trânsito
= Sim; criação de conta = "não permite"; exclusão de dados sem conta = Sim
(`https://guia.triovia.org/atrativos/privacidade`; a legada `/privacidade` redireciona permanentemente); os quatro tipos acima, nenhum
compartilhado, todos opcionais, localização efêmera.

Respostas propostas (antes das contribuições):

1. **O app coleta ou compartilha algum dos tipos de dados exigidos?** Não. A localização usada por "Perto de mim" é processada só no aparelho e não sai dele, o que a Play não conta como coleta; mesmo assim a política de privacidade explica o uso, porque o Chrome mostra o pedido de permissão dentro do app.
2. **Os dados são criptografados em trânsito?** Sim (HTTPS é obrigatório para a TWA verificar o domínio).
3. **Há como pedir exclusão de dados?** Não se aplica: não há conta nem dados do usuário guardados pelo app.
4. **Política de privacidade:** URL obrigatória: `https://guia.triovia.org/atrativos/privacidade` (legada `/privacidade` → redirect permanente). Responsável decidido: TrioVia (CNPJ 70.750.195/0001-72), contato `adm@triovia.org`, encarregado Rafael. Falta verificar logs/IP reais e retenção (sugerido 30 dias) antes de (re)enviar questionários — PLAY-3.

Pontos a confirmar antes de enviar (podem mudar a resposta 1):

- [ ] Registros de acesso do servidor (Traefik/Dokploy guardam IP?), por quanto tempo e para quê. Se guardarem IP além do processamento momentâneo, rever a resposta com o texto de ajuda da Play sobre dados processados de forma efêmera.
- [ ] Se o item B ou outra frente adicionar análise (ex.: Search Console é só do lado do Google; não muda nada; um script de análise no site muda).
- [ ] Se `/fila` entrar na TWA: notificações e código do grupo passam a existir no aparelho (ver §9).
- [ ] Se a In-App Review API for incluída (§10): ela não envia dados do app ao projeto, mas a biblioteca precisa ser declarada nas dependências.
- [ ] Declaração de acesso a dados pela própria TWA/Chrome: o Chrome é o navegador do usuário; a ficha declara só o que o app (wrapper + site) coleta.

## 9. TWA e Digital Asset Links — checklist

### Decisões antes de começar

- [x] **Origem pública:** `guia.triovia.org` (decidido em 14/12/2026; a raiz desse host redireciona para `/atrativos`, ver `hub/next.config.mjs`). A TWA verifica a origem inteira, não um caminho. Hoje a raiz `/` do hub é o painel operacional e `/tv`, `/login` e `/pagamentos` estão no mesmo domínio. Recomendação: servir as páginas públicas em uma origem própria do turista (subdomínio só com `/atrativos`, `/api/atrativos/situacao` e os arquivos públicos) ou redirecionar `/` para `/atrativos` nessa origem. Não colocar o domínio do painel nesta ficha.
- [x] **Nome do pacote** `org.triovia.jalapao.atrativos` (decidido em 14/12/2026): diferente de `br.gov.to.jalapao.jalapao_monitor`; usar um domínio que o projeto controle; ele não pode ser trocado depois de publicado.
- [x] **Conta de desenvolvedor** na Play: conta do mantenedor (decidido em 14/12/2026). Abrir conta e aceitar termos é passo dele.
- [x] **Escopo da 1ª versão (PLAY-2, 2026-12-19):** só `/atrativos` (+ contribuições de foto se já ligadas em produção e declaradas). `/fila` e `/conta` ficam para versão posterior, com formulário de dados revisado.

### Site (repositório `hub/`)

- [x] Criar o manifesto (feito na #268 em `/atrativos/manifest.webmanifest`) com `name: "Atrativos do Jalapão"`, `short_name: "Jalapão"`, `start_url: "/atrativos"`, `scope: "/atrativos"`, `display: "standalone"`, `theme_color: "#9C4A1E"` (mesmo do `viewport` atual), `background_color: "#FAF6F3"` (cor `jalapao-ground` de `hub/tailwind.config.ts`), `lang: "pt-BR"`, ícones 192 e 512 px, inclusive `purpose: "maskable"`.
- [x] Ligar o manifesto só no layout de `/atrativos`, sem afetar `/fila`, `/tv` e o painel.
- [x] Publicar `/.well-known/assetlinks.json` (rota pronta na #268; `TWA_PACKAGE`/`TWA_SHA256_FINGERPRINTS` têm padrão público no compose do Dokploy — confirmar a resposta ao vivo na origem) na raiz da origem escolhida, com `Content-Type: application/json`, HTTP 200, sem redirecionamento:

```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": {
    "namespace": "android_app",
    "package_name": "org.triovia.jalapao.atrativos",
    "sha256_cert_fingerprints": ["<SHA256_DA_CHAVE_DE_ASSINATURA_DO_APP_NA_PLAY>"]
  }
}]
```

- [x] Usar a impressão digital da **chave de assinatura do app gerenciada pela Play** e a da chave de upload, ambas públicas e versionadas como padrão no compose/README da TWA (confirmar no assetlinks ao vivo). Origem do requisito: (Play Console → Integridade do app), e incluir também a da chave de upload se for testar o APK assinado localmente. Nenhuma chave privada entra no repositório.
- [x] Página de erro sem rede no escopo da TWA (#268: `/atrativos/offline`, servida pelo `hub/public/sw-atrativos.js` quando a navegação falha) (hoje, sem rede, a página mantém o último dado e o horário dele; a abertura do app sem rede ainda mostraria o erro do Chrome).
- [x] Coordenar com o item B: `robots.txt` não pode bloquear `/.well-known/` (liberado na #268, junto com `/privacidade`).

### Projeto Android (Bubblewrap)

- [x] Projeto em `apps/tourist-twa/` (#268), fora do projeto Flutter, com `twa-manifest.json` apontando para `https://guia.triovia.org/atrativos/manifest.webmanifest`. Comandos no README da pasta.
- [x] Conferir (depois das decisões) `packageId`, `host`, `startUrl=/atrativos`, `themeColor`, `navigationColor`, ícones e `fallbackType` (custom tabs) — conferido em `apps/tourist-twa/twa-manifest.json` na main `6bd1a2e`: `org.triovia.jalapao.atrativos`, `guia.triovia.org`, `/atrativos`, `#9C4A1E`/`#FAF6F3`, custom tabs.
- [x] `targetSdkVersion` no mínimo exigido pela Play na data do envio — aceito no envio da 1.0.3/10003, aprovada na faixa fechada Alpha em 2026-12-20 (estado em `docs/operations/ESTADO_E_RETOMADA.md`). Revalidar a cada novo envio.
- [x] Gerar AAB; chave de upload guardada fora do repositório e fora de qualquer documento — AAB da 1.0.3/10003 gerado e aprovado na faixa fechada Alpha em 2026-12-20; nenhuma chave no repositório.

### Verificação

- [x] Ferramenta oficial do Google: `https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://guia.triovia.org&relation=delegate_permission/common.handle_all_urls` deve listar o pacote — confirmado em 2026-12-19/20: assetlinks ao vivo com 3 fingerprints e Google DAL API confirmando o pacote (comentário de evidência na #268).
- [x] Instalar o AAB de teste interno e confirmar que **não aparece barra de endereço**. Se aparecer, o Asset Links falhou — provado no tablet B em 2026-12-19: após corrigir o fingerprint da assinatura Play no assetlinks e reinstalar pela Play Store (1.0.1/10001), o app reabriu sem barra (comentário de evidência na #268). Ressalva: modo avião presencial/USB segue pendente.
- [ ] Testar em aparelho com e sem Chrome atualizado; testar link externo do Google Maps abrindo fora da TWA.
- [ ] Faixa de teste fechado → produção conforme PLAY-1 e [`PLAY_TESTE_FECHADO_CHECKLIST.md`](./PLAY_TESTE_FECHADO_CHECKLIST.md): confirmar sujeição aos 12 testadores/14 dias, recrutar 15–18 testadores reais e só então pedir produção. Nenhuma publicação/submissão por agente.

## 10. Plano mensal de retroalimentação

Ciclo de 1 mês, revisado na primeira semana de cada mês pelo mantenedor.
Começa depois que a ficha estiver no ar e o `sitemap.xml` (item B) estiver em produção.

| Fonte | O que olhar | Pergunta que responde | Ação possível |
|---|---|---|---|
| **Google Search Console** (propriedade da origem pública) | Consultas que trazem gente para `/atrativos`, cliques, impressões, CTR, páginas indexadas, erros de dados estruturados (depois do item B) | Que palavras o turista usa para procurar os atrativos? | Ajustar descrição curta e completa com os termos que o turista usa de verdade; corrigir página não indexada |
| **Experimentos da ficha da loja** (Play Console) | Visitantes da ficha, taxa de conversão em instalação, por variante | Qual título, descrição curta, ícone ou arte converte melhor? | Testar **um elemento por vez**, 50/50, até o Console indicar resultado; aplicar o vencedor e registrar |
| **In-App Review API** | Notas e comentários na Play | O app ajudou na visita? | Responder comentários; levar problemas recorrentes para issues |
| **Painéis da Play** (aquisição, falhas e ANRs) | Origem das instalações, desinstalações, falhas | O wrapper está estável? | Corrigir antes de novo experimento |
| **Questionário de utilidade** do piloto (marco M15, `docs/operations/PILOT_PLAN.md`) | Respostas de turistas e agências | A informação pública é útil? | Insumo para a pesquisa, separado das métricas da loja |

Ordem sugerida dos experimentos (um por mês):

1. Descrição curta (§2: principal × alternativa).
2. Arte de destaque (opção A × opção B do §7).
3. Ordem das capturas (situação ao vivo primeiro × filtro primeiro).
4. Título (`Atrativos do Jalapão` × `Jalapão Agora: atrativos`). Mudar título por último, porque afeta a busca.

Sobre a In-App Review numa TWA: a API é nativa do Android e o Bubblewrap não
a oferece pronta. Exige código nativo no projeto da TWA e um gatilho vindo da
página (por exemplo, após a terceira visita a páginas de atrativos, nunca
logo na abertura e nunca condicionado a nota). Fica **em desenvolvimento**
até haver esse código; até lá, só o link da ficha.

Registro: cada ciclo vira uma linha em `docs/product/PLAY_STORE_LISTING.md`
(seção abaixo) com data, o que foi testado, resultado e decisão.

| Mês | Experimento | Resultado | Decisão |
|---|---|---|---|
| — | — | — | — |

## 11. O que não entra (regras)

- Nenhum IP, URL de admin, chave, PIN, impressão digital de chave privada ou token neste documento, nas capturas ou na ficha.
- Nenhum nome ou foto de turista ou de monitor; nenhum dado de pagamento.
- Nenhum número de visitação, de atrativos ou de usuários que não venha de uma fonte datada.
- Nada é publicado, enviado ou aceito no Play Console por agente: criar conta, aceitar termos, preencher a declaração de dados e enviar a ficha são passos do mantenedor.

## 12. Contagem de caracteres

Contado com Python (`len()` sobre o texto exato, contando acentos como 1 caractere e quebras de linha como 1):

| Campo | Limite | Caracteres |
|---|---|---|
| Título | 30 | 20 |
| Descrição curta | 80 | 76 |
| Descrição curta (alternativa) | 80 | 77 |
| Descrição completa (bloco do §3) | 4000 | 2293 |

## 13. Fontes

| Dado | Arquivo |
|---|---|
| Títulos, textos e selos das páginas | `hub/src/app/atrativos/layout.tsx`, `page.tsx`, `[id]/page.tsx`, `hub/src/components/atrativos/LiveSituation.tsx` |
| Regras de situação, melhor horário, dicas, link de mapa | `hub/src/lib/public-attractions.ts` |
| Tipos de atrativo publicados | `hub/src/lib/public-attraction-types.ts` |
| Fotos, autores e licenças | `hub/src/data/place-media.json`, `ops/places-media/principal-photos.tsv` |
| Governança pública (CLPI) | `docs/contracts/public-place-content.md` |
| Fila no celular e Web Push pendente | `docs/contracts/queue-notification.md`, `hub/public/sw-queue.js` |
| App de campo e distribuição por MDM | `android/app/build.gradle.kts`, `docs/operations/HEADWIND-MDM-SETUP.md` |
| Instituições do projeto | `README.md` |
| Marco de utilidade para turista | `docs/operations/PILOT_PLAN.md`, `docs/operations/ROADMAP.md` (M3) |
