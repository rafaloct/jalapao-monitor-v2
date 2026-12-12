# Ficha de adesão do atrativo

- **Status:** `PROPOSTA` — modelagem de produto. Nada aqui está implementado:
  não existe formulário, collection nem rota de adesão no código.
- **Esquema executável:** [`schema/ficha-adesao-atrativo.schema.json`](./schema/ficha-adesao-atrativo.schema.json)
  (JSON Schema 2020-12, mesmo dialeto de `docs/contracts/schema/`).
- **Base de comparação:** `docs/POCKETBASE_SCHEMA.md` na branch `develop`
  (`8aef33d`, 12/12/2026), mais as migrations em `ops/pocketbase/pb_migrations/`
  e as páginas públicas `hub/src/app/atrativos/` (estas existem em `main`, ainda
  não em `develop`).
- **Contratos relacionados:** `docs/contracts/public-place-content.md`
  (o que pode ser público), `docs/research/NORMAS-VERIFICADAS-JALAPAO.md`
  (normas vigentes), collection `normative_capacities` (AUD-2), CLPI (AUD-5).

## 1. Para que serve

A ficha é o que o dono ou gestor de um atrativo preenche para entrar no
Jalapão Monitor. Ela junta, num só lugar, dados que hoje estão espalhados entre
`places`, `normative_capacities`, `ticket_products` e arquivos estáticos do Hub
(`hub/src/data/*.json`, `ops/places-media/*`), e acrescenta o que ainda não
existe: documento do responsável, termos aceitos, licença de cada foto, câmera
e vínculo com o Google Business.

Princípios:

1. **Privado por padrão.** Documento (CPF/CNPJ), e-mail, telefone e nome do
   responsável nunca vão para o site. Só sai o que a coluna "Site" marca.
2. **Nada inventado.** O site mostra o que o dono declarou e o que foi
   verificado. Campo vazio não vira texto genérico (mesma regra de
   `hub/src/data/README.md` e do contrato `public-place-content.md` §6).
3. **Limite de visitação não é capacidade ambiental.** O número declarado
   aparece como "limite de visitação" (contrato §1-3).
4. **Comunidade decide sobre comunidade.** Atrativo de comunidade tradicional
   segue o fluxo CLPI (AUD-5): sem deliberação aprovada, não há página pública.
5. **CADASTUR nunca é bloqueante** para associação comunitária
   (IN SECTUR-TO nº 002/2022, art. 2º, parágrafo único).

## 2. Como ler as tabelas

- **Obrig.:** `sim` (a ficha não é enviada sem ele), `não`, ou `cond.`
  (obrigatório quando a condição da coluna Notas vale).
- **Site:** onde o campo aparece no site público.
  - `card` = cartão da lista `/atrativos` (título, subtítulo, tipo, município,
    imagem, situação agora — `buildAttractionCard`).
  - `detalhe` = página `/atrativos/[id]`.
  - `JSON-LD` = dados estruturados `TouristAttraction` da página de detalhe
    (**em desenvolvimento** em outra frente; ainda não está no código).
  - `—` = só uso interno (gestão, auditoria, contato). Nunca público.
- **Hoje:** onde o dado vive atualmente, ou `falta`.

## 3. Bloco A — Identificação

| Campo | Obrig. | Site | Hoje | Notas |
|---|---|---|---|---|
| `nome_atrativo` | sim | card, detalhe, JSON-LD `name` | `places.name` | Nome como o visitante conhece. O título editorial pode ser ajustado em `place-media.json` (`titulo`) |
| `tipo` | sim | card, detalhe | `places.type` | Um dos 10 tipos de `places.type` |
| `documento.tipo` | sim | — | falta | `cpf` ou `cnpj` |
| `documento.numero` | sim | — | falta | Só dígitos (11 ou 14). Dado pessoal: guardar fora de `places` (ver §11) |
| `razao_social_ou_nome` | sim | — | falta | Nome do titular do documento |
| `responsavel.nome` | sim | — | `places.owner_name` | Pessoa que responde pelo atrativo no projeto |
| `responsavel.funcao` | não | — | falta | Ex.: proprietário, gerente, presidente da associação |
| `contato.telefone` | sim | — | `places.contact_phone` | Formato E.164 (`+55...`) |
| `contato.whatsapp` | não | — | falta | `true` se o telefone aceita WhatsApp |
| `contato.email` | não | — | falta | Para envio do termo e avisos do projeto |
| `cadastur` | não | — | falta | Opcional; nunca bloqueia a adesão |
| `associacao_comunitaria` | cond. | — | `places.community_association_id` | Obrigatório quando `requer_clpi = true`. Slug de `community_associations` |
| `requer_clpi` | sim | — (controla se há página) | `places.requires_community_approval` | Atrativo em território de comunidade tradicional |

## 4. Bloco B — Localização

| Campo | Obrig. | Site | Hoje | Notas |
|---|---|---|---|---|
| `municipio.nome` | sim | card, detalhe, JSON-LD `address.addressLocality` | `hub/src/data/place-municipio.json` (derivado da coordenada, fora de `places`) | Declarado pelo dono e conferido com a malha IBGE |
| `municipio.codigo_ibge` | sim | — | falta | 7 dígitos, mesmo padrão de `origins.kind = municipio` |
| `coordenadas.latitude` | sim | detalhe (link de mapa), JSON-LD `geo` | `places.latitude` | Validação atual do schema: -30 ≤ lat ≤ 10 |
| `coordenadas.longitude` | sim | detalhe (link de mapa), JSON-LD `geo` | `places.longitude` | Validação atual: -60 ≤ long ≤ -40 |
| `coordenadas.origem` | sim | — | falta | `gps_no_local`, `mapa`, `informado` — para saber quanto confiar |
| `referencia_acesso` | não | detalhe | falta | Texto curto de como chegar (estrada, ponto de referência). Texto livre: revisar antes de publicar |
| `regiao_roteiro` | não | detalhe | falta | Ex.: "Circuito Dunas" (contrato §3 `region`) |
| `residencia_privada_no_local` | sim | — (controla visibilidade) | `places.public_layer_visibility` | `true` → `blocked_private_residence`, sem ponto público |

> **Decisão pendente sobre `geo`:** o contrato `public-place-content.md` §3
> trata latitude/longitude como classe `operacional` (fora do documento público),
> e hoje só os atrativos da lista curada do mapa público ganham link de ponto
> exato (`mapLinkFor`). O JSON-LD em desenvolvimento prevê `geo`. Esta ficha
> pede o consentimento `termos.publicar_coordenadas` para que o dono decida;
> sem ele, o JSON-LD deve omitir `geo` e o mapa fica na busca por nome.

## 5. Bloco C — Operação

| Campo | Obrig. | Site | Hoje | Notas |
|---|---|---|---|---|
| `horarios[]` | sim | detalhe, JSON-LD `openingHoursSpecification` | `places.operating_hours` (texto livre, ex. `"08:00-18:00"`) | Lista por dia da semana: `dia`, `abre`, `fecha` (HH:MM, hora de Brasília — `docs/TIMEZONE_POLICY.md`). Hoje a página não exibe o horário de funcionamento; o bloco "Melhor horário" vem de `lib/jalapao-clusters.ts` |
| `horario_observacao` | não | detalhe | falta | Ex.: "fecha na cheia". Texto livre: revisar |
| `ingressos[]` | cond. | detalhe, JSON-LD `offers` | `ticket_products` (em `main`, migration PAY-9); preço de referência em `ops/places-media/precos-referencia.json` (pesquisa web, não declarado pelo dono) | Cada item: `nome`, `categoria` (`inteira`, `meia`, `isento`, `pacote`), `preco_centavos`, `motivo_isencao`. Obrigatório com pelo menos um item quando `entrada_gratuita = false` |
| `entrada_gratuita` | sim | detalhe, JSON-LD `isAccessibleForFree` | falta | |
| `taxas_externas_cientes` | não | — | falta | Marca que o dono sabe de taxa municipal cobrada à parte (ex.: TTS de Mateiros citada em `precos-referencia.json`). Não é preço do atrativo |
| `capacidade_simultanea` | sim | detalhe (como "limite de visitação") | `places.capacity_total` | Pessoas ao mesmo tempo no recurso |
| `cota_diaria` | não | detalhe | `normative_capacities.capacity_daily` | Só quando há norma ou licença |
| `turnos[]` | não | detalhe | `normative_capacities.capacity_shifts` | `inicio`, `fim`, `limite` |
| `max_visitantes_por_condutor` | não | detalhe | `normative_capacities.max_pax_per_guide` | |
| `exige_condutor` | sim | detalhe | falta | Regra `guide_required` do contrato §6 |
| `tempo_permanencia_min` | não | detalhe | falta | Ex.: tempo na água do fervedouro (regra `cycle_minutes`) |
| `orgao_gestor` | sim | — | `normative_capacities.managing_authority` | Mesmo enum: `pej_naturatins`, `apa_jalapao`, `municipio_mateiros`, `municipio_sao_felix`, `comunidade_ascofagaita`, `privado` |
| `norma_naturatins.situacao` | sim | — | `normative_capacities.capacity_status` | `normativa_vigente`, `licenca_ambiental`, `estimativa_operacional`, ou `nao_se_aplica` (novo valor, só na ficha) |
| `norma_naturatins.referencia` | cond. | — | `normative_capacities.source_norm` | Obrigatório quando a situação é `normativa_vigente` ou `licenca_ambiental`. Ex.: número da licença ou da IN |
| `norma_naturatins.validade` | não | — | `normative_capacities.effective_until` (fim de vigência) | Data de vencimento da licença |
| `regras_visita[]` | não | detalhe | falta (a página usa dicas genéricas por tipo, `responsibleVisitTips`) | `codigo` do contrato §6 (`no_sunscreen`, `no_pets`, `no_drone`...) e `texto`. Texto livre: revisar |
| `acessibilidade[]` | não | detalhe | falta | `recurso` e `estado` do contrato §6. `unknown` é resposta válida |
| `infraestrutura[]` | não | detalhe | falta | `recurso` e `estado` do contrato §6 |

## 6. Bloco D — Mídia

| Campo | Obrig. | Site | Hoje | Notas |
|---|---|---|---|---|
| `descricao_curta` | sim | card (subtítulo) | `place-media.json` `subtitulo` | Até 120 caracteres. Revisão editorial antes de publicar |
| `descricao` | sim | detalhe, JSON-LD `description` | `places.description` e `place-media.json` `descricao` | Até 600 caracteres. Sem superlativos nem fatos não verificáveis (regra de `place-copy.json`) |
| `fotos[]` | não | card e detalhe (imagem), JSON-LD `image` só quando `visual.kind === 'photo'` | `places.image` (IMG-1, uma foto) e `places.photo_ids`; crédito e licença em `place-media.json` | Até 10 fotos. Sem foto, o site usa o ícone ou o gradiente do tipo — o fallback não muda |
| `fotos[].arquivo` | sim (por foto) | — | `places.image` | JPEG, PNG ou WebP, até 5 MB (limite do campo IMG-1) |
| `fotos[].principal` | sim (por foto) | — | implícito (`1_principal.jpg` em `ops/places-media/principal-photos.tsv`) | No máximo uma foto principal |
| `fotos[].autor` | sim (por foto) | detalhe ("Foto: ...") | `place-media.json` `foto.autor` | |
| `fotos[].fonte` | não | — | `place-media.json` `foto.fonte_nome`/`fonte_url` | |
| `fotos[].licenca` | sim (por foto) | detalhe | `place-media.json` `foto.licenca` | Sem licença registrada, a foto não é publicada |
| `fotos[].tem_pessoas_identificaveis` | sim (por foto) | — | falta | `true` exige autorização de imagem das pessoas (fica com o dono, fora do sistema) |
| `camera.tem_camera` | sim | — | falta | |
| `camera.tipo` | cond. | — | falta | Obrigatório se `tem_camera`. `youtube`, `snapshot`, `rtsp` (relay) ou `outro`. Ver ADR de mídia do dia e câmera ao vivo (em elaboração em outra frente) |
| `camera.link` | cond. | detalhe (futuro) | falta; a ADR em elaboração prevê `places.live_source` | Obrigatório se `tipo = youtube` ou `snapshot`. Para `rtsp`, o endereço da câmera **não** entra na ficha: é combinado com a equipe técnica e nunca exibido |
| `camera.enquadra_pessoas` | cond. | — | falta | Obrigatório se `tem_camera`. `true` exige `termos.lgpd_imagem_visitantes` |
| `internet.disponivel` | sim | — | falta | Define se câmera e sincronização em tempo real são viáveis |
| `internet.tipo` | cond. | — | falta | `fibra`, `radio`, `satelite`, `movel_4g`, `movel_3g`, `outro` |
| `internet.qualidade` | não | — | falta | `estavel`, `instavel`, `so_em_parte_do_dia` |

## 7. Bloco E — Termos

| Campo | Obrig. | Site | Hoje | Notas |
|---|---|---|---|---|
| `termos.adesao_versao` | sim | — | falta | Versão do termo de adesão aceito (o texto do termo não faz parte desta ficha) |
| `termos.adesao_aceito_em` | sim | — | falta | Data e hora em UTC |
| `termos.publicacao_autorizada` | sim | — (controla se há página) | falta | Autoriza mostrar nome, descrição, horário, preços e fotos no site |
| `termos.publicar_coordenadas` | sim | — (controla `geo`) | falta | Ver decisão pendente do §4 |
| `termos.lgpd_imagem_visitantes` | cond. | — | falta | Obrigatório (`true`) se a câmera puder mostrar visitantes. Compromete o dono a sinalizar a captação no local |
| `termos.lgpd_imagem_versao` | cond. | — | falta | Versão do termo de imagem, junto do aceite acima |
| `termos.declaracao_veracidade` | sim | — | falta | O responsável marca **ele mesmo** que os dados são verdadeiros |

## 8. Bloco F — Google Business

| Campo | Obrig. | Site | Hoje | Notas |
|---|---|---|---|---|
| `google_business.url` | não | JSON-LD `sameAs` | falta | Link público do perfil. Aceitar só `https://` em domínio do Google (`google.com`, `maps.app.goo.gl`, `g.page`) |
| `google_business.usar_horarios` | não | — | falta | Se o dono prefere que a equipe copie os horários do perfil (conferência manual) |

## 9. O que cada parte do site usa

| Parte do site | Campos da ficha |
|---|---|
| **Card** (`/atrativos`) | `nome_atrativo`, `tipo`, `municipio.nome`, `descricao_curta`, foto principal (com o fallback por tipo) |
| **Página de detalhe** (`/atrativos/[id]`) | tudo do card + `descricao`, crédito e licença da foto, `horarios[]`, `horario_observacao`, `ingressos[]`, `entrada_gratuita`, `capacidade_simultanea` (rótulo "limite de visitação"), `cota_diaria`, `turnos[]`, `exige_condutor`, `tempo_permanencia_min`, `regras_visita[]`, `acessibilidade[]`, `infraestrutura[]`, `referencia_acesso`, `regiao_roteiro`, link de mapa |
| **JSON-LD** `TouristAttraction` (em desenvolvimento) | `name` ← `nome_atrativo`; `description` ← `descricao`; `geo` ← `coordenadas` (só com `publicar_coordenadas`); `address.addressLocality` ← `municipio.nome`, `addressRegion` = `TO`; `openingHoursSpecification` ← `horarios[]`; `offers`/`isAccessibleForFree` ← `ingressos[]`/`entrada_gratuita`; `image` ← foto principal só quando `visual.kind === 'photo'`; `sameAs` ← `google_business.url` |
| **Nunca público** | `documento.*`, `razao_social_ou_nome`, `responsavel.*`, `contato.*`, `cadastur`, `orgao_gestor`, `norma_naturatins.*`, `camera.*` (exceto o futuro player), `internet.*`, `termos.*`, `fotos[].tem_pessoas_identificaveis` |

Hoje a página de detalhe ainda não mostra horário de funcionamento, preços,
regras específicas, acessibilidade nem infraestrutura: esses campos passam a
ter destino quando a página for ampliada.

## 10. Comparação com a collection `places`

Fonte: `docs/POCKETBASE_SCHEMA.md` em `develop` `8aef33d`. A seção `places`
desse arquivo é igual em `main`.

### 10.1 Já existe em `places`

`name`, `type`, `latitude`, `longitude`, `capacity_total`, `owner_name`,
`contact_phone`, `status`, `description`, `operating_hours` (texto livre),
`photo_ids`, campos CLPI (`requires_community_approval`,
`community_approval_status`, `community_association_id`,
`community_approval_record_id`, `community_approved_by`,
`community_approved_at`) e `public_layer_visibility`.

### 10.2 Existe nas migrations, mas não está documentado em `POCKETBASE_SCHEMA.md`

| Campo | Migration | Uso |
|---|---|---|
| `image` | `1796700000_img1_places_image.js` | Foto principal (file, 1 arquivo, 5 MB, thumbs 160x160 e 480x480) |
| `payments_mode` | `1795800000_pay4_tickets.js` | `off`, `external`, `mp_link` |
| `ticket_pubkey` | `1795800000_pay4_tickets.js` | Chave pública do ticket TLP1 |

Sugestão: documentar os três na seção `places` em um PR à parte (este PR não
altera `POCKETBASE_SCHEMA.md`).

### 10.3 Existe, mas fora de `places`

| Dado da ficha | Onde está |
|---|---|
| Município | `hub/src/data/place-municipio.json` (derivado da coordenada pela malha IBGE) |
| Título, subtítulo, descrição editorial, autor/fonte/licença da foto | `hub/src/data/place-media.json`, gerado por `ops/places-media/import_pack.py` |
| Preço de referência | `ops/places-media/precos-referencia.json` (pesquisa em sites de viagem, com fontes e confiança; não é declaração do dono) |
| Categorias de ingresso e preço por pessoa | `ticket_products` (`category`, `price_cents`, `exemption_reason`) — em `main` |
| Cota diária, turnos, condutor, órgão gestor, norma, fim de vigência | `normative_capacities` |

### 10.4 O que falta

| Campo da ficha | Proposta de destino |
|---|---|
| `documento.tipo`, `documento.numero`, `razao_social_ou_nome`, `responsavel.funcao`, `contato.email`, `contato.whatsapp`, `cadastur` | Nova collection restrita de adesão (ex.: `place_enrollments`), ligada a `places.id` |
| `municipio.codigo_ibge` | `places.municipality_ibge` (substitui a derivação estática) |
| `coordenadas.origem`, `referencia_acesso`, `regiao_roteiro` | `places` |
| `horarios[]` estruturado, `horario_observacao` | `places.opening_hours` (json); manter `operating_hours` como texto legado |
| `entrada_gratuita` | `places` |
| `exige_condutor`, `tempo_permanencia_min`, `regras_visita[]`, `acessibilidade[]`, `infraestrutura[]` | `place_content` do contrato `public-place-content.md` §9 (ainda não implementado) |
| `norma_naturatins.situacao = nao_se_aplica` | Novo valor; hoje `capacity_status` não tem como dizer "não precisa de licença" |
| Licença, autor e pessoas identificáveis **por foto** | Hoje só a foto principal tem crédito (em JSON estático). Precisa de registro por foto, junto do arquivo |
| `camera.*` | A ADR de câmera ao vivo em elaboração prevê `places.live_source`; `camera.enquadra_pessoas` e os detalhes técnicos ficam na collection de adesão |
| `internet.*` | Collection de adesão |
| `termos.*` | Collection de adesão, append-only (cada aceite é um registro novo com versão e data UTC) |
| `google_business.url` | `places.google_business_url` |

### 10.5 Mudanças em andamento que tocam este tema

- **ADR de mídia do dia e câmera ao vivo** (outra frente): deve propor a
  collection `place_daily_media` e o campo `places.live_source`. Os campos
  `camera.*` desta ficha foram pensados para alimentar esse campo.
- **JSON-LD `TouristAttraction`** em `hub/src/app/atrativos/[id]/page.tsx`
  (outra frente): a coluna "Site → JSON-LD" acima segue os campos pedidos lá
  (nome, descrição, geo, município, horário, preço de referência, imagem só
  com foto).

## 11. Privacidade e LGPD

- CPF, CNPJ de MEI, e-mail e telefone são dados pessoais do responsável.
  Ficam numa collection com leitura só para gestor, coordenador e admin,
  nunca na projeção pública.
- **Ponto de atenção:** a tabela de regras de `POCKETBASE_SCHEMA.md` indica que
  `places` é listável pelo público (só esconde `blocked_private_residence` e
  `restricted_community`). Isso expõe `owner_name` e `contact_phone` a quem
  consultar a API. Recomendação: mover esses dois campos para a collection de
  adesão ou restringir a leitura deles.
- Foto com visitante identificável só entra com autorização de imagem. A
  câmera que enquadra visitantes exige sinalização no local e o termo de imagem.
- Os termos são aceitos pelo próprio responsável no formulário; o sistema só
  registra a versão e o momento do aceite.

## 12. Perguntas em aberto

1. `geo` no JSON-LD: publicar coordenada para todo atrativo que consentir, ou
   manter a regra atual (só lista curada)?
2. A collection de adesão deve se chamar `place_enrollments` ou seguir outro
   nome do projeto?
3. Preço declarado pelo dono substitui o preço de referência pesquisado, ou os
   dois convivem com rótulos diferentes?
4. Quem revisa os textos livres (descrição, regras, referência de acesso) antes
   de publicar, e em que tela?
