// RabbitMQ publisher: события сообщений в exchange 'comm_events' (direct, durable).
// Отказ RabbitMQ не должен ронять бизнес-логику: публикация ретраится
// в фоне, при недоступности брокера сервис продолжает работать.
// Совместимо с мок-брокером песочницы (publish-сценарий).

import amqp, { type ChannelModel, type Channel } from 'amqplib';
import { env } from '../config/env';
import { logger } from './logger';

export const COMM_EXCHANGE = 'comm_events';

export type CommRoutingKey = 'message_sent';

export interface MessageSentPayload {
  id: string;
  fromUserId: string;
  toUserId: string;
  subject: string;
  createdAt: string;
}

export type CommEventPayload = MessageSentPayload;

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
      await ch.assertExchange(COMM_EXCHANGE, 'direct', { durable: true });
      connection = conn;
      channel = ch;
      logger.info('RabbitMQ publisher connected', { exchange: COMM_EXCHANGE });
    })();

  try {
    await connecting;
  } catch (err) {
    connecting = null;
    throw err;
  }
}

export async function publishCommEvent(
  routingKey: CommRoutingKey,
  payload: CommEventPayload,
): Promise<void> {
  const publish = async (): Promise<void> => {
    await ensureConnection();
    if (channel === null) throw new Error('RabbitMQ channel is not open');
    const published = channel.publish(
      COMM_EXCHANGE,
      routingKey,
      Buffer.from(JSON.stringify(payload)),
      { persistent: true, contentType: 'application/json' },
    );
    if (!published) {
      // Буфер переполнения: даём дрейну шанс и повторяем один раз
      await new Promise((resolve) => setTimeout(resolve, 50));
      channel.publish(
        COMM_EXCHANGE,
        routingKey,
        Buffer.from(JSON.stringify(payload)),
        { persistent: true, contentType: 'application/json' },
      );
    }
    logger.info('Event published', { routingKey, messageId: payload.id });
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
          error: retryErr instanceof Error ? retryErr.message : String(retryErr),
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
