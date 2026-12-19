#!/usr/bin/env bash
# Развёртывание и запуск userspace PostgreSQL 17 для песочницы.
# Кластер: /tmp/pgdata, сокет: /tmp/pgdata, порт 55432, БД legaltech.
set -euo pipefail

PGBIN=/tmp/pgroot/usr/lib/postgresql/17/bin
PGDATA=/tmp/pgdata

if [ ! -x "$PGBIN/pg_ctl" ]; then
  echo "PostgreSQL не распакован в $PGBIN" >&2
  exit 1
fi

# Инициализация кластера, если ещё не создан
if [ ! -f "$PGDATA/PG_VERSION" ]; then
  echo "[pg] initdb..."
  "$PGBIN/initdb" -D "$PGDATA" -U postgres -A trust \
    --no-instructions -E UTF8 > /tmp/pg-initdb.log 2>&1
  echo "[pg] initdb done"
fi

# Запуск сервера (сокет в PGDATA, чтобы не зависеть от /var/run/postgresql)
if "$PGBIN/pg_ctl" -D "$PGDATA" status > /dev/null 2>&1; then
  echo "[pg] уже запущен"
else
  echo "[pg] starting..."
  "$PGBIN/pg_ctl" -D "$PGDATA" -l /tmp/pg.log -w -t 30 start \
    -o "-c listen_addresses='' -c unix_socket_directories='$PGDATA' -p 55432"
fi

# База и роль
"$PGBIN/psql" -h "$PGDATA" -p 55432 -U postgres -d postgres -tc \
  "SELECT 1 FROM pg_database WHERE datname='legaltech'" | grep -q 1 || \
  "$PGBIN/createdb" -h "$PGDATA" -p 55432 -U postgres legaltech
echo "[pg] БД legaltech готова (host=/tmp/pgdata, port=55432, user=postgres)"
"$PGBIN/pg_isready" -h "$PGDATA" -p 55432
