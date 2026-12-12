# PocketBase a partir do binário oficial do GitHub (a imagem
# pocketbase/pocketbase usada no Dokploy não existe no Docker Hub público —
# lá ela vem de cache local do host). Mesma versão e mesmas migrations.
FROM alpine:3.20

ARG PB_VERSION=0.40.6

RUN apk add --no-cache ca-certificates unzip wget \
 && wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_amd64.zip" -O /tmp/pb.zip \
 && unzip /tmp/pb.zip pocketbase -d /pb/ \
 && rm /tmp/pb.zip && chmod +x /pb/pocketbase

COPY ops/pocketbase/pb_migrations/ /pb/pb_migrations/

EXPOSE 8090

ENTRYPOINT ["/pb/pocketbase"]
CMD ["serve", "--http=0.0.0.0:8090", "--dir=/pb/pb_data", "--migrationsDir=/pb/pb_migrations", "--hooksDir=/pb/pb_hooks"]
