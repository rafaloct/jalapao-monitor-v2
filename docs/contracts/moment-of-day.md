# Contrato — “Momento do dia” (`place_daily_media`)

- **Status:** `PROPOSED / GATED` — especificação v1 derivada da
  [ADR 0002](../adr/0002-midia-do-dia-e-camera-ao-vivo.md).
- **Origem:** fila de #215, sessão D; a ideia precisa continuar sobre o PR #202,
  não criar uma ADR concorrente.
- **Escopo v1:** foto temporária enviada explicitamente pelo operador do
  atrativo, processada e publicada após moderação. A foto pode substituir a
  vitrine visual do dia em `/atrativos`, seu detalhe, `/fila` e `/tv`, mas
  nunca altera a foto principal nem a situação operacional.
- **Fora da v1:** vídeo, câmera ao vivo, stream, snapshot automático de câmera,
  reconhecimento/detecção facial, contagem automática, decisão ambiental,
  `media_snapshot`, publicidade, reserva e qualquer recomendação.
- **Gate:** nenhuma imagem real pode ser capturada, enviada, armazenada ou
  publicada antes do protocolo de privacidade de mídia (#95), das decisões
  D2/D3/D4 e da aprovação humana do enquadramento/sinalização. Até lá, testes
  usam somente imagens sintéticas ou paisagem sem pessoas.
- **Schema:** proposta em
  [`POCKETBASE_SCHEMA.md`](../POCKETBASE_SCHEMA.md#collection-place_daily_media-proposta--adr-0002);
  não há migration nem infraestrutura autorizada neste contrato.

## 1. Limites entre os três produtos de mídia

| Produto | Finalidade | Atualização | Público | Persistência |
|---|---|---|---|---|
| Foto principal (`places.image`) | Identidade durável do atrativo | Gestor/admin | sim | Permanente até substituição |
| Momento do dia (`place_daily_media`) | Mostrar a condição visual declarada hoje | 1 foto aprovada/atrativo/dia | sim, após moderação | Temporária, proposta de 30 dias |
| Snapshot científico (`media_snapshot`) | Série científica e análise | 1/hora automático | não; pesquisa | Store isolado; `BLOCKED` |

Invariantes:

1. O Momento do dia **não** cria `media_snapshot`.
2. O Momento do dia não usa `places.image` como fila, rascunho ou histórico.
3. `place_events`, `place_offer` e avisos operacionais permanecem textuais e
   separados de arquivos de mídia.
4. Vídeo, áudio e câmera automática precisam de decisão e contrato próprios.
5. Nenhuma imagem pode alterar ocupação, estado, limite, fila, fechamento ou
   recomendação.

## 2. Entidade `place_daily_media`

| Campo | Tipo | Obrig. | Classe | Regra |
|---|---|---:|---|---|
| `id` | string | sim | operacional | Auto PocketBase |
| `place_id` | string | sim | operacional | Local ativo elegível |
| `day_brt` | `YYYY-MM-DD` | sim | público | Dia civil calculado no servidor |
| `kind` | enum | sim | público | v1 fixa `photo`; `video` reservado |
| `status` | enum | sim | operacional | `processando \| pendente \| aprovada \| rejeitada \| substituida \| expirada \| erro` |
| `variants` | json | não | público | Nomes de objeto por largura; nunca URL no banco |
| `width` / `height` | number | não | público | Maior variante publicada |
| `byte_size` | number | não | público | Tamanho da maior variante |
| `content_sha256` | string | não | operacional | Integridade do arquivo publicado |
| `captured_at` | datetime UTC | não | operacional | Instante informado pelo tablet |
| `received_at` | datetime UTC | sim | operacional | Chegada confirmada do objeto |
| `expires_at` | datetime UTC | sim | público | `received_at + 30 dias`, após D2 aprovada |
| `device_id` | string | sim | operacional | Tablet; nunca público |
| `client_media_id` | string | sim | operacional | Idempotência no aparelho; único por dispositivo |
| `credit` | string | não | público | Crédito do atrativo, não nome de monitor |
| `license` | string | sim | público | Licença/consentimento de publicação |
| `moderation` | json | não | operacional | Resultado minimizado e revisão humana; sem biometria |

O registro público projeta somente `id` opaco, `place_id`, `day_brt`, `kind`,
`variants`, dimensões, `credit`, `license`, `captured_at`, `received_at` e
`expires_at`. `device_id`, `client_media_id`, `moderation`, hashes internos e
metadados do arquivo não saem.

## 3. Regras de elegibilidade

O servidor só emite URL de upload quando:

1. o `place_id` está `active`;
2. o local não é barreira de controle;
3. `public_layer_visibility` não é `restricted_community` nem
   `blocked_private_residence`;
4. a governança CLPI está aprovada quando exigida;
5. o protocolo #95 e D2/D3 estão aprovados;
6. há termo/adesão autorizando mídia de vitrine;
7. o dispositivo está ativo e vinculado ao local;
8. o `day_brt` calculado pelo servidor é hoje ou ontem, para aceitar uma foto
   tirada antes da meia-noite que terminou de enviar depois.

## 4. Captura no tablet

Fluxo de v1:

1. Operador toca em **Momento do dia**.
2. O app mostra um aviso: “não fotografe pessoas, crianças, placas, residências
   ou áreas privadas”.
3. A câmera só captura foto; a galeria é opcional e precisa passar pelas mesmas
   regras.
4. O app reduz a imagem para lado maior ≤ 2560 px e qualidade aproximada de 80.
5. O aparelho grava o arquivo original já reduzido e uma mutação na fila P1.
6. Só uma captura fica pendente por `place_id + day_brt`; uma nova captura
   substitui a anterior ainda não enviada.
7. Foto com mais de 36 h na fila é descartada com aviso; não é publicada como
   “de hoje”.
8. O app não mostra “publicada” até receber `status=aprovada`.

Estados locais:

```text
na_fila → pedindo_url → enviando → enviada_em_analise → aprovada
   │                         │
   └── expirou/falhou ───────┴── rejeitada
```

## 5. Upload e processamento

1. O tablet solicita URL assinada por endpoint autenticado com chave
   individual e revogável do dispositivo.
2. O servidor recebe `client_media_id`, hash, tamanho e `captured_at`; nunca
   confia no caminho do objeto escolhido pelo tablet.
3. O upload vai para `incoming/`; a URL é curta e de método único.
4. O processador verifica tamanho/hash, orienta os pixels e reencoda sem EXIF,
   GPS, XMP, IPTC, miniatura ou comentário.
5. O processador cria variantes 16:9 (1920, 960 e 480 px) e envia os metadados
   para `place_daily_media`.
6. O objeto entra em moderação privada; só passa ao bucket público após
   aprovação humana.
7. O Hub nunca recebe URL inline ou credencial do bucket.

## 6. Moderação v1

### 6.1 Padrão obrigatório

- **Manual por padrão e em toda a v1.**
- Sem pessoa identificável, veículo/placa legível, criança, documento, reunião,
  residência, instalação privada ou área comunitária restrita.
- Gestor/coordenador vê miniatura privada, origem do tablet e data BRT.
- Ação: `aprovar` ou `rejeitar` com motivo curto.
- Rejeição apaga o binário; o evento de moderação permanece sem cópia da imagem.

### 6.2 Automação futura

A ADR 0002 discute Cloud Vision. Esta v1 **não depende** de detecção facial,
reconhecimento de rosto, atributos, emoções ou biometria. Se triagem de pessoa
for adotada depois, ela deve:

- usar somente detecção de presença de pessoa, nunca identidade;
- guardar apenas resultado booleano, contagem, versão e limiar;
- manter revisão humana;
- cumprir o protocolo #95 e o gate de transferência internacional.

## 7. Estados e vigência

```text
processando → pendente → aprovada → substituida
                  │          └── expirada
                  └── rejeitada
processando ───────→ erro
```

Regras:

1. Somente `aprovada` projeta.
2. Só uma `aprovada` por `place_id + day_brt`.
3. Aprovar outra do mesmo dia marca a anterior como `substituida` e apaga suas
   variantes.
4. `expires_at` é obrigatório antes da publicação.
5. Passado o prazo, o Hub remove a imagem mesmo se a limpeza do bucket atrasar.
6. Expiração/rejeição mantém metadados mínimos, sem bytes.

## 8. Projeção pública

Objeto de retorno sanitizado:

```json
{
  "kind": "photo",
  "place_id": "plc_opaco",
  "day_brt": "2026-12-13",
  "urls": {
    "1920": "https://cdn-exemplo.invalid/...",
    "960": "https://cdn-exemplo.invalid/...",
    "480": "https://cdn-exemplo.invalid/..."
  },
  "credit": "Fervedouro X",
  "license": "Autorização do atrativo",
  "captured_at": "2026-12-13T14:00:00Z",
  "received_at": "2026-12-13T14:02:00Z",
  "expires_at": "2027-01-12T14:02:00Z"
}
```

Se não houver foto aprovada vigente, o Hub cai para `places.image`; se ela
também faltar, usa ícone/gradiente. A ausência de mídia nunca quebra a
situação pública do atrativo.

Prioridade visual:

```text
Momento do dia aprovado > foto principal > ícone > gradiente
```

Vídeo ao vivo não entra nesta lista.

## 9. Superfícies

| Superfície | Regra |
|---|---|
| `/atrativos` | Miniatura opcional; selo “Momento de hoje” + horário BRT |
| `/atrativos/[id]` | Foto 16:9, crédito/licença e aviso de atualização |
| `/fila/<token>` | Foto pequena somente quando vigorosa e aprovável; nunca atrasa a posição |
| `/tv` | Somente no foco do atrativo; telão continua útil sem imagem |
| Hub interno | Fila de moderação privada |

O selos de tempo usam `hub/src/lib/tz.ts`; nunca `getHours()` ou
`toISOString().split('T')`.

## 10. Autorização

| Papel | Capturar/enviar | Moderar | Ver público |
|---|---:|---:|---:|
| Operador | próprio atrativo | não | sim |
| Gerente | próprio empreendimento | próprio empreendimento | sim |
| Gestor/coordenador | próprio escopo/território | sim, auditado | sim |
| Admin | suporte técnico | sim | sim |
| Turista/display TV | — | — | somente aprovado |

Toda revisão registra ator, papel, horário, decisão, versão do protocolo e
motivo de rejeição. O ator interno nunca aparece na projeção pública.

## 11. Privacidade, direitos e retenção

- O operador não deve fotografar pessoas em primeiro plano; a UI repete essa
  orientação antes da captura.
- Criança/adolescente, placa, documento ou detalhe privado leva à rejeição.
- Sem áudio, biometria, reconhecimento, rastreamento ou inferência.
- O aviso no local informa finalidade, ausência de som, prazo e canal de
  remoção.
- `device_id` e arquivo de origem não são públicos.
- A solicitação de remoção retira a projeção imediatamente e apaga o binário
  no ciclo confirmado.
- Retenção de 30 dias e base legal são propostas da ADR 0002; continuam
  bloqueadas até D2/D3/D4 e revisão jurídica.

## 12. Falhas e recuperação

| Falha | Comportamento |
|---|---|
| Sem rede | Arquivo e metadados ficam na fila local |
| URL expirada | Solicitar nova URL com mesma idempotência |
| Upload duplicado | Mesmo `client_media_id` retorna o registro original |
| Processamento falha | `erro`; arquivo retido somente conforme política de quarentena |
| Moderação pendente | Nunca projeta; operador vê “em análise” |
| Bucket/CDN fora | Hub usa foto principal, ícone ou gradiente |
| Chave do dispositivo revogada | Upload para; arquivo pendente é descartado com aviso |
| Migração/infra ausente | Operação continua desabilitada, sem falso “publicado” |

## 13. Aceite verificável

1. Imagem com EXIF/GPS/modelo não publica nenhuma tag de origem.
2. Imagem com pessoa identificável permanece `pendente` ou é rejeitada e nunca
   aparece na projeção.
3. Upload repetido pelo mesmo `client_media_id` não cria dois registros.
4. Uma segunda aprovação do mesmo dia substitui a anterior sem histórico
   público.
5. Tablet offline envia depois; captura >36 h é descartada com aviso.
6. Foto aprovada expirada some do Hub mesmo se o bucket atrasar a limpeza.
7. `place_daily_media` não contém bytes, URL permanente, áudio, ator público,
   coordenada da câmera ou campo de `media_snapshot`.
8. Sem a collection/infra ou sob falha, as páginas continuam com o fallback
   existente.
9. Nenhuma contagem, limite, estado, export científico ou decisão muda por
   causa de uma imagem.

## 14. Relações de contrato

- ADR 0002: arquitetura ampla da mídia; este documento fixa só a v1 de foto.
- `media-snapshot.md`: produto B separado e bloqueado; nunca reutilizar.
- `public-place-content.md`: projeção pública e proveniência.
- `community-clpi-vault.md`: prioridade sobre visibilidade comunitária.
- `RETENTION_POLICY.md`: R8/D2; atualmente bloqueio.
- `ACCESS_MATRIX.md`: papéis e D4.
- `TIMEZONE_POLICY.md`: dia BRT e instantes UTC.
