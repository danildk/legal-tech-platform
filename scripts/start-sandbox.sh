#!/usr/bin/env bash
# Запуск трёх сервисов в песочнице (без Docker) против userspace PostgreSQL.
# Использование: bash /home/z/my-project/scripts/start-sandbox.sh
set -euo pipefail

ROOT=/home/z/my-project
LOGS=/tmp/services
mkdir -p "$LOGS"

# Убиваем ранее запущенные копии сервисов (перезапуск скрипта).
# Процессы запускаются как "node dist/app.js" из cwd сервиса, поэтому
# паттерн — по имени команды.
for name in identity org gateway; do
  if [ -f "$LOGS/$name.pid" ]; then
    kill "$(cat "$LOGS/$name.pid")" 2>/dev/null || true
    rm -f "$LOGS/$name.pid"
  fi
done
pkill -f "node dist/app.js" 2>/dev/null || true
sleep 1

export DATABASE_URL="postgresql://postgres@localhost:55432/legaltech?host=/tmp/pgdata"
export JWT_ACCESS_SECRET="sandbox-access-secret-for-tests-only"
export JWT_REFRESH_SECRET="sandbox-refresh-secret-for-tests-only"
export RABBITMQ_URL="amqp://legaltech:legaltech@localhost:5673"
export APP_URL="http://localhost:4000"
export NODE_ENV="development"
export PORT_IDENTITY=4001
export PORT_ORG=4002
export PORT_GATEWAY=4000

echo "[sandbox] starting identity :4001"
(cd "$ROOT/apps/backend/identity" && PORT=4001 nohup node dist/app.js > "$LOGS/identity.log" 2>&1 & echo $! > "$LOGS/identity.pid")

echo "[sandbox] starting org :4002"
(cd "$ROOT/apps/backend/org" && PORT=4002 nohup node dist/app.js > "$LOGS/org.log" 2>&1 & echo $! > "$LOGS/org.pid")

echo "[sandbox] starting gateway :4000"
(cd "$ROOT/apps/backend/gateway" && PORT=4000 nohup node dist/app.js > "$LOGS/gateway.log" 2>&1 & echo $! > "$LOGS/gateway.pid")

sleep 2
echo "--- health checks ---"
for url in http://localhost:4001/health http://localhost:4002/health http://localhost:4000/health; do
  echo -n "$url -> "
  curl -s -o /dev/null -w "%{http_code}\n" "$url" || echo "FAIL"
done
echo "PIDs: identity=$(cat "$LOGS/identity.pid") org=$(cat "$LOGS/org.pid") gateway=$(cat "$LOGS/gateway.pid")"
