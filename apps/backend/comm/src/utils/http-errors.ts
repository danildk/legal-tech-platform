// HTTP-ошибки comm-сервиса (сообщения строго по API-контрактам, на русском).

export class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

/** 400 — нарушение бизнес-правил. */
export function badRequest(message: string): HttpError {
  return new HttpError(400, message);
}

/** 401 — токен отсутствует/недействителен. */
export function unauthorized(): HttpError {
  return new HttpError(401, 'Не авторизован');
}

/** 403 — нет прав на действие. */
export function forbidden(message: string): HttpError {
  return new HttpError(403, message);
}

/** 404 — сообщение не найдено или недоступно пользователю. */
export function messageNotFound(): HttpError {
  return new HttpError(404, 'Сообщение не найдено');
}

/** 404 — уведомление не найдено или принадлежит другому пользователю. */
export function notificationNotFound(): HttpError {
  return new HttpError(404, 'Уведомление не найдено');
}
