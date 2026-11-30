FROM node:24-trixie-slim
COPY deploy/download-debs.mjs /tmp/download-debs.mjs
RUN --mount=type=cache,target=/var/cache/apt --mount=type=cache,target=/var/lib/apt/lists rm -f /etc/apt/apt.conf.d/docker-clean && apt-get update && node /tmp/download-debs.mjs poppler-utils postgresql-client-17 chromium ca-certificates && apt-get install -y --no-install-recommends poppler-utils postgresql-client-17 chromium ca-certificates && rm -rf /var/lib/apt/lists/* /tmp/download-debs.mjs
ARG APP_UID=1000
ARG APP_GID=1000
RUN groupmod -o -g "$APP_GID" node && usermod -o -u "$APP_UID" -g "$APP_GID" node
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && mkdir -p /app/data /app/backups && chown node:node /app/data /app/backups
COPY --chown=node:node server ./server
COPY --chown=node:node web ./web
USER node
ENV HOST=0.0.0.0 PORT=4180 BROWSER_EXECUTABLE_PATH=/usr/bin/chromium PG_CLIENT_MODE=native
EXPOSE 4180
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:4180/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server/index.mjs"]
