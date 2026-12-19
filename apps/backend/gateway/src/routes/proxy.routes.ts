// Прокси-роуты gateway: /api/<service>/* -> внутренний сервис.
//
// ВАЖНО: прокси монтируются в КОРНЕ приложения (router.use(proxy) без пути),
// а маршрутизация выполняется через pathFilter. При монтировании с путём
// (app.use('/api/auth', proxy)) Express передаёт в прокси req.url БЕЗ префикса
// монтирования, и pathRewrite '^/api/auth' перестаёт срабатывать.
//
// Маппинг путей (rewrite):
//   /api/auth/login        -> identity:4001 /auth/login
//   /api/users/me          -> identity:4001 /users/me
//   /api/org/organizations -> org:4002      /organizations
//   /api/cases/*           -> case:4003     без rewrite (как есть)
//   /api/agreements/*      -> agreement:4004 без rewrite
//   /api/tasks/*           -> scheduler:4005 без rewrite
//   /api/messages/*        -> comm:4006     без rewrite
//
// После JWT-проверки gateway прокидывает личность пользователя сервисам
// заголовками x-user-id / x-user-email / x-user-org-id / x-user-role
// (см. attachUserHeaders). Заголовки, присланные клиентом с этими именами,
// безусловно удаляются — подделать авторство через gateway нельзя.
//
// Сервисы case/agreement/scheduler/comm делает другая команда бэка;
// когда они поднимутся, gateway уже готов их проксировать.

import { Router } from 'express';
import type { Request, Response } from 'express';
import type { IncomingMessage, ClientRequest } from 'node:http';
import type { Socket } from 'node:net';
import {
  createProxyMiddleware,
  fixRequestBody,
} from 'http-proxy-middleware';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import type { AuthenticatedRequest } from '../middleware/auth.middleware';

/** Ответ прокси: обычный ServerResponse или Socket (при WS-upgrade). */
interface ProxyResponseLike {
  statusCode: number;
  headersSent: boolean;
  setHeader: (name: string, value: string) => void;
  end: (chunk?: string) => void;
}

/** Единый обработчик ошибок прокси: лог + 502 Bad Gateway. */
function onProxyError(
  serviceName: string,
): (err: Error, req: IncomingMessage, res: ProxyResponseLike | Socket) => void {
  return (err, req, res): void => {
    logger.error('Proxy target unavailable', {
      service: serviceName,
      error: err.message,
      method: req.method,
      url: req.url,
    });
    const r = res as Partial<ProxyResponseLike>;
    if (
      typeof r?.setHeader === 'function' &&
      typeof r?.end === 'function' &&
      r.headersSent !== true
    ) {
      r.statusCode = 502;
      r.setHeader('Content-Type', 'application/json; charset=utf-8');
      r.end(JSON.stringify({ error: 'Сервис временно недоступен' }));
      return;
    }
    if (typeof r?.end === 'function') {
      r.end();
    }
  };
}

/** pathFilter: точный префикс пути с границей сегмента. */
function pathPrefix(prefix: string): (pathname: string) => boolean {
  return (pathname: string): boolean =>
    pathname === prefix || pathname.startsWith(`${prefix}/`);
}

type ProxyOptions = Parameters<typeof createProxyMiddleware<Request, Response>>[0];
type ProxyMiddleware = ReturnType<typeof createProxyMiddleware<Request, Response>>;

/** Заголовки, которыми gateway передаёт личность пользователя сервисам. */
export const USER_HEADERS = ['x-user-id', 'x-user-email', 'x-user-org-id', 'x-user-role'] as const;

/**
 * Прокидывание личности после JWT-проверки: значения берутся из
 * req.gatewayUser (заполняется authMiddleware), а одноимённые заголовки
 * клиента затираются — сервисы доверяют только gateway.
 */
function attachUserHeaders(proxyReq: ClientRequest, req: IncomingMessage): void {
  const user = (req as AuthenticatedRequest).gatewayUser;
  if (user === undefined) return; // публичный эндпоинт (register/login/...)

  proxyReq.setHeader('x-user-id', user.userId);
  proxyReq.setHeader('x-user-email', user.email);
  if (user.orgId !== null) {
    proxyReq.setHeader('x-user-org-id', user.orgId);
  } else {
    proxyReq.removeHeader('x-user-org-id');
  }
  if (user.role !== null) {
    proxyReq.setHeader('x-user-role', user.role);
  } else {
    proxyReq.removeHeader('x-user-role');
  }
}

function makeProxy(
  serviceName: string,
  target: string,
  extra?: Partial<ProxyOptions>,
): ProxyMiddleware {
  return createProxyMiddleware<Request, Response>({
    target,
    changeOrigin: true,
    ...extra,
    on: {
      error: onProxyError(serviceName),
      // express.json() в gateway уже потребил тело запроса — переотправляем его
      proxyReq: (proxyReq, req, _res) => {
        // Затираем клиентские x-user-* до всего остального: доверие только gateway
        for (const header of USER_HEADERS) {
          proxyReq.removeHeader(header);
        }
        attachUserHeaders(proxyReq, req);
        fixRequestBody(proxyReq, req);
      },
    },
  });
}

// --- identity: /api/auth/* -> /auth/* ---------------------------------------
const authProxy = makeProxy('identity', env.IDENTITY_URL, {
  pathFilter: pathPrefix('/api/auth'),
  pathRewrite: { '^/api/auth': '/auth' },
});

// --- identity: /api/users/* -> /users/* -------------------------------------
const usersProxy = makeProxy('identity-users', env.IDENTITY_URL, {
  pathFilter: pathPrefix('/api/users'),
  pathRewrite: { '^/api/users': '/users' },
});

// --- org: /api/org/organizations -> /organizations ---------------------------
const orgProxy = makeProxy('org', env.ORG_URL, {
  pathFilter: pathPrefix('/api/org'),
  pathRewrite: { '^/api/org': '' },
});

// --- остальные сервисы (другая команда): путь передаётся как есть -------------
const casesProxy = makeProxy(
  'case',
  env.CASE_URL,
  { pathFilter: pathPrefix('/api/cases') },
);
const agreementsProxy = makeProxy(
  'agreement',
  env.AGREEMENT_URL,
  { pathFilter: pathPrefix('/api/agreements') },
);
const tasksProxy = makeProxy(
  'scheduler',
  env.SCHEDULER_URL,
  { pathFilter: pathPrefix('/api/tasks') },
);
const messagesProxy = makeProxy(
  'comm',
  env.COMM_URL,
  { pathFilter: pathPrefix('/api/messages') },
);

export function registerProxyRoutes(router: Router): void {
  // Монтирование в корень: pathFilter решает, какой прокси обработает запрос
  router.use(authProxy);
  router.use(usersProxy);
  router.use(orgProxy);
  router.use(casesProxy);
  router.use(agreementsProxy);
  router.use(tasksProxy);
  router.use(messagesProxy);
}
