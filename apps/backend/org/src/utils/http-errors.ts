// HTTP-ошибки org-сервиса (сообщения строго по API-контрактам).

export class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

/** 404 — организация по ключу не найдена (POST /organizations/join). */
export function organizationNotFound(): HttpError {
  return new HttpError(404, 'Организация не найдена');
}

/** 400 — пользователь уже состоит в организации. */
export function alreadyMember(): HttpError {
  return new HttpError(400, 'Вы уже являетесь участником этой организации');
}

/** 400 — пользователь не состоит в организации (POST /organizations/leave). */
export function notAMember(): HttpError {
  return new HttpError(400, 'Вы не состоите в организации');
}

/** 403 — просмотр участников доступен только администратору. */
export function adminOnly(): HttpError {
  return new HttpError(403, 'Только администратор может просматривать участников');
}

/** 404 — организация по id не найдена (GET /organizations/:id/members). */
export function organizationByIdNotFound(): HttpError {
  return new HttpError(404, 'Организация не найдена');
}

/** 401 — токен отсутствует/недействителен. */
export function unauthorized(): HttpError {
  return new HttpError(401, 'Не авторизован');
}
