# syntax=docker/dockerfile:1
# Slim Ubuntu with Node from the official tarball. The final stage adds only
# Playwright's Chromium headless shell and its system libraries, which is what
# PDF printing needs. The full Playwright image also ships Firefox and WebKit
# and pushes the image past the 1.6 GB budget.
ARG UBUNTU_IMAGE=ubuntu:noble@sha256:168a88cc61bdd95c8f871e3903d4e0a525e340c2b28a70dadd6d1503ecc7c391

FROM ${UBUNTU_IMAGE} AS node-dist
ARG NODE_VERSION=26.13.1
ARG TARGETARCH
ARG DEBIAN_FRONTEND=noninteractive
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl; \
    case "${TARGETARCH:-$(dpkg --print-architecture)}" in amd64) arch=x64 ;; arm64) arch=arm64 ;; *) exit 1 ;; esac; \
    file="node-v${NODE_VERSION}-linux-${arch}.tar.gz"; \
    cd /tmp; \
    curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/${file}"; \
    curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt" | grep " ${file}\$" | sha256sum -c -; \
    mkdir /node; \
    tar -xzf "${file}" -C /node --strip-components=1 --exclude='*/share' --exclude='*/include' --exclude='*/CHANGELOG.md' --exclude='*/README.md'

FROM ${UBUNTU_IMAGE} AS node
ARG DEBIAN_FRONTEND=noninteractive
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates libatomic1; \
    rm -rf /var/lib/apt/lists/*
COPY --from=node-dist /node /usr/local

FROM node AS pnpm
RUN npm install -g pnpm@12.23.0 && rm -rf /root/.npm

FROM pnpm AS build
ARG VITE_DEV_KIT
# Railway passes service variables as build args, so the dev kit can never be built there.
ARG RAILWAY_ENVIRONMENT_NAME
RUN if [ -n "${RAILWAY_ENVIRONMENT_NAME}" ] && [ -n "${VITE_DEV_KIT}" ]; then \
      echo "VITE_DEV_KIT stays off Railway" >&2; exit 1; \
    fi
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json vite.config.ts lingui.config.ts ./
COPY src ./src
RUN pnpm build

FROM pnpm AS prod-deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

FROM node
ARG DEBIAN_FRONTEND=noninteractive
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
# The Chromium build follows the `playwright` dependency, so the PDF worker and its browser never drift.
COPY package.json /tmp/package.json
RUN set -eux; \
    version="$(node -p 'require("/tmp/package.json").dependencies.playwright')"; \
    npx --yes "playwright@${version}" install --with-deps --only-shell chromium; \
    rm -rf /var/lib/apt/lists/* /root/.npm /root/.cache /tmp/*; \
    useradd --create-home --uid 10001 --shell /usr/sbin/nologin app
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080
COPY --chown=app:app package.json ./
COPY --from=prod-deps --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/dist ./dist
COPY --chown=app:app src/domain ./src/domain
COPY --chown=app:app src/server ./src/server
COPY --chown=app:app tests/fixtures/coach ./tests/fixtures/coach
RUN mkdir -p /app/.data && chown app:app /app/.data
# The print HTML lays out with the editor's own template CSS and fonts.
COPY --chown=app:app src/web/features/paper/templates ./src/web/features/paper/templates
COPY --chown=app:app src/web/ui/fonts ./src/web/ui/fonts
USER app
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --start-period=10s --retries=10 \
    CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "src/server/main.ts"]
