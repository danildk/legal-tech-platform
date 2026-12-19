FROM node:20-alpine
WORKDIR /app

# Копируем только то, что нужно для миграций
COPY package.json ./
COPY tsconfig.base.json ./
COPY packages/db/package.json packages/db/
COPY packages/db/prisma packages/db/prisma

# Устанавливаем зависимости
RUN npm install --workspaces --include-workspace-root --no-audit --no-fund

# Генерируем Prisma клиент (указываем путь к схеме явно)
RUN npx prisma generate --schema /app/packages/db/prisma/schema.prisma

# Команда по умолчанию — применить миграции
CMD ["npx", "prisma", "migrate", "deploy", "--schema", "/app/packages/db/prisma/schema.prisma"]
