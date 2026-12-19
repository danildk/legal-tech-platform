# ---------- Сборка ----------
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json ./
COPY tsconfig.base.json ./
COPY packages/db/package.json packages/db/
COPY apps/backend/identity/package.json apps/backend/identity/
COPY apps/backend/org/package.json apps/backend/org/
COPY apps/backend/gateway/package.json apps/backend/gateway/

RUN npm install --workspaces --include-workspace-root --no-audit --no-fund

COPY packages/db packages/db
COPY apps/backend/identity apps/backend/identity
COPY apps/backend/org apps/backend/org
COPY apps/backend/gateway apps/backend/gateway

RUN npm run generate -w packages/db
RUN npm run build -w packages/db && npm run build -w apps/backend/identity \
    && npm run build -w apps/backend/org && npm run build -w apps/backend/gateway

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

WORKDIR /app/apps/backend/gateway
EXPOSE 4000
CMD ["node", "dist/app.js"]
