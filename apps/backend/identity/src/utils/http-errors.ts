// HTTP-ошибки с кодами и сообщениями строго по API-контрактам.

export class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

/** 400 — email занят (POST /register). */
export function emailAlreadyRegistered(): HttpError {
  return new HttpError(400, 'Email уже зарегистрирован');
}

/** 401 — единая ошибка логина (FR-AUTH-04). */
export function invalidCredentials(): HttpError {
  return new HttpError(401, 'Неверный Email или пароль');
}

/** 403 — неверный orgKey или пользователь не состоит в организации. */
export function invalidOrgKey(): HttpError {
  return new HttpError(
    403,
    'Недействительный ключ организации или у вас нет прав доступа к этой компании',
  );
}

/** 400 — ссылка восстановления недействительна/устарела (FR-AUTH-06/09). */
export function invalidResetLink(): HttpError {
  return new HttpError(400, 'Ссылка недействительна или устарела');
}

/** 400 — новый пароль совпадает с текущим (FR-AUTH-10). */
export function passwordSameAsCurrent(): HttpError {
  return new HttpError(400, 'Новый пароль не должен совпадать с текущим');
}

/** 400 — слабый пароль (FR-AUTH-08). */
export function weakPassword(): HttpError {
  return new HttpError(
    400,
    'Пароль должен содержать минимум 8 символов, буквы и цифры',
  );
}

/** 400 — некорректный email (FR-AUTH-05). */
export function invalidEmailFormat(): HttpError {
  return new HttpError(400, 'Некорректный формат Email');
}

/** 401 — токен отсутствует/недействителен. */
export function unauthorized(): HttpError {
  return new HttpError(401, 'Не авторизован');
}
