# ---------- Сборка ----------
FROM node:20-alpine AS builder

WORKDIR /app

# Сначала манифесты — для кэширования слоя npm install
COPY package.json ./
COPY tsconfig.base.json ./
COPY packages/db/package.json packages/db/
COPY apps/backend/identity/package.json apps/backend/identity/
COPY apps/backend/org/package.json apps/backend/org/
COPY apps/backend/gateway/package.json apps/backend/gateway/
COPY apps/backend/case/package.json apps/backend/case/
COPY apps/backend/agreement/package.json apps/backend/agreement/
COPY apps/backend/scheduler/package.json apps/backend/scheduler/
COPY apps/backend/comm/package.json apps/backend/comm/

RUN npm install --workspaces --include-workspace-root --no-audit --no-fund

# Исходники, схема и миграции
COPY packages/db packages/db
COPY apps/backend/identity apps/backend/identity
COPY apps/backend/org apps/backend/org
COPY apps/backend/gateway apps/backend/gateway
COPY apps/backend/case apps/backend/case
COPY apps/backend/agreement apps/backend/agreement
COPY apps/backend/scheduler apps/backend/scheduler
COPY apps/backend/comm apps/backend/comm

# Генерация Prisma-клиента (в корневой node_modules) и сборка TS всех workspace'ов
RUN npm run generate -w packages/db
RUN npm run build -w packages/db && npm run build -w apps/backend/identity \
    && npm run build -w apps/backend/org && npm run build -w apps/backend/gateway \
    && npm run build -w apps/backend/case && npm run build -w apps/backend/agreement \
    && npm run build -w apps/backend/scheduler && npm run build -w apps/backend/comm

# ---------- Runtime ----------
FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/tsconfig.base.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/db/package.json packages/db/
COPY --from=builder /app/packages/db/dist packages/db/dist
COPY --from=builder /app/apps/backend/identity/package.json apps/backend/identity/
COPY --from=builder /app/apps/backend/identity/dist apps/backend/identity/dist
COPY --from=builder /app/apps/backend/org/package.json apps/backend/org/
COPY --from=builder /app/apps/backend/org/dist apps/backend/org/dist
COPY --from=builder /app/apps/backend/gateway/package.json apps/backend/gateway/
COPY --from=builder /app/apps/backend/gateway/dist apps/backend/gateway/dist
COPY --from=builder /app/apps/backend/case/package.json apps/backend/case/
COPY --from=builder /app/apps/backend/case/dist apps/backend/case/dist
COPY --from=builder /app/apps/backend/agreement/package.json apps/backend/agreement/
COPY --from=builder /app/apps/backend/agreement/dist apps/backend/agreement/dist
COPY --from=builder /app/apps/backend/scheduler/package.json apps/backend/scheduler/
COPY --from=builder /app/apps/backend/scheduler/dist apps/backend/scheduler/dist
COPY --from=builder /app/apps/backend/comm/package.json apps/backend/comm/
COPY --from=builder /app/apps/backend/comm/dist apps/backend/comm/dist

WORKDIR /app/apps/backend/agreement
EXPOSE 4004
CMD ["node", "dist/app.js"]
