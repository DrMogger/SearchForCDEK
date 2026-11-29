FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && mkdir -p /app/data /app/backups && chown node:node /app/data /app/backups
COPY --chown=node:node server ./server
COPY --chown=node:node web ./web
USER node
ENV HOST=0.0.0.0 PORT=4180 DATABASE_PATH=/app/data/gruzopotok.sqlite
EXPOSE 4180
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:4180/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server/index.mjs"]
