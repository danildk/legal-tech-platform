// Mock-API для локальной E2E-проверки веб-приложения БЕЗ Docker:
// воспроизводит контракты gateway + identity + org + case + agreement +
// scheduler + comm (форматы ответов, httpOnly cookie refreshToken с
// path=/api/auth, ошибки { error }).
//
// Запуск: node scripts/mock-api.mjs  (порт 4000)
//
// Это ВРЕМЕННЫЙ инструмент тестирования, не часть продукта.

import http from 'node:http';
import crypto from 'node:crypto';

const PORT = 4000;
const REFRESH_COOKIE_PATH = '/api/auth';

// --- In-memory state -----------------------------------------------------------

const users = new Map(); // id -> { id, email, passwordHash, fullName, orgId, tokenVersion }
const byEmail = new Map();
const memberships = new Map(); // `${userId}:${orgId}` -> { role }
const orgs = new Map(); // id -> { id, name, apiKey }
const orgByApiKey = new Map();
const cases = new Map();
const agreements = new Map();
const auditsByAgreement = new Map(); // agreementId -> []
const tasks = new Map();
const messages = new Map();
const notifications = new Map(); // userId -> []
const resetTokens = new Map(); // token -> { userId, expiresAt, used }
const refreshTokens = new Set();
const logins = new Map(); // userId -> [{ createdAt, success }]

function uid() {
  return crypto.randomUUID();
}
function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}
function signFakeJwt(user, orgId, role) {
  const payload = { sub: user.id, email: user.email, orgId, role, typ: 'access' };
  return `mock-access.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
}
function nowIso() {
  return new Date().toISOString();
}

// Seed: demo-пользователь + организация + данные
const adminId = uid();
const orgId = uid();
users.set(adminId, {
  id: adminId,
  email: 'demo@example.com',
  passwordHash: hashPassword('Demo2026'),
  fullName: 'Анна Волкова',
  orgId,
  tokenVersion: 0,
});
byEmail.set('demo@example.com', adminId);
orgs.set(orgId, { id: orgId, name: 'Юридическое бюро «Практика»', apiKey: 'DEMO24' });
orgByApiKey.set('DEMO24', orgId);
memberships.set(`${adminId}:${orgId}`, { role: 'ADMIN' });

// Второй участник организации — для проверки мессенджера (диалоги).
const colleagueId = uid();
users.set(colleagueId, {
  id: colleagueId,
  email: 'petr@example.com',
  passwordHash: hashPassword('Demo2026'),
  fullName: 'Пётр Смирнов',
  orgId,
  tokenVersion: 0,
});
byEmail.set('petr@example.com', colleagueId);
memberships.set(`${colleagueId}:${orgId}`, { role: 'MEMBER' });

// Входящее сообщение от коллеги — живой диалог в мессенджере сразу после входа.
// Ключ Map обязан совпадать с id внутри значения: клиент помечает прочитанным
// по id из GET /messages (PATCH /:id/read ищет по ключу).
{
  const seedId = uid();
  messages.set(seedId, {
    id: seedId,
    fromUserId: colleagueId,
    toUserId: adminId,
    subject: 'Согласование договора',
    body: 'Анна, добрый день! Посмотрите, пожалуйста, договор аренды до конца недели.',
    isRead: false,
    isDeletedBySender: false,
    isDeletedByReceiver: false,
    createdAt: nowIso(),
  });
}

const case1 = uid();
const case2 = uid();
const case3 = uid();
for (const [id, title, type, status] of [
  [case1, 'Взыскание задолженности', 'corporate', 'in_progress'],
  [case2, 'Спор по договору аренды', 'personal', 'new'],
  [case3, 'Сопровождение сделки', 'corporate', 'completed'],
]) {
  cases.set(id, {
    id,
    title,
    type,
    status,
    notes: 'Начальные заметки по делу',
    userId: adminId,
    orgId: type === 'corporate' ? orgId : null,
    folderId: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    _count: { documents: 0, agreements: 0, tasks: 0 },
  });
}
const agreement1 = uid();
agreements.set(agreement1, {
  id: agreement1,
  number: 'СГ-001',
  caseId: case1,
  case: { id: case1, title: 'Взыскание задолженности' },
  clientName: 'ООО «Север»',
  clientDetails: null,
  subject: 'Представительство в арбитражном суде',
  startDate: nowIso(),
  endDate: null,
  status: 'active',
  userId: adminId,
  orgId,
  createdAt: nowIso(),
  updatedAt: nowIso(),
});
auditsByAgreement.set(agreement1, []);
const task1 = uid();
tasks.set(task1, {
  id: task1,
  title: 'Подготовить отзыв на иск',
  description: null,
  dueDate: new Date(Date.now() + 86400000).toISOString(),
  caseId: case1,
  case: { id: case1, title: 'Взыскание задолженности' },
  userId: adminId,
  isCompleted: false,
  createdAt: nowIso(),
  updatedAt: nowIso(),
});

// --- Helpers ----------------------------------------------------------------------

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}
function error(res, status, message) {
  json(res, status, { error: message });
}
function cookies(req) {
  const raw = req.headers.cookie ?? '';
  const map = new Map();
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) map.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
  }
  return map;
}
function authUser(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer mock-access.')) return null;
  try {
    const payload = JSON.parse(Buffer.from(header.slice('Bearer mock-access.'.length), 'base64url').toString());
    const user = users.get(payload.sub);
    if (user === undefined) return null;
    let role = null;
    if (user.orgId !== null) {
      const m = memberships.get(`${user.id}:${user.orgId}`);
      role = m?.role ?? null;
    }
    return { user, orgId: payload.orgId ?? user.orgId, role };
  } catch {
    return null;
  }
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      if (data === '') return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        resolve({});
      }
    });
  });
}
function recomputeCounts(caseItem) {
  const docs = [...cases.get(caseItem.id) === undefined ? [] : documentsOf(caseItem.id)].length;
  caseItem._count = {
    documents: docs,
    agreements: [...agreements.values()].filter((a) => a.caseId === caseItem.id).length,
    tasks: [...tasks.values()].filter((t) => t.caseId === caseItem.id).length,
  };
}
const documentsByCase = new Map();
function documentsOf(caseId) {
  return documentsByCase.get(caseId) ?? [];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// --- Server ------------------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  // CORS как в реальном gateway: cors({ origin: true, credentials: true })
  const origin = req.headers.origin;
  if (origin !== undefined) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const path = url.pathname;
  const method = req.method ?? 'GET';
  const body = method === 'POST' || method === 'PATCH' || method === 'PUT' ? await readBody(req) : {};

  // Health
  if (path === '/health') {
    return json(res, 200, { status: 'ok', service: 'gateway' });
  }

  if (!path.startsWith('/api/')) {
    return error(res, 404, 'Маршрут не найден');
  }

  // --- Auth (public) -------------------------------------------------------------
  if (path === '/api/auth/register' && method === 'POST') {
    if (typeof body.email !== 'string' || !EMAIL_RE.test(body.email)) {
      return error(res, 400, 'Некорректный формат Email');
    }
    if (typeof body.password !== 'string' || body.password.length < 8 || !/[a-zA-Zа-яА-ЯёЁ]/.test(body.password) || !/\d/.test(body.password)) {
      return error(res, 400, 'Пароль должен содержать минимум 8 символов, буквы и цифры');
    }
    if (byEmail.has(body.email.toLowerCase())) {
      return error(res, 400, 'Email уже зарегистрирован');
    }
    const id = uid();
    users.set(id, {
      id,
      email: body.email.toLowerCase(),
      passwordHash: hashPassword(body.password),
      fullName: typeof body.fullName === 'string' ? body.fullName : null,
      orgId: null,
      tokenVersion: 0,
    });
    byEmail.set(body.email.toLowerCase(), id);
    return json(res, 201, { userId: id, email: body.email.toLowerCase() });
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const userId = byEmail.get((body.email ?? '').toLowerCase());
    const user = userId !== undefined ? users.get(userId) : undefined;
    if (user === undefined || user.passwordHash !== hashPassword(body.password ?? '')) {
      return error(res, 401, 'Неверный Email или пароль');
    }
    let orgId = user.orgId;
    let role = null;
    if (typeof body.orgKey === 'string' && body.orgKey !== '') {
      const target = orgByApiKey.get(body.orgKey.trim());
      const membership = target !== undefined ? memberships.get(`${user.id}:${target}`) : undefined;
      if (target === undefined || membership === undefined) {
        return error(res, 403, 'Недействительный ключ организации или у вас нет прав доступа к этой компании');
      }
      orgId = target;
      role = membership.role;
    } else if (user.orgId !== null) {
      role = memberships.get(`${user.id}:${user.orgId}`)?.role ?? null;
    }
    const accessToken = signFakeJwt(user, orgId, role);
    // Формат: mock-refresh-<random>--<userId> (refresh-хендлер парсит userId).
    const refreshToken = `mock-refresh-${crypto.randomBytes(4).toString('hex')}--${user.id}`;
    refreshTokens.add(refreshToken);
    const log = logins.get(user.id) ?? [];
    log.unshift({ createdAt: nowIso(), success: true });
    logins.set(user.id, log);
    res.setHeader(
      'Set-Cookie',
      `refreshToken=${refreshToken}; Path=${REFRESH_COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}`,
    );
    return json(res, 200, {
      accessToken,
      refreshToken,
      user: { id: user.id, email: user.email, orgId, role },
    });
  }

  if (path === '/api/auth/refresh' && method === 'POST') {
    const cookieToken = cookies(req).get('refreshToken') ?? body.refreshToken;
    if (cookieToken === undefined || !refreshTokens.has(cookieToken)) {
      return error(res, 401, 'Не авторизован');
    }
    // Достаём пользователя из cookie-токена (упрощение: храним uid в значении).
    const userId = cookieToken.split('--')[1];
    const user = userId !== undefined ? users.get(userId) : undefined;
    if (user === undefined) return error(res, 401, 'Не авторизован');
    let role = null;
    if (user.orgId !== null) role = memberships.get(`${user.id}:${user.orgId}`)?.role ?? null;
    refreshTokens.delete(cookieToken);
    const refreshToken = `mock-refresh-${crypto.randomBytes(4).toString('hex')}--${user.id}`;
    refreshTokens.add(refreshToken);
    res.setHeader(
      'Set-Cookie',
      `refreshToken=${refreshToken}; Path=${REFRESH_COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}`,
    );
    return json(res, 200, {
      accessToken: signFakeJwt(user, user.orgId, role),
      refreshToken,
      user: { id: user.id, email: user.email, orgId: user.orgId, role },
    });
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    const cookieToken = cookies(req).get('refreshToken') ?? body.refreshToken;
    if (cookieToken !== undefined) refreshTokens.delete(cookieToken);
    res.setHeader('Set-Cookie', `refreshToken=; Path=${REFRESH_COOKIE_PATH}; HttpOnly; Max-Age=0`);
    return json(res, 200, { success: true });
  }

  if (path === '/api/auth/forgot-password' && method === 'POST') {
    return json(res, 200, { success: true });
  }

  if (path === '/api/auth/reset-password' && method === 'POST') {
    const entry = resetTokens.get(body.token);
    if (entry === undefined || entry.used || entry.expiresAt < Date.now()) {
      return error(res, 400, 'Ссылка недействительна или устарела');
    }
    const user = users.get(entry.userId);
    if (user !== undefined && user.passwordHash === hashPassword(body.newPassword)) {
      return error(res, 400, 'Новый пароль не должен совпадать с текущим');
    }
    if (user !== undefined) {
      user.passwordHash = hashPassword(body.newPassword);
      user.tokenVersion += 1;
    }
    entry.used = true;
    return json(res, 200, { success: true });
  }

  if (path === '/api/auth/verify' && method === 'GET') {
    // Прокси-токен для теста сброса пароля: mock принимает любой непустой токен.
    const token = url.searchParams.get('token');
    if (token === null || token === '') return error(res, 401, 'Не авторизован');
    return json(res, 200, { valid: true, userId: adminId });
  }

  // --- Защищённая зона ------------------------------------------------------------
  const ctx = authUser(req);
  if (ctx === null) return error(res, 401, 'Не авторизован');
  const { user, orgId, role } = ctx;
  const actor = { userId: user.id, orgId, role };

  function canManageCase(item) {
    if (item.userId === user.id) return true;
    return item.type === 'corporate' && item.orgId === orgId && role === 'ADMIN';
  }

  // --- Users -----------------------------------------------------------------
  if (path === '/api/users/me' && method === 'GET') {
    return json(res, 200, {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        orgId: user.orgId,
        role,
        createdAt: nowIso(),
      },
    });
  }

  // --- Org -----------------------------------------------------------------------
  if (path === '/api/org/organizations' && method === 'POST') {
    if (typeof body.name !== 'string' || body.name.trim().length < 2) {
      return error(res, 400, 'Название организации должно содержать минимум 2 символа');
    }
    if (user.orgId !== null) return error(res, 400, 'Вы уже состоите в организации');
    const id = uid();
    const apiKey = crypto.randomBytes(3).toString('hex').toUpperCase();
    orgs.set(id, { id, name: body.name.trim(), apiKey });
    orgByApiKey.set(apiKey, id);
    memberships.set(`${user.id}:${id}`, { role: 'ADMIN' });
    user.orgId = id;
    return json(res, 201, { id, name: body.name.trim(), apiKey });
  }

  if (path === '/api/org/organizations/join' && method === 'POST') {
    const target = orgByApiKey.get((body.apiKey ?? '').trim());
    if (target === undefined) return error(res, 404, 'Организация не найдена');
    if (memberships.has(`${user.id}:${target}`)) {
      return error(res, 400, 'Вы уже являетесь участником этой организации');
    }
    memberships.set(`${user.id}:${target}`, { role: 'MEMBER' });
    user.orgId = target;
    return json(res, 200, { orgId: target, role: 'MEMBER' });
  }

  if (path === '/api/org/organizations/leave' && method === 'POST') {
    if (user.orgId === null) return error(res, 400, 'Вы не состоите в организации');
    memberships.delete(`${user.id}:${user.orgId}`);
    user.orgId = null;
    return json(res, 200, { success: true });
  }

  if (path === '/api/org/organizations/me' && method === 'GET') {
    if (user.orgId === null) return json(res, 200, { organization: null });
    const org = orgs.get(user.orgId);
    if (org === undefined) return json(res, 200, { organization: null });
    const meRole = memberships.get(`${user.id}:${user.orgId}`)?.role ?? 'MEMBER';
    return json(res, 200, {
      organization: {
        id: org.id,
        name: org.name,
        apiKey: meRole === 'ADMIN' ? org.apiKey : undefined,
        role: meRole,
      },
    });
  }

  {
    const match = path.match(/^\/api\/org\/organizations\/([^/]+)\/members$/);
    if (match !== null && method === 'GET') {
      if (role !== 'ADMIN') return error(res, 403, 'Только администратор может просматривать участников');
      const members = [...memberships.entries()]
        .filter(([key]) => key.endsWith(`:${match[1]}`))
        .map(([key, value]) => {
          const uid2 = key.split(':')[0];
          const u = users.get(uid2);
          return {
            userId: uid2,
            email: u?.email ?? '',
            fullName: u?.fullName ?? null,
            role: value.role,
          };
        });
      return json(res, 200, { members });
    }
  }

  // --- Cases -----------------------------------------------------------------------
  if (path === '/api/cases' && method === 'POST') {
    if (typeof body.title !== 'string' || body.title.trim().length < 2) {
      return error(res, 400, 'Название дела должно содержать минимум 2 символа');
    }
    if (body.type === 'corporate' && orgId === null) {
      return error(res, 400, 'Корпоративное дело можно завести только в контексте организации');
    }
    const id = uid();
    const item = {
      id,
      title: body.title.trim(),
      type: body.type,
      status: 'new',
      notes: null,
      userId: user.id,
      orgId: body.type === 'corporate' ? orgId : null,
      folderId: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
      _count: { documents: 0, agreements: 0, tasks: 0 },
    };
    cases.set(id, item);
    return json(res, 201, { case: item });
  }

  if (path === '/api/cases' && method === 'GET') {
    let list = [...cases.values()];
    const type = url.searchParams.get('type');
    const status = url.searchParams.get('status');
    const q = url.searchParams.get('q');
    if (type !== null) list = list.filter((c) => c.type === type);
    if (status !== null) list = list.filter((c) => c.status === status);
    if (q !== null && q !== '') {
      list = list.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()));
    }
    // RBAC: personal — только свои
    list = list.filter((c) => c.type === 'corporate' || c.userId === user.id);
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return json(res, 200, { cases: list, total: list.length });
  }

  if (path === '/api/cases/folders' && method === 'GET') {
    return json(res, 200, { folders: [] });
  }

  {
    const match = path.match(/^\/api\/cases\/([^/]+)$/);
    if (match !== null) {
      const item = cases.get(match[1]);
      if (item === undefined) return error(res, 404, 'Дело не найдено');
      if (item.type === 'personal' && item.userId !== user.id) {
        return error(res, 404, 'Дело не найдено');
      }
      if (method === 'GET') return json(res, 200, { case: item });
      if (method === 'PATCH') {
        if (!canManageCase(item)) {
          return error(res, 403, 'Изменять дело может только владелец или администратор организации');
        }
        if (body.title !== undefined) item.title = body.title;
        if (body.status !== undefined && body.status !== item.status) {
          item.status = body.status;
          // Смена статуса через общий PATCH тоже создаёт уведомление —
          // как и специализированный /status ниже (единый источник для колокольчика).
          const bucket = notifications.get(item.userId) ?? [];
          bucket.unshift({
            id: uid(),
            userId: item.userId,
            type: 'case_status_changed',
            title: 'Статус дела изменён',
            message: `Дело «${item.title}» — новый статус`,
            isRead: false,
            metadata: { caseId: item.id },
            createdAt: nowIso(),
          });
          notifications.set(item.userId, bucket);
        }
        item.updatedAt = nowIso();
        return json(res, 200, { case: item });
      }
      if (method === 'DELETE') {
        if (!canManageCase(item)) {
          return error(res, 403, 'Изменять дело может только владелец или администратор организации');
        }
        if ([...agreements.values()].some((a) => a.caseId === item.id)) {
          return error(res, 400, 'Нельзя удалить дело: к нему привязаны соглашения');
        }
        cases.delete(item.id);
        return json(res, 200, { success: true });
      }
    }
  }

  {
    const match = path.match(/^\/api\/cases\/([^/]+)\/notes$/);
    if (match !== null && method === 'PATCH') {
      const item = cases.get(match[1]);
      if (item === undefined) return error(res, 404, 'Дело не найдено');
      if (!canManageCase(item)) return error(res, 403, 'Недостаточно прав');
      item.notes = body.notes ?? '';
      item.updatedAt = nowIso();
      return json(res, 200, { case: item });
    }
  }

  {
    const match = path.match(/^\/api\/cases\/([^/]+)\/status$/);
    if (match !== null && method === 'PATCH') {
      const item = cases.get(match[1]);
      if (item === undefined) return error(res, 404, 'Дело не найдено');
      if (!canManageCase(item)) return error(res, 403, 'Недостаточно прав');
      item.status = body.status;
      item.updatedAt = nowIso();
      const bucket = notifications.get(item.userId) ?? [];
      bucket.unshift({
        id: uid(),
        userId: item.userId,
        type: 'case_status_changed',
        title: 'Статус дела изменён',
        message: `Дело «${item.title}» — новый статус`,
        isRead: false,
        metadata: { caseId: item.id },
        createdAt: nowIso(),
      });
      notifications.set(item.userId, bucket);
      return json(res, 200, { case: item });
    }
  }

  {
    const match = path.match(/^\/api\/cases\/([^/]+)\/documents$/);
    if (match !== null) {
      const item = cases.get(match[1]);
      if (item === undefined) return error(res, 404, 'Дело не найдено');
      if (method === 'GET') {
        return json(res, 200, { documents: documentsOf(item.id) });
      }
      if (method === 'POST') {
        // multipart не парсим полностью: считываем данные и создаём записи
        // по заголовкам filename из boundary-частей.
        let raw = '';
        await new Promise((resolve) => {
          req.on('data', (chunk) => {
            raw += chunk.toString('latin1');
          });
          req.on('end', resolve);
        });
        const names = [...raw.matchAll(/filename="([^"]+)"/g)].map((m) => m[1]);
        if (names.length === 0) return error(res, 400, 'Не передано ни одного файла (поле формы «file»)');
        const created = names.map((name) => ({
          id: uid(),
          caseId: item.id,
          fileName: Buffer.from(name, 'latin1').toString('utf8'),
          fileUrl: `/api/cases/${item.id}/documents/${uid()}`,
          fileSize: 1024,
          mimeType: 'application/octet-stream',
          createdAt: nowIso(),
        }));
        const bucket = documentsByCase.get(item.id) ?? [];
        bucket.push(...created);
        documentsByCase.set(item.id, bucket);
        recomputeCounts(item);
        return json(res, 201, { documents: created });
      }
    }
  }

  {
    const match = path.match(/^\/api\/cases\/([^/]+)\/documents\/([^/]+)$/);
    if (match !== null && method === 'DELETE') {
      const bucket = documentsByCase.get(match[1]) ?? [];
      const idx = bucket.findIndex((d) => d.id === match[2]);
      if (idx > -1) bucket.splice(idx, 1);
      return json(res, 200, { success: true });
    }
  }

  // --- Agreements -----------------------------------------------------------------
  if (path === '/api/agreements' && method === 'GET') {
    let list = [...agreements.values()];
    const status = url.searchParams.get('status');
    const caseId = url.searchParams.get('caseId');
    const q = url.searchParams.get('q');
    if (status !== null) list = list.filter((a) => a.status === status);
    if (caseId !== null) list = list.filter((a) => a.caseId === caseId);
    if (q !== null && q !== '') {
      list = list.filter(
        (a) =>
          a.number.toLowerCase().includes(q.toLowerCase()) ||
          a.clientName.toLowerCase().includes(q.toLowerCase()) ||
          a.subject.toLowerCase().includes(q.toLowerCase()),
      );
    }
    list = list.filter((a) => a.userId === user.id || (role === 'ADMIN' && a.orgId === orgId));
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return json(res, 200, { agreements: list, total: list.length });
  }

  if (path === '/api/agreements' && method === 'POST') {
    const target = cases.get(body.caseId);
    if (target === undefined) return error(res, 404, 'Дело не найдено');
    const id = uid();
    const item = {
      id,
      number: body.number,
      caseId: body.caseId,
      case: { id: target.id, title: target.title },
      clientName: body.clientName,
      clientDetails: body.clientDetails ?? null,
      subject: body.subject,
      startDate: body.startDate ?? nowIso(),
      endDate: body.endDate ?? null,
      status: 'active',
      userId: user.id,
      orgId,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    agreements.set(id, item);
    auditsByAgreement.set(id, []);
    recomputeCounts(target);
    return json(res, 201, { agreement: item });
  }

  {
    const match = path.match(/^\/api\/agreements\/([^/]+)$/);
    if (match !== null) {
      const item = agreements.get(match[1]);
      if (item === undefined) return error(res, 404, 'Соглашение не найдено');
      const canEdit = item.userId === user.id || (role === 'ADMIN' && item.orgId === orgId);
      if (method === 'PATCH') {
        if (!canEdit) return error(res, 403, 'Недостаточно прав');
        const audit = auditsByAgreement.get(item.id) ?? [];
        for (const key of ['number', 'clientName', 'subject', 'startDate', 'endDate', 'status', 'clientDetails']) {
          if (body[key] !== undefined && body[key] !== item[key]) {
            audit.unshift({
              id: uid(),
              field: key,
              oldValue: item[key] === null ? null : String(item[key]),
              newValue: body[key] === null ? null : String(body[key]),
              userId: user.id,
              timestamp: nowIso(),
            });
          }
        }
        Object.assign(item, body, { updatedAt: nowIso() });
        auditsByAgreement.set(item.id, audit);
        return json(res, 200, { agreement: item });
      }
      if (method === 'DELETE') {
        if (!canEdit) return error(res, 403, 'Недостаточно прав');
        agreements.delete(item.id);
        const target = cases.get(item.caseId);
        if (target !== undefined) recomputeCounts(target);
        return json(res, 200, { success: true });
      }
    }
  }

  {
    const match = path.match(/^\/api\/agreements\/([^/]+)\/audit$/);
    if (match !== null && method === 'GET') {
      return json(res, 200, { audits: auditsByAgreement.get(match[1]) ?? [] });
    }
  }

  // --- Tasks -----------------------------------------------------------------------
  if (path === '/api/tasks' && method === 'GET') {
    let list = [...tasks.values()].filter((t) => t.userId === user.id);
    const status = url.searchParams.get('status');
    const caseId = url.searchParams.get('caseId');
    if (status !== null) list = list.filter((t) => (status === 'completed' ? t.isCompleted : !t.isCompleted));
    if (caseId !== null) list = list.filter((t) => t.caseId === caseId);
    return json(res, 200, { tasks: list, total: list.length });
  }

  if (path === '/api/tasks' && method === 'POST') {
    const target = body.caseId !== undefined && body.caseId !== null ? cases.get(body.caseId) : undefined;
    const id = uid();
    const item = {
      id,
      title: body.title,
      description: body.description ?? null,
      dueDate: body.dueDate ?? null,
      caseId: target !== undefined ? target.id : null,
      case: target !== undefined ? { id: target.id, title: target.title } : null,
      userId: user.id,
      isCompleted: false,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    tasks.set(id, item);
    if (target !== undefined) recomputeCounts(target);
    return json(res, 201, { task: item });
  }

  {
    const match = path.match(/^\/api\/tasks\/([^/]+)$/);
    if (match !== null) {
      const item = tasks.get(match[1]);
      if (item === undefined) return error(res, 404, 'Задача не найдена');
      if (method === 'PATCH') {
        const prevCaseId = item.caseId;
        Object.assign(item, body, { updatedAt: nowIso() });
        // Привязка к делу необязательна: caseId:null отвязывает задачу,
        // а вложенный case всегда синхронен с caseId.
        const target = item.caseId !== null ? cases.get(item.caseId) : undefined;
        item.case = target !== undefined ? { id: target.id, title: target.title } : null;
        if (prevCaseId !== null && prevCaseId !== item.caseId) {
          const prev = cases.get(prevCaseId);
          if (prev !== undefined) recomputeCounts(prev);
        }
        if (target !== undefined && prevCaseId !== item.caseId) recomputeCounts(target);
        return json(res, 200, { task: item });
      }
      if (method === 'DELETE') {
        tasks.delete(item.id);
        const target = item.caseId !== null ? cases.get(item.caseId) : undefined;
        if (target !== undefined) recomputeCounts(target);
        return json(res, 200, { success: true });
      }
    }
  }

  // --- Messages / Notifications ----------------------------------------------------
  if (path === '/api/messages/unread-count' && method === 'GET') {
    const count = [...messages.values()].filter((m) => m.toUserId === user.id && !m.isRead).length;
    return json(res, 200, { unreadCount: count });
  }

  if (path === '/api/messages' && method === 'GET') {
    const folder = url.searchParams.get('folder') ?? 'inbox';
    const list = [...messages.values()].filter((m) =>
      folder === 'inbox' ? m.toUserId === user.id : m.fromUserId === user.id,
    );
    const profile = (id) => {
      const u = users.get(id);
      return u === undefined ? null : { id: u.id, email: u.email, fullName: u.fullName };
    };
    const view = list
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((m) => ({ ...m, fromUser: profile(m.fromUserId), toUser: profile(m.toUserId) }));
    return json(res, 200, { messages: view, total: view.length });
  }

  if (path === '/api/messages' && method === 'POST') {
    // Сообщения самому себе разрешены (заметки/черновики) — получатель
    // обязан существовать, отдельного ограничения на self нет.
    const recipient = users.get(body.toUserId);
    if (recipient === undefined) return error(res, 400, 'Получатель не найден');
    if (orgId === null) return error(res, 400, 'Внутренние сообщения доступны только в контексте организации');
    const id = uid();
    messages.set(id, {
      id,
      fromUserId: user.id,
      toUserId: body.toUserId,
      subject: body.subject,
      body: body.body,
      isRead: false,
      isDeletedBySender: false,
      isDeletedByReceiver: false,
      createdAt: nowIso(),
    });
    // Уведомление о новом сообщении адресату; себе — не создаём.
    if (body.toUserId !== user.id) {
      const bucket = notifications.get(body.toUserId) ?? [];
      bucket.unshift({
        id: uid(),
        userId: body.toUserId,
        type: 'message_received',
        title: 'Новое сообщение',
        message: `От вас ожидают ответа: «${body.subject}»`,
        isRead: false,
        metadata: { messageId: id },
        createdAt: nowIso(),
      });
      notifications.set(body.toUserId, bucket);
    }
    return json(res, 201, { message: messages.get(id) });
  }

  // Фиксированные сегменты — строго до параметрического /:id ниже,
  // иначе «notifications» парсится как id сообщения.
  if (path === '/api/messages/notifications' && method === 'GET') {
    const list = (notifications.get(user.id) ?? []).slice(0, 50);
    return json(res, 200, { notifications: list, total: list.length });
  }

  if (path === '/api/messages/notifications/read-all' && method === 'PATCH') {
    const list = notifications.get(user.id) ?? [];
    let count = 0;
    for (const n of list) {
      if (!n.isRead) {
        n.isRead = true;
        count += 1;
      }
    }
    return json(res, 200, { success: true, updated: count });
  }

  {
    // PATCH /api/messages/:id/read — пометка прочитанным (клиент шлёт
    // именно сюда, а не голый PATCH /:id).
    const readMatch = path.match(/^\/api\/messages\/([^/]+)\/read$/);
    if (readMatch !== null) {
      const item = messages.get(readMatch[1]);
      if (item === undefined) return error(res, 404, 'Сообщение не найдено');
      if (method === 'PATCH') {
        item.isRead = true;
        return json(res, 200, { message: item });
      }
      return error(res, 405, 'Метод не поддерживается');
    }
    const match = path.match(/^\/api\/messages\/([^/]+)$/);
    if (match !== null) {
      const item = messages.get(match[1]);
      if (item === undefined) return error(res, 404, 'Сообщение не найдено');
      if (method === 'GET') {
        const profile = (id) => {
          const u = users.get(id);
          return u === undefined ? null : { id: u.id, email: u.email, fullName: u.fullName };
        };
        return json(res, 200, { message: { ...item, fromUser: profile(item.fromUserId), toUser: profile(item.toUserId) } });
      }
      if (method === 'PATCH') {
        item.isRead = body.isRead ?? true;
        return json(res, 200, { message: item });
      }
      if (method === 'DELETE') {
        messages.delete(item.id);
        return json(res, 200, { success: true });
      }
    }
  }

  return error(res, 404, 'Маршрут не найден');
});

server.listen(PORT, () => {
  console.log(`Mock API listening on http://localhost:${PORT}/api (demo@example.com / Demo2026 / orgKey DEMO24)`);
});
