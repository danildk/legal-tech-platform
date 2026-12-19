// Winston-логгер. JSON в production, человекочитаемый формат в development.

import winston from 'winston';

const isProduction = process.env.NODE_ENV === 'production';

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL ?? 'info',
  defaultMeta: { service: 'identity' },
  format: isProduction
    ? winston.format.json()
    : winston.format.combine(
        winston.format.colorize(),
        winston.format.timestamp({ format: 'HH:mm:ss' }),
        winston.format.printf(
          ({ timestamp, level, message, ...meta }) =>
            `${String(timestamp)} [identity] ${level}: ${String(message)}${
              Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : ''
            }`,
        ),
      ),
  transports: [new winston.transports.Console()],
});
