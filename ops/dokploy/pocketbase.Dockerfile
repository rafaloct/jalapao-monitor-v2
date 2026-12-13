# PocketBase — imagem para o serviço `pocketbase` do compose Dokploy.
# Build context esperado: a raiz do repositório (o compose aponta context: ../..).
#
# Binário oficial do GitHub (mesma versão da VM de produção, ops/gcp/vm/pocketbase.Dockerfile).
# A imagem pocketbase/pocketbase não existe no Docker Hub público: o pull é negado no host.
# As migrations JS versionadas em ops/pocketbase/pb_migrations são copiadas para
# /pb/pb_migrations e aplicadas automaticamente no `serve` (PocketBase >=0.23).

FROM alpine:3.20

ARG PB_VERSION=0.40.6

RUN apk add --no-cache ca-certificates unzip wget \
 && wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_amd64.zip" -O /tmp/pb.zip \
 && unzip /tmp/pb.zip pocketbase -d /pb/ \
 && rm /tmp/pb.zip && chmod +x /pb/pocketbase

# Migrations do repo -> diretório de migrations lido pelo `serve`.
COPY ops/pocketbase/pb_migrations/ /pb/pb_migrations/

EXPOSE 8090

# Caminhos explícitos para não depender do WORKDIR/defaults da imagem base.
# --dir = dados (montado como volume pb_data em /pb/pb_data no compose).
# pb_public fica dentro de --dir (layout oficial); hooks em /pb/pb_hooks.
ENTRYPOINT ["/pb/pocketbase"]
CMD ["serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", "--migrationsDir=/pb/pb_migrations", "--hooksDir=/pb/pb_hooks"]
