#!/usr/bin/env bash
# E2E-прогон всех эндпоинтов через gateway (http://localhost:4000/api/...)
# Проверяются все ветки success/error по API-контрактам ТЗ.
# Использование: bash /home/z/my-project/scripts/e2e-test.sh
set -uo pipefail

BASE="http://localhost:4000"
PASS=0
FAIL=0
declare -a FAILURES=()

# check <название> <ожидаемый код> <фактический код> <тело ответа>
check() {
  local name="$1" expected="$2" actual="$3" body="$4"
  if [ "$expected" = "$actual" ]; then
    PASS=$((PASS+1))
    printf "  \033[32mPASS\033[0m %s [%s] %s\n" "$name" "$actual" "$(echo "$body" | head -c 120)"
  else
    FAIL=$((FAIL+1))
    FAILURES+=("$name: expected $expected, got $actual: $body")
    printf "  \033[31mFAIL\033[0m %s [ожид. %s, факт %s] %s\n" "$name" "$expected" "$actual" "$(echo "$body" | head -c 200)"
  fi
}

req() {
  # req <method> <path> [json-body] [bearer-token] -> "code\nbody"
  local method="$1" path="$2" body="${3:-}" token="${4:-}"
  local args=(-s -m 20 -X "$method" "$BASE$path" -w "\n%{http_code}")
  [ -n "$body" ] && args+=(-H "Content-Type: application/json" -d "$body")
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  curl "${args[@]}"
}

echo "=========================================="
echo "E2E: IDENTITY — регистрация"
echo "=========================================="
TS=$(date +%s)

# 1. Успешная регистрация
R=$(req POST /api/auth/register "{\"email\":\"owner$TS@law.local\",\"password\":\"Passw0rd123\",\"fullName\":\"Иван Иванов\"}")
check "register: успех" 201 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
OWNER_EMAIL="owner$TS@law.local"

# 2. Дублирующийся email -> 400 "Email уже зарегистрирован"
R=$(req POST /api/auth/register "{\"email\":\"owner$TS@law.local\",\"password\":\"Passw0rd456\"}")
check "register: дубликат email -> 400" 400 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "Email уже зарегистрирован" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("register dup: текст ошибки не совпал"); }

# 3. Слабый пароль -> 400 "Пароль должен содержать минимум 8 символов, буквы и цифры"
R=$(req POST /api/auth/register "{\"email\":\"weak$TS@law.local\",\"password\":\"short\"}")
check "register: слабый пароль -> 400" 400 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "минимум 8 символов" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("register weak pwd: текст ошибки не совпал"); }

# 4. Невалидный email -> 400 (валидация формата на бэке, FR-AUTH-05)
R=$(req POST /api/auth/register "{\"email\":\"not-an-email\",\"password\":\"Passw0rd123\"}")
check "register: невалидный email -> 400" 400 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

echo "=========================================="
echo "E2E: IDENTITY — вход"
echo "=========================================="

# 5. Успешный вход (личный кабинет)
R=$(req POST /api/auth/login "{\"email\":\"owner$TS@law.local\",\"password\":\"Passw0rd123\"}")
check "login: успех" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
OWNER_TOKEN=$(echo "$R" | head -1 | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).accessToken)}catch{console.log('')}})")

# 6. Неверный пароль -> 401 "Неверный Email или пароль"
R=$(req POST /api/auth/login "{\"email\":\"owner$TS@law.local\",\"password\":\"WrongPass1\"}")
check "login: неверный пароль -> 401" 401 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "Неверный Email или пароль" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("login bad pwd: текст не 'Неверный Email или пароль'"); }

# 7. Несуществующий email -> тот же 401 (не раскрываем существование)
R=$(req POST /api/auth/login "{\"email\":\"ghost$TS@nowhere.xx\",\"password\":\"Whatever1\"}")
check "login: несуществующий email -> 401 (единая ошибка)" 401 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "Неверный Email или пароль" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("login ghost: текст не единый"); }

echo "=========================================="
echo "E2E: ORG — организация"
echo "=========================================="

# 8. Создание организации
R=$(req POST /api/org/organizations "{\"name\":\"Иванов и партнёры\"}" "$OWNER_TOKEN")
check "org create: успех" 201 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
ORG_JSON=$(echo "$R" | head -1)
ORG_ID=$(echo "$ORG_JSON" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).id)}catch{console.log('')}})")
ORG_KEY=$(echo "$ORG_JSON" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).apiKey)}catch{console.log('')}})")
API_KEY_LEN=${#ORG_KEY}
if [ "$API_KEY_LEN" = "6" ]; then PASS=$((PASS+1)); else FAIL=$((FAIL+1)); FAILURES+=("org create: apiKey длина $API_KEY_LEN, ожидается 6 ($ORG_KEY)"); fi

# 9. Создание организации без токена -> 401
R=$(req POST /api/org/organizations "{\"name\":\"Без токена\"}")
check "org create: без токена -> 401" 401 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 10. Второй пользователь регистрируется и входит
R=$(req POST /api/auth/register "{\"email\":\"member$TS@law.local\",\"password\":\"Member123\",\"fullName\":\"Пётр Петров\"}")
check "member register" 201 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
R=$(req POST /api/auth/login "{\"email\":\"member$TS@law.local\",\"password\":\"Member123\"}")
check "member login" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
MEMBER_TOKEN=$(echo "$R" | head -1 | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).accessToken)}catch{console.log('')}})")

# 11. Join по ключу
R=$(req POST /api/org/organizations/join "{\"apiKey\":\"$ORG_KEY\"}" "$MEMBER_TOKEN")
check "org join: успех" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 12. Повторный join -> 400 "Вы уже являетесь участником этой организации"
R=$(req POST /api/org/organizations/join "{\"apiKey\":\"$ORG_KEY\"}" "$MEMBER_TOKEN")
check "org join: повторно -> 400" 400 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "уже являетесь участником" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("org join dup: текст не совпал"); }

# 13. Join с несуществующим ключом -> 404 "Организация не найдена"
R=$(req POST /api/org/organizations/join "{\"apiKey\":\"ZZZZZZ\"}" "$OWNER_TOKEN")
check "org join: ключ не найден -> 404" 404 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "Организация не найдена" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("org join 404: текст не совпал"); }

# 14. Список участников (админ)
R=$(req GET "/api/org/organizations/$ORG_ID/members" "" "$OWNER_TOKEN")
check "org members: админ видит список" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
MEMBER_COUNT=$(echo "$R" | head -1 | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).members.length)}catch{console.log('0')}})")
[ "$MEMBER_COUNT" = "2" ] && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("org members: ожидалось 2 участника, получено $MEMBER_COUNT"); }

# 15. Список участников (не админ) -> 403 "Только администратор может просматривать участников"
R=$(req GET "/api/org/organizations/$ORG_ID/members" "" "$MEMBER_TOKEN")
check "org members: не админ -> 403" 403 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "Только администратор" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("org members 403: текст не совпал"); }

echo "=========================================="
echo "E2E: IDENTITY — корпоративный вход (orgKey)"
echo "=========================================="

# 16. Корпоративный вход с валидным ключом (участник)
R=$(req POST /api/auth/login "{\"email\":\"member$TS@law.local\",\"password\":\"Member123\",\"orgKey\":\"$ORG_KEY\"}")
check "login+orgKey: участник организации" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
ROLE=$(echo "$R" | head -1 | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).user.role)}catch{console.log('')}})")
[ "$ROLE" = "MEMBER" ] && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("login+orgKey: роль $ROLE, ожидалась MEMBER"); }

# 17. Корпоративный вход с неверным ключом -> 403
R=$(req POST /api/auth/login "{\"email\":\"owner$TS@law.local\",\"password\":\"Passw0rd123\",\"orgKey\":\"BADKEY\"}")
check "login+orgKey: неверный ключ -> 403" 403 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "Недействительный ключ организации" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("login+orgKey 403: текст не совпал"); }

# 18. Третий пользователь (не участник) с валидным ключом -> 403
R=$(req POST /api/auth/register "{\"email\":\"outsider$TS@law.local\",\"password\":\"Outside123\"}" )
R=$(req POST /api/auth/login "{\"email\":\"outsider$TS@law.local\",\"password\":\"Outside123\",\"orgKey\":\"$ORG_KEY\"}")
check "login+orgKey: не участник с чужим ключом -> 403" 403 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

echo "=========================================="
echo "E2E: IDENTITY — восстановление пароля"
echo "=========================================="

# 19. forgot-password для существующего email -> всегда { success: true }
R=$(req POST /api/auth/forgot-password "{\"email\":\"member$TS@law.local\"}")
check "forgot-password: существующий email" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 20. forgot-password для НЕсуществующего email -> тоже { success: true }
R=$(req POST /api/auth/forgot-password "{\"email\":\"nobody$TS@nowhere.xx\"}")
check "forgot-password: несуществующий email -> тоже успех" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q '"success":true' && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("forgot-password ghost: не success:true"); }

# 21. Достаём токен восстановления напрямую из БД (email-сервиса в песочнице нет)
RESET_TOKEN=$(node -e "
const {Client} = require('/tmp/node_modules/pg');
(async () => {
  const c = new Client({host:'/tmp/pgdata', port:55432, user:'postgres', database:'legaltech'});
  await c.connect();
  const r = await c.query(\"SELECT t.token FROM \\\"PasswordResetToken\\\" t JOIN \\\"User\\\" u ON u.id = t.\\\"userId\\\" WHERE u.email = 'member$TS@law.local' ORDER BY t.\\\"createdAt\\\" DESC LIMIT 1\");
  console.log(r.rows[0]?.token ?? '');
  await c.end();
})();
")
if [ -n "$RESET_TOKEN" ]; then PASS=$((PASS+1)); else FAIL=$((FAIL+1)); FAILURES+=("reset token: не найден в БД"); fi

# 22. reset-password: новый пароль совпадает со старым -> 400
R=$(req POST /api/auth/reset-password "{\"token\":\"$RESET_TOKEN\",\"newPassword\":\"Member123\"}")
check "reset-password: тот же пароль -> 400" 400 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "не должен совпадать" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("reset same pwd: текст не совпал"); }

# 23. reset-password: слабый новый пароль -> 400
R=$(req POST /api/auth/reset-password "{\"token\":\"$RESET_TOKEN\",\"newPassword\":\"weak\"}")
check "reset-password: слабый пароль -> 400" 400 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "минимум 8 символов" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("reset weak pwd: текст не совпал"); }

# 24. reset-password: успех
R=$(req POST /api/auth/reset-password "{\"token\":\"$RESET_TOKEN\",\"newPassword\":\"NewPass456\"}")
check "reset-password: успех" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 24a. Сценарий 1 (фикс tokenVersion): логин -> reset-password -> старый refresh -> 401.
# Перед сбросом у нас НЕТ refresh-токена этого пользователя — получаем его
# отдельным логином, затем сбрасываем пароль и пробуем refresh.
R=$(req POST /api/auth/login "{\"email\":\"member$TS@law.local\",\"password\":\"NewPass456\"}")
PRE_RESET_REFRESH=$(echo "$R" | head -1 | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).refreshToken)}catch{console.log('')}})")
[ -n "$PRE_RESET_REFRESH" ] && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("scenario1: не получили refresh перед reset"); }

# Запрашиваем новый токен восстановления для нового пароля и сбрасываем пароль снова
R=$(req POST /api/auth/forgot-password "{\"email\":\"member$TS@law.local\"}")
RESET_TOKEN2=$(node -e "
const {Client} = require('/tmp/node_modules/pg');
(async () => {
  const c = new Client({host:'/tmp/pgdata', port:55432, user:'postgres', database:'legaltech'});
  await c.connect();
  const r = await c.query(\"SELECT t.token FROM \\\"PasswordResetToken\\\" t JOIN \\\"User\\\" u ON u.id = t.\\\"userId\\\" WHERE u.email = 'member$TS@law.local' AND t.\\\"isUsed\\\" = false ORDER BY t.\\\"createdAt\\\" DESC LIMIT 1\");
  console.log(r.rows[0]?.token ?? '');
  await c.end();
})();
")
R=$(req POST /api/auth/reset-password "{\"token\":\"$RESET_TOKEN2\",\"newPassword\":\"Final789\"}")
check "reset-password #2: успех (для сценария инвалидации)" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# ГЛАВНАЯ проверка фикса 1.1: refresh по токену, выданному ДО сброса пароля -> 401
R=$(req POST /api/auth/refresh "{\"refreshToken\":\"$PRE_RESET_REFRESH\"}")
check "СЦЕНАРИЙ 1: refresh со старым refresh после reset-password -> 401" 401 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "Неверный Email или пароль" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("scenario1: текст ошибки refresh после reset не 'Неверный Email или пароль'"); }

# 24b. Позитивный контроль версии: логин -> refresh (свежая версия) -> 200
R=$(req POST /api/auth/login "{\"email\":\"member$TS@law.local\",\"password\":\"Final789\"}")
FRESH_REFRESH=$(echo "$R" | head -1 | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).refreshToken)}catch{console.log('')}})")
FRESH_ACCESS=$(echo "$R" | head -1 | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).accessToken)}catch{console.log('')}})")
R=$(req POST /api/auth/refresh "{\"refreshToken\":\"$FRESH_REFRESH\"}")
check "СЦЕНАРИЙ 1 (контроль): refresh со свежим токеном -> 200" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 24c. logout с устаревшим refresh (версия сброшена) не должен ломаться и не должен
# попадать в чёрный список как «живой» — просто { success: true }.
# Bearer обязателен по контракту -> передаём свежий access-токен.
R=$(req POST /api/auth/logout "{\"refreshToken\":\"$PRE_RESET_REFRESH\"}" "$FRESH_ACCESS")
check "СЦЕНАРИЙ 1: logout с устаревшим refresh -> 200 (не падает)" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 25. Повторное использование токена -> 400 (однократность, FR-AUTH-09)
R=$(req POST /api/auth/reset-password "{\"token\":\"$RESET_TOKEN\",\"newPassword\":\"Another789\"}")
check "reset-password: повтор токена -> 400" 400 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "недействительна или устарела" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("reset reuse: текст не совпал"); }

# 26. Вход со старым паролем -> 401; с новым -> 200
R=$(req POST /api/auth/login "{\"email\":\"member$TS@law.local\",\"password\":\"Member123\"}")
check "login: старый пароль после reset -> 401" 401 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
R=$(req POST /api/auth/login "{\"email\":\"member$TS@law.local\",\"password\":\"NewPass456\"}")
check "login: промежуточный пароль после 2-го reset -> 401" 401 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
R=$(req POST /api/auth/login "{\"email\":\"member$TS@law.local\",\"password\":\"Final789\"}")
check "login: новый пароль -> 200" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
MEMBER_TOKEN=$(echo "$R" | head -1 | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).accessToken)}catch{console.log('')}})")

# 27. Несуществующий/битый токен -> 400
R=$(req POST /api/auth/reset-password "{\"token\":\"deadbeefdeadbeef\",\"newPassword\":\"Valid1234\"}")
check "reset-password: битый токен -> 400" 400 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

echo "=========================================="
echo "E2E: ORG — выход из организации"
echo "=========================================="

# 28. leave
R=$(req POST /api/org/organizations/leave "{}" "$MEMBER_TOKEN")
check "org leave: успех" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 29. Повторный leave -> 400 "Вы не состоите в организации"
R=$(req POST /api/org/organizations/leave "{}" "$MEMBER_TOKEN")
check "org leave: повторно -> 400" 400 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"
echo "$R" | head -1 | grep -q "не состоите в организации" && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("org leave dup: текст не совпал"); }

echo "=========================================="
echo "E2E: IDENTITY — logout и refresh"
echo "=========================================="

# 30. Логин владельца, refresh, logout
R=$(req POST /api/auth/login "{\"email\":\"owner$TS@law.local\",\"password\":\"Passw0rd123\"}")
OWNER_TOKEN=$(echo "$R" | head -1 | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).accessToken)}catch{console.log('')}})")
OWNER_REFRESH=$(echo "$R" | head -1 | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).refreshToken)}catch{console.log('')}})")

# 31. /users/me с токеном
R=$(req GET /api/users/me "" "$OWNER_TOKEN")
check "users/me: успех" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 32. /users/me без токена -> 401
R=$(req GET /api/users/me)
check "users/me: без токена -> 401" 401 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 33. refresh -> новая пара токенов
R=$(req POST /api/auth/refresh "{\"refreshToken\":\"$OWNER_REFRESH\"}")
check "refresh: успех" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 34. logout с refresh-токеном
R=$(req POST /api/auth/logout "{\"refreshToken\":\"$OWNER_REFRESH\"}" "$OWNER_TOKEN")
check "logout: успех" 200 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 35. Повторный refresh с инвалидированным токеном -> 401
R=$(req POST /api/auth/refresh "{\"refreshToken\":\"$OWNER_REFRESH\"}")
check "refresh: после logout -> 401" 401 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

# 36. users/me по протухшему/мусорному токену
R=$(req GET /api/users/me "" "garbage.token.here")
check "users/me: мусорный токен -> 401" 401 "$(echo "$R" | tail -1)" "$(echo "$R" | head -1)"

echo "=========================================="
echo "E2E: LoginLog (логирование входов)"
echo "=========================================="

# 37. Проверяем записи в LoginLog через БД
LOGS=$(node -e "
const {Client} = require('/tmp/node_modules/pg');
(async () => {
  const c = new Client({host:'/tmp/pgdata', port:55432, user:'postgres', database:'legaltech'});
  await c.connect();
  const r = await c.query(\"SELECT success, COUNT(*)::int AS n FROM \\\"LoginLog\\\" GROUP BY success\");
  console.log(JSON.stringify(r.rows));
  await c.end();
})();
")
echo "  LoginLog: $LOGS"
echo "$LOGS" | grep -q '"success":true' && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("LoginLog: нет успешных входов"); }
echo "$LOGS" | grep -q '"success":false' && PASS=$((PASS+1)) || { FAIL=$((FAIL+1)); FAILURES+=("LoginLog: нет неудачных входов"); }

echo "=========================================="
echo "ИТОГО: PASS=$PASS FAIL=$FAIL"
echo "=========================================="
if [ "$FAIL" -gt 0 ]; then
  printf 'ПРОВАЛЫ:\n'
  for f in "${FAILURES[@]}"; do printf '  - %s\n' "$f"; done
  exit 1
fi
echo "ВСЕ ТЕСТЫ ПРОЙДЕНЫ"
