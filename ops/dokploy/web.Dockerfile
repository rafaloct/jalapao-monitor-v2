# Flutter Web do operador — imagem para o serviço `app-web`
# (ops/dokploy/docker-compose.web.yml, hospedado em triovia.org/app/).
# Build context esperado: a raiz do repositório.
#
# PAY_DEVICE_KEY nunca entra aqui: bundle web é público. O checkout web
# vai pelo proxy autenticado do Hub (/api/payments/operator) e
# tooling/web/build_web.sh recusa a variável se ela estiver definida.

FROM debian:bookworm-slim AS build

ARG FLUTTER_VERSION=3.47.7
ARG BASE_HREF=/app/
ARG PB_URL=https://pb-jalapao.ipexdesenvolvimento.cloud
ARG HUB_PUBLIC_URL=https://jalapao.triovia.org

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl git unzip xz-utils \
 && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL \
      "https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_${FLUTTER_VERSION}-stable.tar.xz" \
      -o /tmp/flutter.tar.xz \
 && tar -xJf /tmp/flutter.tar.xz -C /opt \
 && rm /tmp/flutter.tar.xz \
 && git config --global --add safe.directory /opt/flutter

ENV PATH="/opt/flutter/bin:${PATH}"

RUN flutter config --no-analytics \
 && flutter precache --web

WORKDIR /src
COPY . .

RUN BASE_HREF="${BASE_HREF}" \
    PB_URL="${PB_URL}" \
    HUB_PUBLIC_URL="${HUB_PUBLIC_URL}" \
    FLUTTER=flutter \
    bash tooling/web/build_web.sh

FROM nginx:1.27-alpine

COPY ops/dokploy/web.nginx.conf /etc/nginx/conf.d/default.conf
# Build servido sob o prefixo /app (mesmo caminho do --base-href).
COPY --from=build /src/build/web/ /usr/share/nginx/html/app/

EXPOSE 80
