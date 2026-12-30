# tooling/e2e-chain — e2e da cadeia tablet → PocketBase → Hub

Roteiro completo, garantias de isolamento e matriz de cenários:
[docs/operations/E2E_CHAIN.md](../../docs/operations/E2E_CHAIN.md).

```bash
# Só o Hub, automático (PB local real + Playwright)
(cd hub && bash e2e/run-cadeia.sh)

# PB local para os roteiros no tablet
tooling/e2e-chain/pb-local.sh up base        # ou: tablet | situacao
node tooling/e2e-chain/check.mjs             # retrato do PB

# Tablet de TESTE pelo cabo (pacote .e2e, nunca o app de campo)
tooling/e2e-chain/tablet.sh build
tooling/e2e-chain/tablet.sh instalar <serial>
tooling/e2e-chain/tablet.sh conectar <serial>
```

Tudo aqui é sintético e local (`127.0.0.1`). Os scripts recusam qualquer
outro host. `.cache/` (binário do PocketBase, dados, logs) não é versionado.
A senha do gestor sintético local é efêmera (`E2E_MANAGER_PASSWORD` do
ambiente; `run-cadeia.sh`/`pb-local.sh` geram quando ausente) — nunca
literal versionado nem a senha de staging.
