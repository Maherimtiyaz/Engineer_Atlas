# One container for the Lab: the built app and its API from the same origin (docs/SYSTEM_ARCHITECTURE.md).
# Build from this folder:   docker build -t mahek-lab .
# Run (see server/README.md for every setting):
#   docker run -p 8080:8080 -e LAB_DATABASE_URL=... -e LAB_PUBLIC_URL=https://... -e ANTHROPIC_API_KEY=... mahek-lab
# Secrets are passed at run time only; none is baked into the image.

# 1. Compile the curriculum (YAML + Markdown → JSON).
FROM ghcr.io/astral-sh/uv:0.11.32-python3.13-trixie-slim AS content
WORKDIR /src
COPY tools/ tools/
COPY content/ content/
RUN cd tools && uv sync --locked --no-dev && uv run labcontent build ../content /out/data

# 2. Build the app (includes the self-hosted Pyodide runtime).
FROM node:22-trixie-slim AS app
WORKDIR /src/app
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY app/ ./
COPY --from=content /out/data public/data
RUN npm run build

# 3. The server.
FROM ghcr.io/astral-sh/uv:0.11.32-python3.13-trixie-slim
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1
WORKDIR /srv/server
COPY server/pyproject.toml server/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY server/ ./
RUN uv sync --locked --no-dev
COPY --from=app /src/app/dist /srv/app
RUN useradd --system --uid 10001 lab && chown -R lab /srv
USER lab
ENV LAB_ENV=production LAB_STATIC_DIR=/srv/app LAB_CONTENT_DIR=/srv/app/data PATH="/srv/server/.venv/bin:$PATH"
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/api/health')"
CMD ["sh", "-c", "labserver migrate && labserver serve --host 0.0.0.0 --port 8080"]
