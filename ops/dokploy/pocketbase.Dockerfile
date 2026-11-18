# PocketBase — imagem para o serviço `pocketbase` do compose Dokploy.
# Build context esperado: a raiz do repositório (o compose aponta context: ../..).
#
# Base oficial pocketbase/pocketbase (binário em /pb/pocketbase).
# As migrations JS versionadas em ops/pocketbase/pb_migrations são copiadas para
# /pb/pb_migrations e aplicadas automaticamente no `serve` (PocketBase >=0.23).

FROM pocketbase/pocketbase:0.40.6

# Migrations do repo -> diretório de migrations lido pelo `serve`.
COPY ops/pocketbase/pb_migrations/ /pb/pb_migrations/

EXPOSE 8090

# Caminhos explícitos para não depender do WORKDIR/defaults da imagem base.
# --dir = dados (montado como volume pb_data em /pb/pb_data no compose).
# pb_public fica dentro de --dir (layout oficial); hooks em /pb/pb_hooks.
ENTRYPOINT ["/pb/pocketbase"]
CMD ["serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", "--migrationsDir=/pb/pb_migrations", "--hooksDir=/pb/pb_hooks"]
