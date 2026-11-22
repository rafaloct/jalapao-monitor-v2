# Cofre Comunitário Segregado — CLPI & Cartografia Social (AUD-5)

Este diretório versiona **apenas** a política de segregação (`vault_policy_v1.json`),
o schema de manifesto (`manifest.schema.json`) e as regras de isolamento entre
dados comunitários sensíveis e a camada pública operacional do Jalapão Monitor.

## Regra absoluta de segregação (LGPD art. 11 · Convenção 169 OIT · Lei 15.180/2025)

**NUNCA** armazenar ou commitar neste repositório (nem em `hub/public/`, nem em
`data/catalog/`, nem nas collections públicas `places`/`visits`/`place_visits`):

- `pontos_mapa_falado.geojson` (bruto, contendo residências privadas, áreas sagradas ou referências fundiárias);
- áudios de entrevistas e oficinas de cartografia social (ASCOFAGAITA, Povoado do Prata, Mumbuca, Rio Novo, Carrapato, Boa Esperança);
- TCLEs assinados (Termos de Consentimento Livre e Esclarecido) e atas com dados pessoais identificáveis;
- polígonos ou processos fundiários (FCP / INCRA).

O `.gitignore` deste diretório bloqueia preventivamente `restricted/`, `*.geojson`,
áudios (`*.mp3`, `*.wav`, `*.m4a`, `*.ogg`, `*.opus`, `*.aac`) e `*.pdf`.

## Alinhamento com o bucket S3 Object Lock WORM (AWS-2 · `sa-east-1`)

Todos os artefatos sensíveis comunitários devem ser gravados diretamente no bucket
S3 dedicado com **Object Lock em modo `COMPLIANCE`**, versionamento habilitado,
criptografia `SSE-KMS` (`alias/jalapao-clpi-community-vault`) e bloqueio total de
acesso público (`BlockPublicAcls`, `IgnorePublicAcls`, `BlockPublicPolicy`,
`RestrictPublicBuckets`).

Estrutura determinística de chaves S3 definida em `vault_policy_v1.json`:

```text
s3://jalapao-clpi-worm-sa-east-1/
  └── {association_id}/
      ├── geojson/{version}/pontos_mapa_falado.geojson
      ├── audios/{year}/{asset_id}.{ext}
      ├── tcles/{year}/{asset_id}.pdf
      ├── atas-clpi/{year}/{asset_id}.pdf
      ├── fundiario/{year}/{asset_id}.{ext}
      └── manifests/{year}/{manifest_id}.json
```

## Projeção para a camada pública

Um ponto comunitário só entra na camada pública (`places` com `status = "active"`
e `public_layer_visibility = "public_approved"`) após:

1. Registro imutável em `community_approvals` com decisão `approved`, referência de ata
   da associação comunitária competente (ex.: `ascofagaita`, `povoado_do_prata`) e
   `public_projection_allowed = true`;
2. Sanitização explícita removendo residências privadas, áreas sagradas, dados
   fundiários (FCP/INCRA) e quaisquer ponteiros/PII de áudios ou TCLEs;
3. Sem exigência de CADASTUR para associações quilombolas/comunitárias isentas pela
   **IN SECTUR-TO nº 002/2022, art. 2º, parágrafo único**.

Especificação completa: `docs/contracts/community-clpi-vault.md`.
