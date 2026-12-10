# syntax=docker/dockerfile:1

FROM node:22-slim AS base
WORKDIR /app

# Stage 1: Install dependencies
FROM base AS deps
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci

# Stage 2: Build frontend with explicit VITE_API_URL
FROM deps AS frontend-builder
ARG VITE_API_URL=/api/v1
ENV VITE_API_URL=${VITE_API_URL}
COPY frontend ./frontend
COPY docs/sdds/assets/logomarca-seaf-original.png ./docs/sdds/assets/logomarca-seaf-original.png
RUN npm run build --workspace frontend

# Stage 3: Generate Prisma Client for backend
FROM deps AS backend-builder
COPY backend/prisma ./backend/prisma
COPY backend/prisma.config.js ./backend/
COPY backend/src/infrastructure/database/connection-policy.js ./backend/src/infrastructure/database/connection-policy.js
RUN JWT_ACCESS_SECRET=build_placeholder_32bytes_minimum_value npm run prisma:generate --workspace backend

# Stage 4: Production API image (non-root)
FROM node:22-slim AS api
WORKDIR /app
ENV NODE_ENV=production

# ClamAV e necessario porque os scanners de anexos sao fail-closed em producao.
RUN apt-get update \
  && apt-get install -y --no-install-recommends clamav clamav-freshclam \
  && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /app/backend/storage/images /app/backend/storage/attachments /app/backend/storage/chat-attachments /var/lib/clamav \
  && chown -R node:node /app /var/lib/clamav

COPY --from=backend-builder --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node backend/package.json ./backend/
COPY --chown=node:node backend/src ./backend/src
COPY --chown=node:node backend/prisma ./backend/prisma
COPY --chown=node:node backend/prisma.config.js ./backend/
COPY --chown=node:node backend/scripts ./backend/scripts
COPY --chown=node:node scripts/healthcheck.js ./scripts/healthcheck.js
COPY --chown=node:node scripts/docker-entrypoint.sh /app/scripts/docker-entrypoint.sh

USER node
WORKDIR /app/backend
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "/app/scripts/healthcheck.js"]

ENTRYPOINT ["sh", "/app/scripts/docker-entrypoint.sh"]
CMD ["node", "src/server.js"]

# Stage 5: Production Web/Proxy image (nginx serving frontend/dist)
FROM nginx:1.27-alpine AS web
COPY infra/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend-builder /app/frontend/dist /usr/share/nginx/html
EXPOSE 80 443
