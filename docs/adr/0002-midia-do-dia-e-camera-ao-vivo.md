# ADR 0002 — Mídia do dia e câmera ao vivo por atrativo

- **Status:** `PROPOSTA` — especificação para revisão do mantenedor. **Nada aqui
  está implementado nem autorizado para implementação.** A aceitação desta ADR
  deve apontar o commit/versão revisado (`AGENTS.md`, regra 2).
- **Data:** 2026-12-12
- **Base de evidência:** `main @ a0409a2` (hub público `/atrativos`, outbox
  SYNC-01, Terraform `ops/gcp/foundation/`, pacote `ops/places-media/`).
  Branch da proposta criada a partir de `develop @ 606d0b5`.
- **Escopo:** foto do dia enviada pelo tablet do atrativo e câmera ao vivo
  opcional, exibidas no card e na página de detalhe de `/atrativos`.
  Monitoramento turístico apenas; cartografia/DRP é outro domínio.
- **Relaciona-se com:** [`../contracts/media-snapshot.md`](../contracts/media-snapshot.md)
  (`PROPOSED`, `BLOCKED`), [`../contracts/public-place-content.md`](../contracts/public-place-content.md),
  [`../contracts/moment-of-day.md`](../contracts/moment-of-day.md) (contrato
  executável futuro da v1 somente-foto),
  [`../security/THREAT_MODEL.md`](../security/THREAT_MODEL.md) §3.5,
  [`../security/RETENTION_POLICY.md`](../security/RETENTION_POLICY.md) R8 / D2 / D3,
  [`../security/ACCESS_MATRIX.md`](../security/ACCESS_MATRIX.md),
  [`../contracts/community-clpi-vault.md`](../contracts/community-clpi-vault.md),
  [`../operations/DEVICE_INVENTORY.md`](../operations/DEVICE_INVENTORY.md),
  [`../contracts/device-heartbeat.md`](../contracts/device-heartbeat.md),
  [`../TIMEZONE_POLICY.md`](../TIMEZONE_POLICY.md) e
  [`0001-authoritative-backend.md`](./0001-authoritative-backend.md).
- **Schema:** collection nova `place_daily_media` e campo `places.live_source`
  descritos em [`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md) como
  **propostos (sem migration)**.
- **Navegação de execução:** o
  [`contrato do Momento do dia`](../contracts/moment-of-day.md) estreita a
  primeira entrega para foto enviada pelo operador com moderação manual. Vídeo
  e câmera ao vivo continuam nesta ADR como alternativas futuras, não como
  dependência da v1.

---

## 0. Leitura rápida

| Pergunta | Resposta proposta |
|---|---|
| Como a foto sai do tablet? | Fila offline na outbox SYNC-01 (prioridade P1, mídia) → Cloud Function autenticada por chave de dispositivo emite URL assinada V4 → `PUT` direto no Cloud Storage |
| O que acontece com a foto no servidor? | Function de processamento remove EXIF/GPS (reencode), recorta 16:9, gera 3 tamanhos e consulta o Cloud Vision; com pessoa/rosto detectado a foto fica `pendente` de moderação |
| Onde fica registrada? | `place_daily_media` no PocketBase (metadados); bytes só no bucket `daily/` |
| Por quanto tempo? | 30 dias (lifecycle do bucket + expiração do registro) |
| Câmera ao vivo? | Três opções avaliadas; recomendação registrada: **snapshot periódico sem histórico** como padrão, MediaMTX só em piloto, YouTube só se o mantenedor aceitar a exceção de arquivamento (§8) |
| O que o card mostra? | Ao vivo > foto do dia > foto principal > ilustração, sempre 16:9, nunca vazio (§9) |
| Quanto custa? | Foto do dia: ~US$ 2/mês (10 atrativos) e ~US$ 14/mês (50). Câmera: de ~US$ 0 (YouTube) a centenas de dólares (MediaMTX com audiência) — §10 |
| O que bloqueia a aceitação? | Conflito com a proibição de detecção facial do `media-snapshot.md` §1.2.2, protocolo de privacidade de mídia (#95) e decisões D2/D3 (§11 e §13) |

---

## 1. Contexto

### 1.1 O que existe hoje (observado em `main @ a0409a2`)

- **Tablets Flutter offline-first.** As escritas vão para a outbox
  transacional `lib/db/outbox_store.dart` (SYNC-01, Drift/SQLite) e drenam para
  o PocketBase em ordem causal. A outbox já reserva uma prioridade para mídia:
  `priorityMetadata = 0` (P0) drena antes de `priorityMedia = 1` (P1). O app
  já depende de `image_picker`.
- **PocketBase** é o backend autoritativo atual. A foto principal de cada
  atrativo fica no campo de arquivo `places.image` (enviada por
  `ops/places-media/upload_principal.sh`; o Hub pede miniatura com
  `?thumb=`). Esse campo é usado pelo código, mas não consta da tabela de
  `places` em `POCKETBASE_SCHEMA.md` (lacuna registrada aqui, tratada no item
  de adesão de atrativos, fora desta ADR).
- **Hub público** em `hub/src/app/atrativos` escolhe o visual do atrativo em
  `pickAttractionVisual()` (`hub/src/lib/public-attractions.ts`):
  `photo` (foto principal) → `icon` (ícone do pacote sobre gradiente) →
  `gradient` (gradiente por tipo), desenhado por
  `hub/src/components/atrativos/AttractionMedia.tsx`. O card da listagem usa
  hoje `aspect-[3/2]`.
- **GCP** (`ops/gcp/foundation/`, região `southamerica-east1`): KMS, bucket
  WORM do cofre CLPI, bucket de vigilância normativa, bucket de fontes de
  função, Cloud Function gen2 `monitor_delta` com Cloud Scheduler, Pub/Sub de
  alertas, service accounts por função e **orçamento mensal de R$ 170**
  (`var.budget_limit_brl`) com alertas em 50/80/100%.
- **Autenticação de dispositivo** existente: header `X-Device-Key` no pay-api,
  com uma chave única compartilhada (`PAYAPI_DEVICE_KEY`; vazia = sem
  checagem). Não há chave por dispositivo.
- **Contrato `media_snapshot`** (`PROPOSED`, `BLOCKED`) separa dois produtos:
  A — visual ao vivo (stream **sem gravação histórica**, sem áudio) e
  B — snapshot científico horário, restrito ao papel `pesquisa`, **proibido na
  projeção pública**. O contrato proíbe "detecção/identificação facial"
  (§1.2.2) e mantém toda captura real bloqueada até o protocolo de
  privacidade de mídia (#95) e as decisões D2 (retenção) e D3
  (consentimento e sinalização).

### 1.2 Problema

O card público mostra a mesma foto o ano inteiro, ou uma ilustração quando não
há foto. O visitante não vê como o atrativo está **hoje** (nível do rio,
dunas, obras, lotação), e o dono do atrativo não tem como mostrar isso sem
pedir a alguém para trocar a foto principal.

### 1.3 Posição desta ADR em relação ao contrato `media_snapshot`

Esta ADR cria um **terceiro produto, C — mídia pública de vitrine**, distinto
dos produtos A e B do contrato:

| | A — Stream ao vivo (contrato) | B — Snapshot científico (contrato) | **C — Mídia de vitrine (esta ADR)** |
|---|---|---|---|
| Finalidade | Percepção situacional | Série para pesquisa | Mostrar ao visitante como o atrativo está hoje |
| Audiência | Por papel/token | Só `pesquisa` | **Pública** |
| Persistência | Proibida | `snapshot_store` isolado | Bucket público de vitrine, 30 dias |
| Pessoas na imagem | Enquadramento/máscaras | Mascaradas antes de gravar | **Não publicadas sem moderação** (§6) |

O produto C **não** grava em `snapshot_store`, **não** gera evento
`media_snapshot` e **não** alimenta pesquisa, decisão operacional ou
`places.status`. A câmera ao vivo do produto C é uma forma do produto A
exposta ao público, e por isso herda as regras de A (sem áudio, sem histórico)
e o mesmo gate (#95 + D2/D3).

---

## 2. Decisão proposta (resumo)

1. **Upload** por URL assinada V4 do Cloud Storage, emitida por uma Cloud
   Function gen2 (`media-sign`) que autentica o tablet por **chave de
   dispositivo individual e revogável** (§3).
2. **Fila offline** no tablet sobre a outbox SYNC-01 existente, prioridade P1,
   com o arquivo em disco e no máximo uma foto do dia pendente por atrativo e
   dia BRT (§4).
3. **Processamento** no servidor por uma segunda função (`media-process`,
   gatilho de objeto finalizado): reencode sem nenhum metadado (EXIF, GPS,
   XMP, IPTC), recorte 16:9, três tamanhos, `content_sha256` (§5).
4. **Moderação**: Cloud Vision detecta pessoas/rostos; qualquer detecção deixa
   a foto `pendente` até um gestor aprovar ou rejeitar no Hub interno (§6).
   A variante exata (rostos × pessoas) depende de decisão do mantenedor por
   causa do conflito com o contrato (§6.2).
5. **Registro** em uma collection nova `place_daily_media` (§7) e campo
   `places.live_source` para a câmera (§8.4).
6. **Retenção** de 30 dias por lifecycle do bucket e expiração do registro
   (§5.4).
7. **Câmera ao vivo**: snapshot periódico sem histórico como padrão;
   MediaMTX (HLS) como piloto; YouTube embed condicionado (§8).
8. **Hierarquia no card**: ao vivo > foto do dia > foto principal > ilustração,
   em 16:9, resolvida no servidor, sem estado vazio (§9).

---

## 3. Upload por URL assinada

### 3.1 Fluxo

```text
[Tablet]                       [media-sign (Cloud Run functions gen2)]        [Cloud Storage]
   │ POST /v1/media/upload-url     │                                             │
   │  X-Device-Id, X-Timestamp,    │ 1) valida assinatura HMAC + janela ±5 min    │
   │  X-Signature (HMAC-SHA256),   │ 2) dispositivo ativo e vinculado ao place_id │
   │  {place_id, kind, day_brt,    │ 3) place elegível (§11.3) e cota do dia      │
   │   client_media_id, sha256,    │ 4) gera nome do objeto no servidor           │
   │   byte_size, content_type}    │ 5) assina URL V4 PUT (15 min)                │
   │◄──────────────────────────────│ {upload_url, object, expires_at}             │
   │ PUT upload_url (image/jpeg)   │                                             │
   │──────────────────────────────────────────────────────────────────────────────►│ incoming/
   │                               │                                             │ finalize → media-process (§5)
```

### 3.2 Regras

1. **Chave por dispositivo.** Cada tablet recebe no pareamento
   (`ACCESS_MATRIX.md` §5, `DEVICE_INVENTORY.md`) um `device_id` e um segredo
   de 32 bytes. O servidor guarda só o hash/segredo no Secret Manager ou em
   collection restrita; o tablet guarda no armazenamento seguro do sistema
   (`flutter_secure_storage` ou equivalente — **dependência nova, a aprovar**).
   Revogar um tablet é desativar o `device_id`, sem trocar a chave dos demais.
   A chave única do pay-api (`PAYAPI_DEVICE_KEY`) **não** é reaproveitada.
2. **Requisição assinada, não chave em texto.** O tablet envia
   `HMAC-SHA256(segredo, método + caminho + timestamp + sha256 do corpo)`; o
   servidor rejeita timestamp fora de ±5 min (anti-replay) e repete a
   validação por `client_media_id` (idempotência: mesma requisição devolve a
   mesma URL enquanto válida).
3. **Nome do objeto gerado pelo servidor:**
   `incoming/<place_id>/<day_brt>/<uuid>.jpg`. O tablet nunca escolhe o
   caminho.
4. **URL V4 restrita:** método `PUT`, `Content-Type: image/jpeg` fixo,
   `x-goog-content-length-range: 1,15728640` (até 15 MiB), validade de
   15 minutos.
5. **Cota:** até 3 uploads por atrativo por dia BRT (foto do dia) e até
   1 a cada `interval_min` para snapshot de câmera (§8.2). Excesso → `429`.
6. **Dia BRT calculado no servidor** com a mesma regra de
   `hub/src/lib/tz.ts` (BRT = UTC−3 o ano todo, `TIMEZONE_POLICY.md`); o
   `day_brt` enviado pelo tablet só é aceito se coincidir com o do servidor ou
   com o dia anterior (foto tirada antes da meia-noite e enviada depois).
7. **Buckets** (Terraform novo em `ops/gcp/foundation/`, **não criado por
   esta ADR**):
   - `<project>-jalapao-media-private`: privado, `public_access_prevention =
     enforced`, sem versionamento; prefixo `incoming/` (lifecycle `Delete`,
     `age = 1`) e `held/` (fotos em moderação, `Delete` com `age = 7`).
   - `<project>-jalapao-media-public`: leitura pública (`allUsers` como
     `roles/storage.objectViewer`) e **só** com objetos já aprovados pela
     função, nos prefixos `daily/` e `live/`; sem versionamento (sem
     histórico de `live/`), lifecycle `Delete` com `age = 30` em `daily/`.
     Buckets separados porque o acesso uniforme não permite leitura pública
     só de um prefixo.
   - Service accounts novas `sa-media-sign` (só `signBlob` sobre si mesma +
     escrita em `incoming/`) e `sa-media-process` (leitura de `incoming/`,
     escrita no bucket público, Vision, escrita no PocketBase). Nenhuma chave
     de service account baixada.

---

## 4. Fila offline no tablet

1. A captura grava o JPEG em `getApplicationDocumentsDirectory()/media_queue/`
   e cria uma `SyncMutation` de tipo novo (`entityType = 'place_daily_media'`)
   com `priority = OutboxStore.priorityMedia` (P1). Metadados (P0) continuam
   drenando antes; a foto nunca atrasa contagem de visitantes.
2. **Compressão no aparelho** antes de entrar na fila: lado maior ≤ 2560 px,
   qualidade ~80 (`image_picker` com `maxWidth`/`imageQuality`). Isso reduz a
   banda no campo; **não** é a remoção de EXIF oficial, que acontece no
   servidor (§5) porque o reencode do aparelho não garante descarte de todos
   os metadados em todos os modelos.
3. **Uma foto do dia por atrativo e dia BRT na fila.** Uma nova captura do
   mesmo atrativo no mesmo dia substitui a anterior ainda não enviada (apaga
   o arquivo e a mutação). Já enviada, a nova vira candidata e a aprovada mais
   recente vence (§7.3).
4. **Envio em duas etapas** dentro da mesma mutação: pedir URL (§3) → `PUT`.
   Estados locais: `na_fila → pedindo_url → enviando → enviada | falhou`.
   Repetição com backoff exponencial (máx. 6 tentativas por dia); erro `4xx`
   definitivo (dispositivo revogado, atrativo inelegível, foto grande demais)
   encerra a mutação e mostra o motivo ao operador.
5. **Validade:** foto do dia com mais de 36 h na fila é descartada (deixou de
   ser "do dia"); o operador vê o aviso. Snapshot de câmera nunca entra na
   fila: se não há rede, a imagem é descartada (não faz sentido publicar
   imagem velha como "ao vivo").
6. **Confirmação honesta** (requisito da ADR 0001 §1): a tela só mostra
   "publicada" depois de ler o registro `place_daily_media` com
   `status = aprovada`; antes disso mostra "na fila", "enviada, em análise" ou
   "aguardando moderação".
7. **Apagar após envio:** o arquivo local é apagado quando o servidor confirma
   o objeto em `incoming/` (resposta `200` do `PUT` + registro criado).
8. **Dependência da ADR 0001.** A ADR 0001 propõe cliente sem banco local;
   esta fila depende de persistência local (outbox SYNC-01). Se a 0001 for
   aceita como está, a foto do dia passa a exigir conexão no momento da
   captura. Registrado como decisão pendente D-C5 (§13).

---

## 5. Processamento no servidor

### 5.1 Pipeline (`media-process`, gatilho `google.cloud.storage.object.v1.finalized` em `incoming/`)

1. Ler o objeto e conferir `sha256`/tamanho declarados em §3 (diferença →
   descarta e marca `erro`).
2. Decodificar e aplicar a orientação EXIF **antes** de descartar o EXIF
   (senão a foto sai girada).
3. **Reencodar sem nenhum metadado**: novo JPEG (ou WebP) a partir dos pixels,
   sem copiar EXIF, GPS, XMP, IPTC, ICC personalizado, miniatura embutida ou
   comentário. Teste de aceite: `exiftool` no arquivo publicado não lista
   nenhuma tag de GPS, data original, modelo ou número de série.
4. Recortar 16:9 pelo centro (ou pelo ponto focal do pacote do atrativo,
   se existir) e gerar três variantes: 1920×1080, 960×540 e 480×270.
5. Moderação automática (§6) sobre a variante 960×540 — nunca sobre o
   original.
6. Gravar as variantes em `daily/<place_id>/<day_brt>/<uuid>-<w>.jpg` no
   bucket público **somente se** o status resultante for `aprovada`;
   `pendente` fica em `held/` do bucket privado (lido só pelo Hub interno
   via URL assinada de 5 min).
7. Apagar o original de `incoming/` assim que as variantes existirem.
8. Criar/atualizar o registro em `place_daily_media` (§7).

### 5.2 Por que reencode e não "remover tags"

Remover tags uma a uma deixa passar campos proprietários de fabricante. O
reencode a partir dos pixels é o único método que garante, por construção,
que nenhum metadado de origem chega ao arquivo público.

### 5.3 Snapshot de câmera (§8.2)

Mesmo pipeline, com duas diferenças: grava sempre no mesmo objeto
`live/<place_id>/latest-<w>.jpg` (sobrescreve; o bucket não tem
versionamento, então não existe histórico) e não cria registro em
`place_daily_media` — só atualiza `places.live_source.health` (§8.4).

### 5.4 Retenção de 30 dias

- Bucket: regra `Delete` com `age = 30` e `matchesPrefix = ["daily/"]`. O
  lifecycle do Cloud Storage age de forma assíncrona e pode levar até ~24 h
  depois da idade atingida; por isso o Hub também filtra por `expires_at`.
- Registro: `expires_at = created + 30 dias`. Uma execução diária (mesma
  função do health check, §8.5) marca `status = expirada`, apaga o que ainda
  restar no bucket e limpa `variants`. O registro de metadados permanece
  para auditoria de moderação sem nenhuma imagem.
- `held/` e `rejeitada`: imagem apagada no ato da rejeição ou em 7 dias se
  ninguém moderar (vira `expirada`, nunca é publicada por omissão).
- A política de retenção (`RETENTION_POLICY.md` R8) está `INDEFINIDA`; 30 dias
  é a **proposta** para o produto C e só vale depois de D2 (§13).

---

## 6. Moderação: pessoas e rostos → `pendente`

### 6.1 Regra

- Detecção com Cloud Vision sobre a variante 960×540. Qualquer detecção acima
  do limiar → `status = pendente`, imagem em `held/`, aviso no Hub interno
  para `gestor`/`coordenador` daquele atrativo.
- Sem detecção → `aprovada` automaticamente **somente** se o atrativo estiver
  com `moderation = auto` no termo de adesão; o padrão é `manual` (toda foto
  passa por um gestor) nas primeiras semanas de cada atrativo.
- Do Vision guarda-se **apenas** `detected` (bool), `count` (int), a feature
  usada e o limiar. **Não** se guardam caixas, pontos faciais, emoções,
  atributos ou o JSON de resposta; a chamada não é logada com corpo.
- Falha do Vision (timeout, cota) → `pendente`, nunca `aprovada`.
- O gestor aprova, rejeita (imagem apagada no ato) ou rejeita com motivo
  curto; a decisão fica em `moderation.reviewed_by` / `reviewed_at`.

### 6.2 Conflito com o contrato `media-snapshot.md` (bloqueia a aceitação)

O contrato §1.2.2 e o `THREAT_MODEL.md` §3.5 (I) proíbem "detecção/identificação
facial". A `FACE_DETECTION` do Cloud Vision detecta rostos e atributos, mas a
documentação do Google afirma que **não identifica pessoas específicas**
("Specific individual Facial Recognition is not supported" —
[docs Vision, detecting faces](https://cloud.google.com/vision/docs/detecting-faces),
consultado em 2026-12-12). Mesmo assim é detecção facial no sentido literal do
contrato. Duas saídas:

| Variante | Feature Vision | Compatível com o contrato? | Efeito |
|---|---|---|---|
| **C1 — rostos** (pedido original) | `FACE_DETECTION` | **Não**, exige emenda do §1.2.2 limitada ao produto C (presença de rosto como gatilho de moderação, sem guardar atributos) | Pega rostos de frente; deixa passar pessoas de costas ou distantes |
| **C2 — pessoas** | `OBJECT_LOCALIZATION`, rótulo `Person` | Sim (não é detecção facial) | Mais restritiva: qualquer pessoa visível vai para moderação; custa US$ 2,25/1.000 contra US$ 1,50/1.000 |

**Recomendação registrada:** C2 como padrão, por ser compatível com o
contrato vigente e mais protetiva (pessoa identificável não é só rosto). C1
fica disponível se o mantenedor aprovar a emenda. Decisão D-C1 (§13).

### 6.3 Onde o Vision processa

O Cloud Vision oferece endpoints regionais limitados (a verificar na
aceitação: a documentação lista `us` e `eu`, sem região na América do Sul).
Se não houver endpoint no Brasil, a imagem sai do país para moderação →
transferência internacional (LGPD art. 33), coberta no §11.

---

## 7. Collection `place_daily_media`

Descrição completa (proposta, sem migration) em
[`../POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md#collection-place_daily_media-proposta--adr-0002).
Pontos de projeto:

1. **Só o servidor cria.** `createRule = null`; quem cria é
   `sa-media-process` via superuser de automação. O tablet nunca escreve
   aqui — ele só pede URL e envia bytes.
2. **Público só vê o que está aprovado e vigente:**
   `listRule/viewRule = status = "aprovada" && expires_at > @now`.
3. **Uma foto do dia vigente por atrativo e dia.** Ao aprovar uma nova foto
   do mesmo `place_id` + `day_brt`, a anterior vira `substituida` e suas
   variantes são apagadas. Índice único parcial
   `(place_id, day_brt) WHERE status = 'aprovada'`.
4. **Nada pessoal.** Sem nome de monitor, operador ou visitante; o vínculo é
   `device_id` (inventário). Crédito público é o do atrativo
   (`credit`), com `license` vinda do termo de adesão.
5. **Sem URL no banco.** Guarda nomes de objeto (`variants`); o Hub monta a
   URL pública a partir do bucket configurado no ambiente.
6. **Dia em BRT, instantes em UTC.** `day_brt` (`YYYY-MM-DD`) é calculado no
   servidor; `captured_at`, `expires_at` etc. são UTC
   (`TIMEZONE_POLICY.md`).

---

## 8. Câmera ao vivo

### 8.1 Opções

| | **(a) YouTube embed** | **(b) Snapshot periódico** | **(c) Relay MediaMTX → HLS** |
|---|---|---|---|
| O que o visitante vê | Vídeo ao vivo no player do YouTube | Foto atualizada a cada N min, com "atualizada há X min" | Vídeo ao vivo no player do Hub (hls.js) |
| No atrativo | Câmera/encoder com saída RTMP para o YouTube; canal verificado | Câmera IP ou o próprio tablet tirando JPEG e enviando por URL assinada (§3) | Câmera IP com H.264 publicando RTSP/RTMP/SRT no relay |
| Banda de subida no local | Contínua (vídeo) | Um JPEG (~150–300 KB) a cada N min | Contínua (vídeo) |
| Servidor do projeto | Nenhum (só health check) | Mesmas funções da foto do dia | VM com MediaMTX (licença MIT) + egress |
| Histórico | **YouTube arquiva automaticamente lives com menos de 12 h** | Nenhum (sobrescreve; bucket sem versionamento) | Nenhum (gravação do MediaMTX desligada na config) |
| Áudio | Precisa ser removido no encoder | Não existe | Rejeitar trilha de áudio no relay |
| Moderação de pessoas | Impossível em tempo real | Possível por snapshot (custa, §10) ou por enquadramento aprovado | Impossível em tempo real |
| Terceiros recebendo imagem de visitantes | Google/YouTube (fora do Brasil, termos do YouTube, anúncios/recomendações) | Só GCP do projeto (+ Vision, se usado) | Só GCP do projeto |
| Compatível com produto A do contrato | **Não** sem exceção: arquivamento = gravação histórica | Sim | Sim |

Fontes: requisitos de live no YouTube (canal verificado, sem restrição de
live nos últimos 90 dias, idade mínima de 16 anos) e arquivamento automático
de lives com menos de 12 h — [YouTube Ajuda: começar a transmitir](https://support.google.com/youtube/answer/2474026)
e [YouTube Ajuda: arquivar transmissões](https://support.google.com/youtube/answer/6247592),
consultados em 2026-12-12. MediaMTX: licença MIT, publica e lê SRT, WebRTC,
RTSP, RTMP e HLS, Control API e métricas Prometheus —
[github.com/bluenviron/mediamtx](https://github.com/bluenviron/mediamtx),
consultado em 2026-12-12.

### 8.2 Recomendação registrada

1. **Padrão: (b) snapshot periódico.** Funciona com internet fraca, não gera
   histórico, reaproveita toda a cadeia da foto do dia e permite moderação.
   Intervalo padrão de 15 min, só no horário de funcionamento do atrativo
   (BRT). No card é rotulado "Agora" com o horário da imagem, não "ao vivo".
2. **Piloto: (c) MediaMTX** em 1–2 atrativos com internet estável e
   enquadramento aprovado (paisagem, sem área de banho/vestiário). O custo
   cresce com a audiência (§10), então exige teto de espectadores.
3. **Condicionado: (a) YouTube** só se o mantenedor aprovar exceção ao
   produto A ("sem gravação histórica") **ou** se houver rotina obrigatória de
   apagar o arquivo da live (responsabilidade do dono do canal, difícil de
   auditar). Usar `youtube-nocookie.com` e carregar o player só no clique.

### 8.3 Regras comuns às três opções

- Sem áudio. Sem câmera voltada para área de banho, vestiário, residência,
  área `restricted_community` ou `blocked_private_residence`.
- Enquadramento aprovado e registrado no termo de adesão (foto de referência
  do enquadramento guardada com o termo, não publicada).
- Sinalização física no local antes de ligar (§12.2).
- Credenciais e endereços de câmera **nunca** saem do equipamento do
  atrativo nem entram no PocketBase público.

### 8.4 Campo `places.live_source`

JSON opcional em `places` (proposta, sem migration — ver
`POCKETBASE_SCHEMA.md`):

```json
{
  "kind": "snapshot",
  "ref": "live/<place_id>/latest",
  "enabled": true,
  "interval_min": 15,
  "consent_ref": "<id do termo de adesão>",
  "health": {
    "state": "online",
    "checked_at": "2026-12-12T15:00:00Z",
    "last_frame_at": "2026-12-12T14:52:10Z",
    "reason": null
  }
}
```

- `kind`: `youtube | snapshot | hls`.
- `ref`: **identificador público, não endereço de câmera** — id do vídeo do
  YouTube, prefixo do objeto de snapshot ou nome do *path* no relay.
- `enabled`: liga/desliga editorial (gestor/coordenador).
- `health`: escrito **só** pelo health check (§8.5); o Hub ignora
  `live_source` quando `enabled = false`, `health.state != online` ou
  `checked_at` com mais de 10 min.
- Projeção pública expõe apenas `kind`, `ref` e `health.state`.

### 8.5 Health check

Função `media-health` disparada pelo Cloud Scheduler a cada 5 min (job novo):

| `kind` | Verificação | `online` quando |
|---|---|---|
| `youtube` | YouTube Data API `videos.list` com até 50 ids por chamada, `part=snippet,liveStreamingDetails` | `snippet.liveBroadcastContent = live` |
| `snapshot` | Metadados do objeto `latest-960.jpg` | idade ≤ 2 × `interval_min` e dentro do horário de funcionamento |
| `hls` | Control API do MediaMTX (`/v3/paths/list`, rede interna) | *path* `ready = true` e leitores abaixo do teto |

Fora do horário de funcionamento o estado é `offline` com
`reason = fora_do_horario` (o card cai para o próximo nível sem alarme).
Três checagens `offline` seguidas no horário de funcionamento publicam alerta
no tópico `jalapao-normative-alerts` existente. A mesma função faz, uma vez
por dia (03:00 UTC), a expiração de `place_daily_media` (§5.4).

---

## 9. Hierarquia de mídia no card e na página de detalhe

### 9.1 Ordem

```text
ao vivo  >  foto do dia  >  foto principal  >  ilustração (ícone sobre gradiente)  >  gradiente por tipo
```

| Nível | Condição para usar (avaliada no servidor) | Rótulo visível |
|---|---|---|
| Ao vivo — `snapshot` | `live_source.enabled`, `health.state = online`, `checked_at` ≤ 10 min, dentro do horário do atrativo | "Agora · 14:52" (hora BRT via `tz.ts`) |
| Ao vivo — `youtube`/`hls` | Mesmas condições | Selo "Ao vivo" sobre o pôster; player só na página de detalhe, depois do clique |
| Foto do dia | `place_daily_media` com `status = aprovada`, `day_brt` = hoje em BRT (`tz.ts`), `expires_at` no futuro | "Foto de hoje" + crédito |
| Foto principal | `places.image` preenchido (comportamento atual) | Crédito do pacote |
| Ilustração | Ícone do pacote (comportamento atual) | — |
| Gradiente | Sempre disponível (comportamento atual) | — |

### 9.2 Regras de exibição

1. **16:9 em todos os níveis.** As variantes do produto C já saem em 16:9; a
   foto principal e a ilustração usam `object-cover` dentro do contêiner
   16:9. O card da listagem passa de `aspect-[3/2]` para `aspect-video` —
   mudança visual a validar com o mantenedor (D-C6).
2. **Sem estado vazio.** O gradiente por tipo é sempre o fundo do contêiner;
   qualquer imagem é desenhada por cima. Imagem lenta ou ausente mostra o
   gradiente, nunca um retângulo branco, ícone quebrado, "sem foto" ou
   spinner.
3. **Pôster do vídeo** é o próximo nível disponível (foto do dia, senão
   principal, senão ilustração), nunca a miniatura do YouTube (evita
   requisição a terceiro na listagem).
4. **Nada de vídeo na listagem.** O card nunca carrega player; vídeo só na
   página de detalhe, depois de clique, e com `youtube-nocookie.com` no
   caso (a).
5. **Fallback do nível atual preservado.** A ordem foto principal →
   ícone → gradiente de `pickAttractionVisual()` não muda; os níveis novos
   entram antes dela.
6. **Tipo `AttractionVisual`:** a foto do dia e o snapshot continuam com
   `kind: 'photo'`, acrescidos de `source: 'principal' | 'do_dia' | 'agora'`
   e `taken_at`; o vídeo é `kind: 'live'` com `provider` e `poster` (um
   `AttractionVisual`). Assim o código que hoje testa
   `visual.kind === 'photo'` (Open Graph e, no item de SEO em paralelo, o
   JSON-LD) continua correto. Recomendação para o JSON-LD: usar sempre a foto
   principal (estável), não a do dia.
7. **Cache:** a página que mostra nível ao vivo precisa revalidar em ≤ 5 min;
   a URL da imagem leva `?v=<last_frame_at>` para não servir snapshot velho
   de cache.

---

## 10. Estimativa de custo mensal (10 e 50 atrativos)

### 10.1 Preços usados (USD, lista, sem impostos)

| Item | Preço | Fonte (consultada em 2026-12-12) |
|---|---|---|
| Cloud Storage Standard, `southamerica-east1` | ~US$ 0,02/GiB-mês (US$ 0,000027397/GiB-hora) | [cloud.google.com/storage/pricing](https://cloud.google.com/storage/pricing) |
| Operações Classe A / Classe B (Standard, regional) | US$ 0,005 / US$ 0,0004 por 1.000 | idem |
| Cloud Run functions (gen2 = Cloud Run) | Grátis: 180.000 vCPU-s, 360.000 GiB-s e 2 M requisições/mês por conta de faturamento; depois US$ 0,000024/vCPU-s, US$ 0,0000025/GiB-s, US$ 0,40/M req. `southamerica-east1` é Tier 2 (mais caro que a lista) | [cloud.google.com/run/pricing](https://cloud.google.com/run/pricing) |
| Cloud Vision `FACE_DETECTION` | 1.000 unidades/mês grátis; depois US$ 1,50/1.000 | [cloud.google.com/vision/pricing](https://cloud.google.com/vision/pricing) |
| Cloud Vision `OBJECT_LOCALIZATION` | 1.000 unidades/mês grátis; depois US$ 2,25/1.000 | idem |
| Egress internet, Premium Tier, destino América do Sul | US$ 0,19/GiB (0–1 TiB), US$ 0,18/GiB (1–10 TiB); sem franquia grátis para esse destino | [cloud.google.com/vpc/network-pricing](https://cloud.google.com/vpc/network-pricing) (cópia da página de 2026-10-08) |
| Egress internet, Standard Tier | 200 GiB/mês grátis; depois US$ 0,085/GiB até 10 TiB | idem |
| Cloud CDN, destino América do Sul | US$ 0,09/GiB (0–10 TiB) + cache fill US$ 0,02/GiB | idem |
| VM E2 (para o MediaMTX) | Taxas E2 da página: US$ 0,02290217/vCPU-h e US$ 0,003069707/GiB-h → e2-small ≈ US$ 0,0176/h (~US$ 12,8/mês), e2-medium ≈ US$ 0,0352/h (~US$ 25,7/mês). **Cálculo próprio; a página não mostrou o valor de São Paulo**, que costuma ser maior — conferir na calculadora | [cloud.google.com/products/compute/pricing/general-purpose](https://cloud.google.com/products/compute/pricing/general-purpose) |
| YouTube Live | Sem cobrança da plataforma; exige canal verificado | [YouTube Ajuda](https://support.google.com/youtube/answer/2474026) |
| MediaMTX | Software livre (MIT); custo é só a VM e o egress | [github.com/bluenviron/mediamtx](https://github.com/bluenviron/mediamtx) |

Não consultados nesta revisão (ordem de centavos, conferir na aceitação):
Cloud Scheduler por job, disco da VM, Secret Manager, cota da YouTube Data
API.

### 10.2 Premissas (hipotéticas — **não são dados de visitação**)

- P1 — 1 foto do dia publicada por atrativo por dia, com 2 envios por dia
  (uma repetição) → 60 envios/atrativo/mês.
- P2 — Variantes processadas somam ~0,5 MB por foto; card usa a de 960 px
  (~110 KB).
- P3 — Cenário de leitura: 300 imagens servidas por atrativo por dia
  (cards + detalhe). É um número de dimensionamento, não uma estimativa de
  público; o custo de egress escala linearmente com ele.
- P4 — Snapshot: a cada 15 min, 10 h/dia → 40 imagens/atrativo/dia.
- P5 — HLS: 30 sessões/atrativo/dia × 3 min × 2 Mbit/s (~45 MB/sessão).
- P6 — Mês de 30 dias; free tier da conta de faturamento ainda não consumido
  por outras funções (hoje há `monitor_delta` semanal e as funções da fase
  sombra).

### 10.3 Foto do dia

| Componente | 10 atrativos | 50 atrativos |
|---|---|---|
| Armazenamento (30 dias) | 0,15 GiB → US$ 0,003 | 0,73 GiB → US$ 0,015 |
| Classe A (envio + 3 variantes) | 2.400 → US$ 0,012 | 12.000 → US$ 0,06 |
| Classe B (leituras diretas do bucket) | 90.000 → US$ 0,04 | 450.000 → US$ 0,18 |
| Funções (`media-sign` + `media-process`) | ~2.000 vCPU-s → US$ 0 (free tier) | ~10.000 vCPU-s → US$ 0 (free tier) |
| Vision C2 (`OBJECT_LOCALIZATION`) | 600 un. → US$ 0 | 3.000 un. → US$ 4,50 |
| Vision C1 (`FACE_DETECTION`) | 600 un. → US$ 0 | 3.000 un. → US$ 3,00 |
| Egress Premium (P3) | ~9,2 GiB → US$ 1,75 | ~46 GiB → US$ 8,76 |
| **Total (C2)** | **≈ US$ 1,80** | **≈ US$ 13,50** |
| Total (C2) servindo via Cloud CDN | ≈ US$ 0,90 | ≈ US$ 9,00 (o balanceador do CDN tem custo fixo próprio, não incluído) |

### 10.4 Câmera ao vivo (incremental à foto do dia)

| Opção | 10 atrativos | 50 atrativos | Observação |
|---|---|---|---|
| (a) YouTube embed | ≈ US$ 0 no GCP | ≈ US$ 0 no GCP | Health check cabe no free tier; o custo real é encoder e internet no local |
| (b) Snapshot **sem** Vision (enquadramento aprovado) | ≈ US$ 2 (Classe A 48.000 → US$ 0,24 + egress US$ 1,75) | ≈ US$ 10 (Classe A 240.000 → US$ 1,20 + egress US$ 8,76 + funções ~US$ 0,50) | Egress conta como adicional no pior caso; na prática o snapshot substitui a foto no card |
| (b) Snapshot **com** Vision C2 | ≈ US$ 28 (+11.600 un. → US$ 26,10) | ≈ US$ 145 (+60.000 un. → US$ 135) | Vision por imagem domina o custo |
| (b) Snapshot com Vision C1 | ≈ US$ 19 | ≈ US$ 100 | |
| (c) MediaMTX, egress Premium | ≈ US$ 84 (e2-small US$ 12,8 + ~377 GiB → US$ 71,6) | ≈ US$ 376 (e2-medium US$ 25,7 + ~1.887 GiB → US$ 350) | Escala com espectadores × minutos |
| (c) MediaMTX, egress Standard Tier | ≈ US$ 28 (US$ 12,8 + 177 GiB × 0,085) | ≈ US$ 169 (US$ 25,7 + 1.687 GiB × 0,085) | Standard Tier exige IP e configuração próprios |

### 10.5 Leitura dos números

- A foto do dia cabe com folga no orçamento GCP configurado
  (R$ 170/mês para todo o projeto, `var.budget_limit_brl`).
- Snapshot com Vision em todas as imagens e MediaMTX com audiência real
  **estouram esse teto a 50 atrativos**. Por isso a recomendação é snapshot
  sem Vision (moderação por enquadramento aprovado e resolução reduzida,
  como no produto A do contrato) e MediaMTX só em piloto com teto de
  leitores.
- A maior incerteza é P3/P5 (público). Antes de ligar, criar alerta de
  egress por bucket/VM e manter os alertas de orçamento já existentes.

---

## 11. Riscos LGPD e de privacidade

Esta seção levanta riscos para decisão; **não é parecer jurídico** e precisa
de revisão por quem responde juridicamente pelo projeto (UFT/NERUDS e o
titular do atrativo).

### 11.1 Riscos

| # | Risco | Base | Mitigação proposta |
|---|---|---|---|
| L1 | Imagem de visitante identificável publicada na internet | Imagem é dado pessoal (LGPD art. 5º, I); direito à imagem (CF art. 5º, X; Código Civil art. 20) | Moderação `pendente` com detecção de pessoas (§6), padrão `manual` no início, enquadramento de paisagem, resolução da câmera limitada, remoção a pedido em até 24 h |
| L2 | Tratamento de rosto entendido como dado biométrico (dado sensível) | LGPD art. 5º, II e art. 11 | Variante C2 (pessoas, não rosto) como padrão; nada além de `detected`/`count` é guardado; nenhuma correlação entre imagens; proibição do contrato `media-snapshot.md` §1.2.2 mantida para A e B |
| L3 | Crianças e adolescentes na imagem | LGPD art. 14 (melhor interesse) | Qualquer criança identificável → rejeição, sem exceção por "autorização verbal" |
| L4 | Base legal fraca para visitantes que passam pela câmera (não dá para colher consentimento de cada um) | LGPD art. 7º e art. 10 (legítimo interesse exige finalidade legítima, mínimo necessário, transparência e LIA) | Escolher base com o jurídico (legítimo interesse do atrativo com LIA documentado, ou execução de política pública/pesquisa no caso da UFT — art. 7º, III/IV e art. 23); sinalização obrigatória (§12.2); enquadramento que evite pessoas em primeiro plano |
| L5 | Transferência internacional (Vision fora do Brasil; YouTube/Google) | LGPD art. 33 | Confirmar região do Vision; preferir C2 só na foto do dia; YouTube só com exceção aprovada; registrar no aviso de privacidade |
| L6 | Metadados revelam local exato, aparelho ou horário | Minimização (art. 6º, III) | Reencode sem metadados (§5.1); teste de aceite com `exiftool` |
| L7 | Histórico acidental (arquivo do YouTube, versionamento do bucket, cache de CDN, backup) | Contrato `media-snapshot.md` produto A; retenção D2 | Bucket sem versionamento; `live/` sobrescrito; CDN com TTL curto em `live/`; backup do PocketBase não contém bytes de imagem; exceção explícita para (a) |
| L8 | Câmera revela rotina de terceiros (residências, comunidade, funcionários) | `community-clpi-vault.md` (AUD-5), `public_layer_visibility` | Proibido em `restricted_community` e `blocked_private_residence`; CLPI quando `requires_community_approval`; enquadramento aprovado e registrado |
| L9 | Monitores e operadores expostos | Matriz de acesso; minimização | Sem nome de operador no registro; vínculo só por `device_id`; regra de não fotografar a equipe |
| L10 | Quem é o controlador | LGPD art. 5º, VI e art. 42 | Termo de adesão define papéis (atrativo e projeto como controladores conjuntos ou atrativo controlador e projeto operador) — decisão jurídica D-C3 |
| L11 | Direitos do titular (acesso, eliminação) sem canal | LGPD art. 18; `ACCESS_MATRIX.md` D4 | Canal de remoção no aviso de privacidade e na placa; remoção manual pelo gestor (status `rejeitada`) |
| L12 | Chave de dispositivo vazada permite publicar imagem falsa | `THREAT_MODEL.md` §3.5 (S) | Chave por dispositivo, revogável, HMAC com janela curta, cota por atrativo, moderação |

### 11.2 Gate herdado

Enquanto `MEDIA_PRIVACY_PROTOCOL.md` (#95) não existir e D2/D3 não forem
decididas, nada desta ADR captura ou publica imagem real. Testes só com
imagens sintéticas ou de paisagem sem pessoas, em staging.

---

## 12. Termos (rascunhos para revisão jurídica)

### 12.1 Cláusulas para o termo de adesão do atrativo (mídia e câmera)

> **Rascunho — não usar sem revisão jurídica.**
>
> 1. O ATRATIVO autoriza o Projeto Jalapão Monitor a publicar, nas páginas
>    públicas do projeto, fotos do dia e imagens de câmera do local, pelo
>    prazo de 30 (trinta) dias por imagem, sob a licença e o crédito
>    indicados neste termo.
> 2. O ATRATIVO declara ter o direito de uso das fotos que enviar e se
>    compromete a não enviar imagem em que pessoas, em especial crianças e
>    adolescentes, possam ser identificadas, salvo com autorização de uso de
>    imagem assinada pela pessoa ou por seu responsável legal (§12.3).
> 3. Câmera (se houver): tipo, enquadramento aprovado (foto de referência
>    anexa), horário de funcionamento, **sem áudio** e **sem gravação**. Fica
>    proibido apontar a câmera para áreas de banho, vestiários, residências e
>    áreas comunitárias restritas.
> 4. O ATRATIVO instalará e manterá a sinalização de câmera (§12.2) em todos
>    os acessos antes de a imagem ser publicada.
> 5. Papéis no tratamento de dados pessoais: [controladores conjuntos |
>    controlador e operador — definir], com canal de atendimento ao titular
>    [definir].
> 6. O Projeto pode retirar qualquer imagem a qualquer tempo, e o ATRATIVO
>    pode desligar a publicação a qualquer tempo pelo Painel do Gestor.
> 7. Moderação: [manual | automática após o período inicial].

### 12.2 Aviso no local (placa)

> **Área com câmera.** As imagens deste local aparecem na internet
> [ao vivo | a cada 15 minutos] para mostrar aos visitantes como o atrativo
> está agora. Sem som e sem gravação. Não mostramos imagens em que pessoas
> possam ser identificadas. Dúvidas ou pedido de remoção: [canal].
> [QR para o aviso de privacidade]

### 12.3 Autorização de uso de imagem (quando alguém aparece de propósito)

Termo individual, assinado, com finalidade (foto do dia do atrativo X),
prazo (30 dias), meio (site do projeto), revogável a qualquer tempo, e
assinatura do responsável legal para menores de 18 anos. Sem esse termo, a
foto com pessoa identificável é rejeitada.

---

## 13. Decisões pendentes

| ID | Decisão | Quem decide | Bloqueia |
|---|---|---|---|
| D-C1 | Variante de detecção: C2 pessoas (recomendada) ou C1 rostos com emenda do `media-snapshot.md` §1.2.2 | Mantenedor | Aceitação desta ADR |
| D-C2 | Opção de câmera padrão: (b) snapshot (recomendada), (c) MediaMTX em piloto, (a) YouTube com exceção ao produto A | Mantenedor | Implementação da câmera |
| D-C3 | Papéis LGPD (controlador/operador), base legal, LIA e textos do §12 | Jurídico UFT/NERUDS + mantenedor | Publicação de qualquer imagem real |
| D-C4 | Retenção de 30 dias como D2 para o produto C (atualizar `RETENTION_POLICY.md` R8) | Mantenedor (D2) | Publicação real |
| D-C5 | Fila offline depende de persistência local; compatibilizar com a ADR 0001 | Mantenedor (#2) | Implementação no app |
| D-C6 | Card passa de 3:2 para 16:9 | Mantenedor | Mudança no Hub |
| D-C7 | Chave por dispositivo e dependência de armazenamento seguro no app | Mantenedor | `media-sign` |
| D-C8 | Moderação automática após período inicial (`moderation = auto`) | Mantenedor + atrativo | Nenhum (padrão `manual`) |
| — | Protocolo de privacidade de mídia (#95) e D3 (consentimento e sinalização) | Mantenedor / institucional | Tudo que envolve imagem real |

---

## 14. Fora de escopo e validação

### 14.1 Fora de escopo

- Implementação (funções, Terraform, migrations, telas do app e do Hub).
- Produto B (snapshot científico) e qualquer uso de imagem para pesquisa,
  contagem automática ou decisão operacional — continuam proibidos pelo
  contrato `media_snapshot`.
- Reconhecimento facial, correlação de pessoas, leitura de placas — proibidos.
- Gravação ou VOD de câmera.

### 14.2 Quando implementar (critérios de aceite sugeridos)

1. Foto com GPS, modelo e data no EXIF publicada sem nenhuma dessas tags
   (`exiftool`).
2. Foto com pessoa visível fica `pendente` e não aparece no público; foto
   rejeitada some do bucket.
3. Tablet offline por 24 h publica a foto do dia ao voltar; com 37 h, a foto
   é descartada com aviso.
4. Chave de dispositivo revogada recebe `401`; timestamp fora da janela
   recebe `401`; quarto envio do dia recebe `429`.
5. Card nunca fica vazio: com câmera offline, cai para a foto do dia; sem
   ela, para a principal; sem ela, para a ilustração — em 16:9.
6. Datas "hoje" e "Agora · HH:MM" calculadas via `hub/src/lib/tz.ts`,
   sem `new Date().getHours()`.
7. Lifecycle remove `daily/` com 30 dias; o registro vira `expirada`.
8. Nenhum endereço, usuário ou senha de câmera aparece no PocketBase, no
   Hub ou no repositório.
