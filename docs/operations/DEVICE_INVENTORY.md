# Inventário de dispositivos — registro e operação

- **Tarefa:** [Issue #108](https://github.com/rafaloct/jalapao-monitor-v2/issues/108)
  (epic #14, proposta 14.1 de
  [`docs/proposals/EPIC_DECOMPOSITION.md`](../proposals/EPIC_DECOMPOSITION.md)),
  executada no ciclo de auto-desenvolvimento sobre `develop`.
- **Status:** `REGISTRO INICIAL` — schema aprovável e exemplar **sintético**;
  nenhum dispositivo real está cadastrado (aquisição/alocação de hardware é
  decisão e ação humanas).
- **Schema executável:** [`data/devices/inventory.schema.json`](../../data/devices/inventory.schema.json)
  (JSON Schema draft 2020-12, mesma convenção de
  [`docs/contracts/schema/command-envelope.schema.json`](../contracts/schema/command-envelope.schema.json)).
- **Depende de:** [matriz de acesso aprovada](../security/ACCESS_MATRIX.md)
  (ata na #13) — linha `devices` cadastro/pareamento/revogação e §5
  provisionamento; frota prevista no epic #14.

## 1. Objetivo e escopo

Manter um **registro versionado** da frota de dispositivos do território
(tablets, TVs/kiosks, impressoras térmicas, câmeras, leitores QR e roteadores)
com **estado, dono e atrativo**, de forma que:

- cada dispositivo tenha identidade estável (`device_id`) rastreável em
  comandos, heartbeats e evidências (o envelope de comandos já exige
  `device_id` — ver [`monitoring-session.md`](../contracts/monitoring-session.md) §1);
- o ciclo de vida de **pareamento** da matriz (§5: cadastro → código → token →
  revogação) fique auditável sem armazenar segredo;
- perda, manutenção e baixa sejam visíveis para a operação e para o plano de
  manejo.

Este documento **não** cria backend: a collection `devices` do PocketBase é
futura (a matriz a prevê, mas nenhuma API a implementa). O registro é um
documento de dados versionado no repositório — suficiente para a frota inicial
(~10 atrativos, dezenas de dispositivos).

## 2. Artefatos

| Artefato | Path | Estado |
|---|---|---|
| Schema do registro | `data/devices/inventory.schema.json` | entregue nesta tarefa |
| Registro canônico | `data/devices/inventory.json` | **a instanciar** — só passa a existir quando houver dispositivo real a registrar (`dataset_state: "operational"`); criá-lo agora com dados fictícios misturaria sintético e real |
| Registro inicial | §6 deste documento | entregue: forma vazia + exemplar sintético, ambos válidos contra o schema |

## 3. Modelo de dados

O registro é um objeto JSON único:

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `schema_version` | string SemVer | sim | `"1.0.0"` nesta versão; leitores rejeitam major incompatível |
| `dataset` | string const | sim | `"jalapao_device_inventory"` |
| `dataset_state` | enum | sim | `empty` (registro inicial) · `synthetic` (só exemplos não-reais) · `operational` (contém dispositivos reais) |
| `updated_at` | RFC 3339 UTC | sim | Momento da última alteração do registro |
| `devices` | array | sim | Itens conforme §3.1; `device_id` único (revisão/CI — o schema não impõe unicidade). Vazio no registro inicial |

### 3.1 Item `devices[]`

| Campo | Tipo | Obrig. | Regra |
|---|---|---|---|
| `device_id` | slug `^[a-z0-9-]+$` | sim | Identidade estável e única (ex.: `tablet-fervedouro-ceica-01`); sintéticos levam o marcador `sint` |
| `type` | enum | sim | `tablet`, `tv_display`, `thermal_printer`, `camera`, `qr_reader`, `router`, `other` — a frota do epic #14; `other` exige `notes` |
| `state` | enum | sim | §4 — estado físico-operacional |
| `owner` | string | sim | Dono/responsável **institucional** (ex.: `UFT`, empreendimento, associação) — nunca pessoa física |
| `place_id` | string \| null | sim | Vínculo lógico com `places.id` do atrativo — mesma convenção textual de `place_visits.place_id` (sem integridade referencial); `null` quando não vinculado a atrativo |
| `site` | string \| null | — | Local livre quando `place_id` é `null` (ex.: `base-operacional`); `null` quando `place_id` preenchido |
| `label` | string | — | Nome de exibição humano |
| `make_model` | string \| null | — | Fabricante/modelo (ex.: `Samsung SM-T835`) |
| `serial` | string \| null | — | Série patrimonial; não é segredo, mas não replicar fora do registro |
| `os_version` | string \| null | — | OS/firmware no último inventário |
| `app_version` | string \| null | — | Versão do app/serviço principal (ex.: APK do monitor) |
| `pairing` | object | — | §4.1 — ciclo de vida da credencial, ortogonal ao estado físico |
| `notes` | string | — | Observações; obrigatório se `type` = `other` |

## 4. Estados e transições

`state` reflete a situação físico-operacional (o aparelho), `pairing.status`
reflete a credencial (o token). Um tablet `active` pode ter `pairing.revoked`
(token vazado, aguardando re-pareamento); um `planned` nunca tem `paired`.

```text
state:      planned ──▶ registered ──▶ active ◀──▶ maintenance
                │           │            │              │
                └───────────┴────────────┴──────┬───────┘
                                                ▼
                                        lost (extravio) · retired (baixa)
```

- `planned` — previsto no orçamento/epic, não adquirido. Entra no registro
  para planejamento de frota.
- `registered` — adquirido e cadastrado; em estoque/staging, ainda não em campo.
- `active` — implantado e operando no atrativo/site.
- `maintenance` — temporariamente fora de operação (reparo, atualização).
- `lost` — extraviado/roubado. Exige `pairing.status = "revoked"` — ver §5.
- `retired` — baixa definitiva do inventário ativo; permanece no registro
  para histórico patrimonial.

### 4.1 `pairing` (credencial — ACCESS_MATRIX §5)

```text
none ──▶ pending ──▶ paired ──▶ revoked
          (código emitido)   (token ativo)   (perda/rotação/baixa)
```

| Campo | Regra |
|---|---|
| `status` | `none` sem credencial; `pending` código de pareamento emitido; `paired` token vigente; `revoked` token revogado |
| `paired_at` / `revoked_at` | Timestamps UTC dos eventos |
| `token_ref` | Referência **opaca** ao token no backend (ex.: id do registro de auth). **Nunca** o token, código de pareamento, PIN ou qualquer segredo |

## 5. Fluxo de registro

Papéis autorizados (matriz, linha `devices`): **coordenador** cria/atualiza no
território (`C,U(ter)` — cenário T9) e **admin** administra (`A(ter)`).
Operador, gerente, agência, TV e turista **não** cadastram dispositivos.

1. **Cadastro:** ao adquirir ou alocar um dispositivo, o coordenador/admin
   adiciona um item a `devices[]` com `device_id` único, `type`, `state`
   (`planned` ou `registered`), `owner` e `place_id` (ou `null` + `site`).
   Edição em `data/devices/inventory.json`, validada contra o schema, via PR
   normal — nunca commit direto em `main`.
2. **Emissão de pareamento:** ao emitir o código de pareamento (matriz §5.1),
   registrar `pairing.status = "pending"`. O código **não** vai para o registro.
3. **Ativação:** após o app trocar o código pelo token de dispositivo,
   `pairing.status = "paired"`, `paired_at`, `token_ref` opaco e
   `state = "active"` quando o dispositivo entrar em operação.
4. **Manutenção/substituição:** `state ⇄ maintenance`; troca de aparelho
   mantém o histórico (aparelho antigo vai a `retired`, novo recebe
   `device_id` próprio — `device_id` não é reutilizado).
5. **Perda/comprometimento:** revogar o token no backend **primeiro**
   (matriz §5.4), depois registrar `state = "lost"`,
   `pairing.status = "revoked"`, `revoked_at`. Re-pareamento de outro
   aparelho segue o passo 2.
6. **Baixa:** `state = "retired"` + `pairing.revoked`; item permanece para
   histórico.

## 6. Registro inicial

Dois exemplos válidos contra o schema. **Todos os dados são sintéticos** —
nenhum dispositivo real de campo está cadastrado.

### 6.1 Forma vazia (canônica para o registro inicial)

```json
{
  "$schema": "https://github.com/rafaloct/jalapao-monitor-v2/data/devices/inventory.schema.json",
  "schema_version": "1.0.0",
  "dataset": "jalapao_device_inventory",
  "dataset_state": "empty",
  "updated_at": "2026-11-20T00:00:00Z",
  "devices": []
}
```

### 6.2 Exemplar sintético (cobre tablet, TV, impressora e roteador)

```json
{
  "$schema": "https://github.com/rafaloct/jalapao-monitor-v2/data/devices/inventory.schema.json",
  "schema_version": "1.0.0",
  "dataset": "jalapao_device_inventory",
  "dataset_state": "synthetic",
  "updated_at": "2026-11-20T00:00:00Z",
  "devices": [
    {
      "device_id": "tablet-fervedouro-sint-01",
      "type": "tablet",
      "state": "active",
      "owner": "UFT — projeto (sintético)",
      "place_id": "place-fervedouro-sintetico-01",
      "site": null,
      "label": "Tablet Fervedouro (sintético)",
      "make_model": "Samsung SM-T835 (sintético)",
      "serial": "SINT-0001",
      "os_version": "Android 10 (sintético)",
      "app_version": "2.2.0-sint",
      "pairing": {
        "status": "paired",
        "paired_at": "2026-11-19T12:00:00Z",
        "revoked_at": null,
        "token_ref": "pb-auth-sint-01"
      },
      "notes": "Exemplar sintético — tablet de coleta no atrativo."
    },
    {
      "device_id": "tv-display-sint-01",
      "type": "tv_display",
      "state": "registered",
      "owner": "UFT — projeto (sintético)",
      "place_id": "place-fervedouro-sintetico-01",
      "site": null,
      "label": "TV painel de fila (sintético)",
      "pairing": {"status": "none"},
      "notes": "Display público do epic #6 — sem credencial até o feed existir."
    },
    {
      "device_id": "printer-termica-sint-01",
      "type": "thermal_printer",
      "state": "planned",
      "owner": "UFT — projeto (sintético)",
      "place_id": "place-fervedouro-sintetico-01",
      "site": null,
      "label": "Impressora de senhas (sintético)",
      "pairing": {"status": "none"},
      "notes": "Prevista no epic #6 (voucher não-fiscal); ainda não adquirida."
    },
    {
      "device_id": "router-4g-sint-01",
      "type": "router",
      "state": "maintenance",
      "owner": "UFT — projeto (sintético)",
      "place_id": null,
      "site": "base-operacional-sintetica",
      "label": "Roteador 4G da base (sintético)",
      "pairing": {"status": "none"},
      "notes": "Conectividade do epic #14; sem vínculo de atrativo (place_id null + site)."
    }
  ]
}
```

## 7. Validação local

```bash
# schema bem-formado (draft 2020-12)
python3 -c 'import json, jsonschema; s=json.load(open("data/devices/inventory.schema.json")); jsonschema.Draft202012Validator.check_schema(s); print("schema OK")'

# um documento do registro valida contra o schema
python3 -c 'import json, jsonschema; s=json.load(open("data/devices/inventory.schema.json")); d=json.load(open("data/devices/inventory.json")); jsonschema.validate(d, s); print("registry OK")'
```

(O segundo comando pressupõe `data/devices/inventory.json` instanciado —
§2. Nesta entrega, os exemplos da §6 foram extraídos e validados com o mesmo
método; ver evidência no resumo do ciclo.)

## 8. Limites e fora de escopo

- **Sem dados reais:** nenhum dispositivo de campo, série real ou atrativo
  real consta aqui — os `place_id` sintéticos não referenciam `places`
  existentes.
- **Sem backend:** a collection `devices` e os endpoints de
  pareamento/heartbeat são futuros (matriz linha `devices`, tarefa 14.2
  heartbeat — dependente desta). Este registro não alimenta o app, o Hub ou
  o PocketBase.
- **Sem segredos:** o registro nunca contém tokens, códigos de pareamento,
  PINs, senhas ou dados pessoais — `owner` é institucional e `token_ref` é
  opaco. Números de série são patrimoniais; não replicar em artefatos
  públicos.
- **Hardware é humano:** compra, configuração física e ações em tablets de
  campo ficam `#manual` — o registro apenas documenta.
