# ============================================================
#  Стадия 1: ставим зависимости.
#  better-sqlite3 — нативный модуль, для сборки нужны компиляторы.
#  Держим их только здесь, в финальный образ они не попадут.
# ============================================================
FROM node:22-bookworm-slim AS deps

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
# npm ci ставит строго то, что записано в package-lock.json.
# --omit=dev: библиотеки для разработки в образ не попадут.
RUN npm ci --omit=dev

# ============================================================
#  Стадия 2: финальный образ. Только Node и наш код.
# ============================================================
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/data/retro.db

WORKDIR /app

COPY --from=deps /app/server/node_modules ./server/node_modules
COPY server ./server
COPY index.html ./index.html
COPY css ./css
COPY js ./js

# Папка для базы. Снаружи в неё подключается том.
RUN mkdir -p /data && chown -R node:node /data /app

# Не работаем от root.
USER node

EXPOSE 3000
VOLUME ["/data"]

# Docker сам будет проверять, живо ли приложение.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.js"]
