# Hub Next.js 14 — imagem para o serviço `hub` do compose Dokploy.
# Build context esperado: a raiz de `hub/` (o compose aponta context: ../../hub).

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* é resolvido em build-time pelo Next — precisa chegar aqui.
ARG NEXT_PUBLIC_PB_URL=http://localhost:8090
ARG NEXT_PUBLIC_CARTO_BASEMAPS_KEY=""
ENV NEXT_PUBLIC_PB_URL=${NEXT_PUBLIC_PB_URL}
ENV NEXT_PUBLIC_CARTO_BASEMAPS_KEY=${NEXT_PUBLIC_CARTO_BASEMAPS_KEY}
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
COPY --from=builder /app ./
EXPOSE 3000
CMD ["npm", "start"]
