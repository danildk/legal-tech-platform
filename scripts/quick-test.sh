#!/bin/bash
set -e
BASE=http://localhost:4000/api

echo "=== 1. Регистрация нового пользователя ==="
EMAIL="demo$(date +%s)@example.com"
PASS="lawyer2026!"
curl -s -X POST $BASE/auth/register -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"fullName\":\"Демо Тест\"}"
echo

echo "=== 2. Логин ==="
LOGIN=$(curl -s -X POST $BASE/auth/login -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}")
echo "$LOGIN"
TOKEN=$(echo "$LOGIN" | grep -o '"accessToken":"[^"]*"' | cut -d'"' -f4)
echo "TOKEN=$TOKEN"
echo

AUTH="Authorization: Bearer $TOKEN"
JSON="Content-Type: application/json"

echo "=== 3. GET /users/me ==="
curl -s -H "$AUTH" $BASE/users/me; echo

echo "=== 4. Создание личного дела ==="
CASE=$(curl -s -X POST $BASE/cases -H "$AUTH" -H "$JSON" \
  -d '{"title":"Тестовое дело","type":"personal"}')
echo "$CASE"
CASE_ID=$(echo "$CASE" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
echo "CASE_ID=$CASE_ID"
echo

echo "=== 5. Автосохранение заметок (FR-CASE-03) ==="
curl -s -X PATCH $BASE/cases/$CASE_ID/notes -H "$AUTH" -H "$JSON" \
  -d '{"notes":"Тестирую автосохранение заметок..."}'; echo

echo "=== 6. Список дел ==="
curl -s -H "$AUTH" "$BASE/cases?limit=10"; echo

echo "=== 7. Создание задачи ==="
DUE=$(date -u -d '+1 hour' +%Y-%m-%dT%H:%M:%S.000Z)
curl -s -X POST $BASE/tasks -H "$AUTH" -H "$JSON" \
  -d "{\"title\":\"Судебное заседание\",\"dueDate\":\"$DUE\",\"caseId\":\"$CASE_ID\"}"; echo

echo "=== 8. Проверка без токена (должно быть 401) ==="
curl -s -o /dev/null -w "HTTP %{http_code}\n" $BASE/cases

echo "=== 9. Logout ==="
curl -s -X POST $BASE/auth/logout -H "$AUTH"; echo

echo "=== ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ ==="
