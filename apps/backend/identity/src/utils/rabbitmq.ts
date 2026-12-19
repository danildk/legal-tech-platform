// RabbitMQ publisher: события аутентификации в exchange 'auth_events'.
// Отказ RabbitMQ не должен ронять бизнес-логику: публикация ретраится
// в фоне, при недоступности брокера сервис продолжает работать.

import amqp, { type ChannelModel, type Channel } from 'amqplib';
import { env } from '../config/env';
import { logger } from './logger';

export const AUTH_EXCHANGE = 'auth_events';

export type AuthRoutingKey =
  | 'password_reset_requested'
  | 'password_changed'
  | 'user_registered'
  | 'user_login';

export interface AuthEventPayload {
  password_reset_requested: {
    userId: string;
    email: string;
    resetToken: string;
    resetLink: string;
  };
  password_changed: { userId: string; email: string; timestamp: string };
  user_registered: { userId: string; email: string };
  user_login: {
    userId: string;
    ipAddress: string | null;
    timestamp: string;
    success: boolean;
  };
}

let connection: ChannelModel | null = null;
let channel: Channel | null = null;
let connecting: Promise<void> | null = null;

async function ensureConnection(): Promise<void> {
  if (channel !== null) return;

  connecting =
    connecting ??
    (async () => {
      const conn = await amqp.connect(env.RABBITMQ_URL);
      conn.on('error', (err: Error) => {
        logger.error('RabbitMQ connection error', { error: err.message });
        channel = null;
        connection = null;
        connecting = null;
      });
      conn.on('close', () => {
        logger.warn('RabbitMQ connection closed');
        channel = null;
        connection = null;
        connecting = null;
      });
      const ch = await conn.createChannel();
      await ch.assertExchange(AUTH_EXCHANGE, 'direct', { durable: true });
      connection = conn;
      channel = ch;
      logger.info('RabbitMQ publisher connected', { exchange: AUTH_EXCHANGE });
    })();

  try {
    await connecting;
  } catch (err) {
    connecting = null;
    throw err;
  }
}

export async function publishAuthEvent<K extends AuthRoutingKey>(
  routingKey: K,
  payload: AuthEventPayload[K],
): Promise<void> {
  const publish = async (): Promise<void> => {
    await ensureConnection();
    if (channel === null) throw new Error('RabbitMQ channel is not open');
    const published = channel.publish(
      AUTH_EXCHANGE,
      routingKey,
      Buffer.from(JSON.stringify(payload)),
      { persistent: true, contentType: 'application/json' },
    );
    if (!published) {
      // Буфер переполнения: даём дрейну шанс и повторяем один раз
      await new Promise((resolve) => setTimeout(resolve, 50));
      channel.publish(
        AUTH_EXCHANGE,
        routingKey,
        Buffer.from(JSON.stringify(payload)),
        { persistent: true, contentType: 'application/json' },
      );
    }
    logger.info('Event published', { routingKey });
  };

  try {
    await publish();
  } catch (err) {
    // Не роняем бизнес-логику: логируем и ретраим один раз в фоне
    logger.error('Failed to publish event (will retry once)', {
      routingKey,
      error: err instanceof Error ? err.message : String(err),
    });
    setTimeout(() => {
      publish().catch((retryErr: unknown) => {
        logger.error('Event publish retry failed', {
          routingKey,
          error:
            retryErr instanceof Error ? retryErr.message : String(retryErr),
        });
      });
    }, 2000);
  }
}

export async function closeRabbitMQ(): Promise<void> {
  try {
    await channel?.close();
  } catch {
    // игнорируем — соединение могло уже закрыться
  }
  try {
    await connection?.close();
  } catch {
    // игнорируем
  }
  channel = null;
  connection = null;
}
