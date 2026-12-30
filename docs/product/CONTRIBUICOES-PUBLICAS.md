# Contribuições públicas: fotos de turistas, guia colaborador e foto do dia do posto

> Proposta (15/12/2026), decisões D1–D6 tomadas no mesmo dia (§9). A fase F1
> (fotos de visitante com moderação) está implementada: migration
> `1797600000_ctb1_place_media.js`, `hub/src/lib/contrib/`,
> `/api/contribuicoes/*`, `/painel/contribuicoes`. As telas estão no Figma:
> https://www.figma.com/design/k58znRQ5QM4UGwSxXIIJeP
> (página "Contribuições": turista T1–T3, guia V1–V4, gestão P1, posto O1).

## 1. Por que

O app do turista (TWA de `/atrativos`, #268) já mostra situação, mapa e
"perto de mim". O que falta para ele ser útil no Jalapão é **informação
recente e confiável**: como está o lugar hoje, onde exatamente fica, se a
estrada passa. Isso não se mantém com uma equipe pequena. Quem está no
território todo dia é que pode manter: operadores de posto, guias e os
próprios visitantes.

Ao mesmo tempo, o catálogo tem problemas conhecidos:

- 36 de 66 estabelecimentos com coordenada repetida (centro da cidade, ver
  `projectHospitalityMarkers`);
- 80 atrativos ainda fora do formato versionado (#234);
- fotos só pelo painel admin do PocketBase (IMG-1).

As contribuições são a forma de resolver isso **sem abrir mão da
curadoria**.

Três fontes, com níveis de confiança diferentes:

| Fonte | Identidade | O que envia | Publicação |
|---|---|---|---|
| **Equipe do local** (posto) | conta `posto-NN` já vinculada no tablet (`DeviceSession`) | foto do dia (mesmo enquadramento), vídeo curto opcional | direta; só volta para revisão se denunciada |
| **Guia colaborador** | conta leve: e-mail + código de 6 dígitos (OTP do PocketBase), papel novo `colaborador` | coordenada com precisão, foto do dia, condições de acesso, proposta de atrativo novo | pré-moderada; vira "confiável" depois de N aprovações (D3) |
| **Visitante** | nenhuma (sem login) | foto do atrativo onde está, legenda curta | sempre pré-moderada |

## 2. Princípios (o que não negociamos)

1. **Nada de visitante aparece sem revisão humana.** É um projeto
   institucional (UFT/FAPT/SEPLAN): uma foto imprópria publicada com o nome
   do projeto custa mais que qualquer ganho de agilidade. Os filtros
   automáticos **reduzem a fila**, não substituem a revisão.
2. **Sem biometria, rostos desfocados.** Detecção de rosto serve só para
   desfocar; nunca para reconhecer (alinhado a #10/#95). O desfoque acontece
   no servidor, antes de qualquer pessoa da moderação ver a imagem. Quando
   possível, também no aparelho, antes do envio.
3. **Localização mínima.** Do visitante guardamos a **distância até o
   atrativo** e a precisão, não a coordenada. Do guia guardamos a coordenada,
   porque ela é o dado que ele veio trazer, com consentimento explícito.
4. **Offline primeiro.** Sem sinal na maior parte do território: tudo é
   salvo no aparelho e enviado depois (até 7 dias). A data é a da captura, e
   o servidor registra também a de recebimento.
5. **Interoperar, não duplicar.**
   - A foto aprovada pode virar a capa de `places.image` (IMG-1).
   - A coordenada aprovada atualiza `places.latitude/longitude` com evento
     auditável, como em `place_merge_events`.
   - O atrativo novo entra em `places` com `status=pending` e segue o fluxo
     de governança CLPI que já existe (`requires_community_approval`,
     `community_approvals`).
   - Câmeras (`live_source`, ADR 0002) são outra fonte do mesmo "como está
     agora", não um sistema paralelo.
6. **O dado precisa servir à pesquisa.** A foto do dia do posto, tirada do
   mesmo ponto, é uma série temporal (nível de água, lotação visível,
   vegetação). Ela precisa de horário e enquadramento consistentes, ou não
   serve como dado. Contagem de fotos **não** é métrica de visitação (#206).

## 3. Jornadas (telas no Figma)

**Visitante (T1–T3)**
- **T1:** na página do atrativo (`/atrativos/[id]`), "Fotos de hoje" mostra a
  fonte (Equipe / Guia / Visitante) e a hora. Há o botão "Enviar uma foto de
  hoje" e o link "Denunciar".
- **T2:** o visitante escolhe ou tira a foto e vê as conferências feitas no
  aparelho:
  - data de captura (EXIF ou momento da escolha);
  - distância até o atrativo, se ele autorizou a localização;
  - rostos desfocados.

  Depois vêm legenda opcional de até 140 caracteres, o consentimento
  (licença, D2), a verificação anti-robô (Turnstile, D4) e o envio.
- **T3:** três estados possíveis:
  - recebida;
  - guardada sem sinal, com envio automático;
  - recusada automaticamente, com o motivo (print de tela, repetida,
    imprópria, antiga, limite diário).

**Guia colaborador (V1–V4)**
- **V1:** entra só com e-mail e código, sem senha.
- **V2:** "Modo coletor": atrativos perto, ordenados pelo que **mais precisa
  de dado** (coordenada aproximada, sem foto há dias). Mostra o status do
  aparelho e quantos registros esperam sinal.
- **V3:** registro no local:
  - coordenada com precisão, distância até o valor do catálogo e a dica de
    "fique na entrada";
  - foto do dia;
  - condições: aberto?, estrada, cobrança.
- **V4:** propor um atrativo que não está no mapa, com a pergunta sobre quem
  cuida do lugar (público / privado / comunidade / não sei).

**Gestão (P1)**
- Em `/painel` › Contribuições, cada item da fila mostra:
  - fonte e distância;
  - selos dos filtros automáticos;
  - legenda;
  - as ações Aprovar, Recusar (com motivo) e Usar como capa.
- Na lateral:
  - coordenadas a confirmar (catálogo × mediana das leituras dos guias, com
    a dispersão) e o botão "Atualizar coordenada";
  - propostas de atrativos novos;
  - denúncias.
- O gestor de um atrativo modera só o próprio local. A coordenação modera
  tudo.

**Posto (O1)**
- No app de campo, o botão "Foto do dia" na barra de todas as telas de posto
  (fervedouro, contador, reservas) abre uma folha com:
  - a foto de ontem, como referência de enquadramento;
  - o visor da câmera;
  - "Tirar foto";
  - "Vídeo de 15 s", só no Wi-Fi.
- O envio entra no mesmo outbox do sync, e o badge de sync conta a foto.

## 4. Modelo de dados (PocketBase)

Duas coleções novas e um papel novo. Todas fechadas para anônimos: quem
escreve é o Hub, com a conta de serviço, ou o tablet, com a conta do posto.
Leitura pública só pela projeção do Hub, como já acontece em
`/api/atrativos/*`.

### `place_media`

| Campo | Tipo | Notas |
|---|---|---|
| `place` | relation `places` | obrigatório (proposta de atrativo novo cria antes o `places` pendente) |
| `source` | select | `posto \| colaborador \| visitante` |
| `author` | relation `users` | vazio para visitante |
| `device_hash` | text | SHA-256 de id aleatório do aparelho + sal do servidor; só para limite e repetição |
| `file` | file | jpeg/webp, re-codificado pelo servidor (máx. 1600 px, sem EXIF), thumbs `160x160`, `480x480`, `800x0` |
| `kind` | select | `photo \| video` (vídeo só `posto`, D5) |
| `captured_at` | date | do aparelho/EXIF; recusa se > 48 h |
| `received_at` | autodate | |
| `distance_m` | number | distância até o atrativo no envio (vazio = sem localização) |
| `accuracy_m` | number | |
| `caption` | text (140) | passa por lista de termos bloqueados |
| `status` | select | `recebida \| aprovada \| recusada \| oculta` |
| `checks` | json | resultado dos filtros: `{safe:{adult,violence,racy}, faces_blurred, text_ratio, phash, dup_of, age_h}` |
| `reject_reason` | select | `impropria \| print_texto \| repetida \| antiga \| fora_do_local \| baixa_qualidade \| outra` |
| `reviewed_by` / `reviewed_at` | relation / date | |
| `reports` | number | denúncias; ≥ 3 → `oculta` até revisão |
| `license` | select | D2 |
| `is_daily_shot` | bool | foto do dia do posto (série de pesquisa) |

### `place_observations`

Para registros do guia: coordenada, condições e propostas.

| Campo | Tipo | Notas |
|---|---|---|
| `place` | relation `places` | |
| `author` | relation `users` | obrigatório |
| `kind` | select | `coordenada \| condicao \| proposta` |
| `lat`, `lng`, `accuracy_m` | number | `coordenada` exige `accuracy_m ≤ 25` |
| `payload` | json | condições `{aberto, estrada, cobranca}` |
| `observed_at` | date | do aparelho |
| `status` | select | `recebida \| aceita \| descartada` |

A coordenada consolidada é calculada:
- regra: mediana de ≥ 3 leituras aceitas de ≥ 2 autores, com dispersão ≤ 30 m;
- uso: vira a sugestão na tela P1;
- aplicação: só por ação humana, que grava um evento (`place_coordinate_events`
  ou reuso de `place_merge_events`, D6).

### Papel `colaborador`

- Entra no enum `users.role` (aditivo, como `agente_arrecadador`).
- Na `ACCESS_MATRIX` (#170), pode só criar `place_observations` e
  `place_media` com `source=colaborador` via Hub.
- Login por OTP. O PocketBase 0.40 tem `otp` na coleção `users`; habilitar
  com o SMTP já usado (ou a definir).

## 5. Filtros automáticos (pipeline no Hub)

Rota `POST /api/contribuicoes/foto`. Roda no servidor do Hub. O cliente
nunca fala com o PocketBase direto. Ordem: do mais barato ao mais caro.

1. **Portão:** Turnstile válido (visitante). Limites por `device_hash` e por
   IP: 5 fotos/dia/atrativo e 20/dia no total. Tamanho ≤ 12 MB. MIME pelo
   conteúdo, não pela extensão.
2. **Re-codificação** (`sharp`): decodifica, rejeita o que não for imagem,
   corrige a rotação, remove todo EXIF/XMP e redimensiona para ≤ 1600 px.
   Imagem < 600 px → `baixa_qualidade`.
3. **Data:** `captured_at` vem do EXIF original (lido antes de remover) ou
   do cliente. Mais de 48 h → `antiga`.
4. **Local:** `distance_m` > raio do atrativo (padrão 2 km, D1) →
   `fora_do_local`. Sem localização não recusa, mas marca para revisão
   cuidadosa.
5. **Repetida:** hash perceptual (dHash 64 bits) contra as últimas 500 fotos
   do atrativo. Distância de Hamming ≤ 6 → `repetida`.
6. **Conteúdo** (D4):
   - classificação de imagem imprópria (adulto, violência, sangue) → recusa
     acima do limiar;
   - detecção de rostos → desfoque (sem identificar);
   - proporção de texto (OCR/detecção de texto) alta → `print_texto`.
7. **Legenda:** lista de termos bloqueados em pt/en/es, sem links e sem
   telefones.
8. Grava `place_media` com `status=recebida`, ou `aprovada` direto se for
   posto ou colaborador confiável. A resposta ao cliente traz só o estado e
   o motivo.

Falha do serviço de conteúdo (passo 6) **não publica**: a foto fica
`recebida` com `checks.safe=null`, e a moderação vê o aviso.

## 6. Leitura pública

- `GET /api/atrativos/[id]/fotos`: só `aprovada`, até 12, as mais recentes.
  Campos: url do thumb, `source`, `captured_at` (BRT via `tz.ts`) e legenda.
  Nunca `author`, `device_hash`, `distance_m` ou `checks`.
- "Hoje" é o dia BRT (`todayBRT`), nunca UTC.
- `/tv` e `/guia` podem mostrar a foto do dia do posto (só `is_daily_shot`).
- `POST /api/contribuicoes/denuncia`: anônimo, limitado por aparelho/IP,
  incrementa `reports`.

## 7. Offline e envio

- **Web/TWA:**
  - a fila fica em IndexedDB e é enviada pelo service worker já existente
    (`sw-atrativos.js`), com Background Sync onde houver e nova tentativa ao
    abrir o app;
  - a foto é reduzida no aparelho para ≤ 1600 px (canvas) antes de guardar,
    porque 3G no Jalapão;
  - desfoque de rosto no aparelho é desejável, mas fica para depois: o do
    servidor é o garantido.
- **App de campo:** novo tipo de item no outbox Drift (`media_upload`),
  enviado depois dos registros de visita. Nunca na frente da fila.

## 8. Riscos e o que fica de fora agora

| Risco | Mitigação |
|---|---|
| Spam/lixo em massa | Turnstile + limites + pré-moderação; nada de visitante aparece sozinho |
| Pessoas identificáveis / menores | desfoque automático + consentimento + recusa manual; termos e privacidade atualizados antes |
| Guia "inventando" coordenada | precisão mínima, ≥ 3 leituras de ≥ 2 autores, aplicação humana com evento |
| Local de comunidade exposto | proposta nova nasce `pending`; CLPI decide `public_layer_visibility` |
| Fila de moderação cresce sem ninguém olhar | métricas da fila no painel; gestor de cada atrativo modera o seu; limite de visitantes por dia |
| Play recusar atualização | atualizar a seção Segurança dos dados (o app passa a coletar fotos e localização aproximada) **antes** de publicar a versão |
| Custo do classificador | 1 chamada por foto que passou nos passos 1–5; estimar com o volume do piloto |

Fora do escopo desta fase:
- vídeo de visitante;
- comentários e avaliações;
- ranking ou gamificação pública de guias (só contagem no perfil e
  agradecimento nos relatórios);
- reconhecimento de qualquer tipo.

## 9. Decisões do mantenedor (15/12/2026)

| | Decisão | Onde está no código |
|---|---|---|
| D1 | Raio "no local": **1 km**. Foto sem localização é aceita e marcada para revisão cuidadosa (padrão proposto; não houve resposta explícita) | `MAX_DISTANCE_M`, `checks.sem_localizacao` |
| D2 | Licença **CC BY 4.0** (reutilizável, com crédito ao projeto) | `LICENSE`, termos §5, consentimento no envio |
| D3 | Guia colaborador publica direto depois de **1** foto aprovada | fase F3 |
| D4 | **Google Cloud Vision** (SafeSearch + rostos + texto) no projeto GCP e **Cloudflare Turnstile** | `contrib/vision.ts`, `contrib/turnstile.ts` |
| D5 | Vídeo do posto: 15 s, só no Wi-Fi, guardado em **bucket GCS** | fase F2 |
| D6 | Mudança de coordenada registrada em **`place_merge_events`** | fase F3 |

Detalhes de F1 que saíram da implementação:

- A conta de serviço é reconhecida nas regras pelo e-mail
  (`hub-servico@jalapao-monitor.invalid`), porque o papel dela
  (`pesquisador`) é só leitura na matriz e não deve ganhar escrita.
- Recusa automática **não grava** a foto; só a recebida vai para o banco.
- Sem a chave da Vision (ou com o serviço fora), a foto entra na fila com
  `checks.vision = "indisponivel"` e **não pode ser aprovada**: a moderação
  usa "Reanalisar", que roda a Vision, desfoca os rostos e regrava o
  arquivo.
- "Usar como capa" aprova e copia o arquivo para `places.image` com o token
  de quem modera (vale a regra de escrita de `places`).
- 3 denúncias → `oculta` até nova revisão.
- Fila offline no navegador (IndexedDB), reenviada ao abrir qualquer página
  de `/atrativos` ou quando a rede volta; descartada após 7 dias.

## 10. Ordem de entrega proposta

1. **F0 — base legal e loja:** `/atrativos/termos`, `/atrativos/privacidade` (legadas redirecionam) e a seção de
   segurança dos dados da Play atualizadas; D1–D6 decididas.
2. **F1 — fotos com moderação (web):**
   - migrations `place_media`;
   - pipeline do §5;
   - fila em `/painel` › Contribuições (P1, só fotos);
   - galeria pública e envio de visitante (T1–T3);
   - testes com imagens sintéticas.
3. **F2 — foto do dia do posto** (implementar como a coleção
   `place_daily_media` da [ADR 0002](../adr/0002-midia-do-dia-e-camera-ao-vivo.md),
   com bytes no bucket GCS — já alinhada a D5 —, e não em `place_media`): botão no app de campo (O1), outbox
   `media_upload`, publicação direta, série no export de pesquisa.
   Depende da release assinada do app (`app-v*`).
4. **F3 — guia colaborador:**
   - papel `colaborador` e OTP;
   - modo coletor (V1–V3), offline;
   - `place_observations` e consolidação de coordenada na lateral de P1.
5. **F4 — atrativo novo por proposta (V4):** cria `places` pendente com
   governança CLPI e se integra a #234.

Cada fase é um PR próprio, com testes. Nenhuma fase mexe nas regras de
`visits`/`place_visits`/`reservations`.
