# syntax=docker/dockerfile:1
# Imagem do Cloud Run `jalapao-ingest-api` (GCP-3B).
# Multi-stage: o builder instala o pacote + extra `shadow` (SDKs GCP) num
# venv isolado; o runtime copia so o venv e o pacote — sem toolchain de
# build na imagem final. Usuario nao-root; uvicorn honra ${PORT:-8080}
# (contrato do Cloud Run).
#
# Build:  docker build -t jalapao-ingest-api api/
# Run:    docker run -p 8080:8080 -e JALAPAO_API_BACKEND=shadow \
#           -e JALAPAO_API_GCP_PROJECT=<projeto> jalapao-ingest-api

FROM python:3.12-slim AS build
ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
WORKDIR /src
COPY pyproject.toml ./
COPY app ./app
RUN pip install ".[shadow]"

FROM python:3.12-slim AS runtime
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PATH="/opt/venv/bin:$PATH"
RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --shell /usr/sbin/nologin app
COPY --from=build /opt/venv /opt/venv
WORKDIR /app
COPY --chown=app:app app ./app
USER app
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
