// AMQP-подписчик с автореконнектом. Подписки живут на реальном RabbitMQ
// (мок-брокер песочницы basic.consume не поддерживает — см. HANDOFF §4).
//
// Устойчивость:
//   • брокер недоступен на старте → повторные попытки каждые 5 секунд;
//   • обрыв соединения → переподключение и повторное объявление очередей;
//   • ошибка обработки сообщения → nack (redelivery), при повторной ошибке —
//     ack (защита от «отравленных» сообщений в бесконечном цикле).

import amqp, {
  type ChannelModel,
  type Channel,
  type ConsumeMessage,
} from 'amqplib';
import { env } from '../config/env';
import { logger } from './logger';

export interface Subscription {
  /** Durable direct-exchange (auth_events, case_events, ...). */
  exchange: string;
  /** Уникальное имя очереди: <сервис>.<exchange>.<назначение>. */
  queue: string;
  /** Routing keys для bindQueue. */
  bindings: string[];
  /** Асинхронная обработка payload; throw → redelivery/ack-политика. */
  handler: (payload: unknown, routingKey: string) => Promise<void>;
}

const RECONNECT_DELAY_MS = 5_000;

export function startSubscriptions(
  serviceName: string,
  subscriptions: Subscription[],
): { stop: () => Promise<void> } {
  let stopped = false;
  let connection: ChannelModel | null = null;
  let channel: Channel | null = null;
  let reconnectTimer: NodeJS.Timeout | null = null;

  function scheduleReconnect(): void {
    if (stopped || reconnectTimer !== null) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, RECONNECT_DELAY_MS);
  }

  async function consume(sub: Subscription): Promise<void> {
    if (channel === null) return;
    await channel.assertExchange(sub.exchange, 'direct', { durable: true });
    const q = await channel.assertQueue(sub.queue, { durable: true });
    for (const key of sub.bindings) {
      await channel.bindQueue(q.queue, sub.exchange, key);
    }
    channel.consume(q.queue, (msg) => {
      if (msg === null || channel === null) return; // null — потребитель отменён
      void (async () => {
        try {
          const payload: unknown = JSON.parse(msg.content.toString());
          await sub.handler(payload, msg.fields.routingKey);
          channel.ack(msg);
        } catch (err) {
          logger.error('Subscription handler failed', {
            queue: sub.queue,
            routingKey: msg.fields.routingKey,
            redelivered: msg.fields.redelivered,
            error: err instanceof Error ? err.message : String(err),
          });
          // Повторная доставка с той же ошибкой — ack (не зацикливаем брокер)
          if (msg.fields.redelivered) channel.ack(msg);
          else channel.nack(msg, false, true);
        }
      })();
    });
    logger.info('Subscribed', { queue: sub.queue, bindings: sub.bindings });
  }

  async function connect(): Promise<void> {
    if (stopped) return;
    try {
      connection = await amqp.connect(env.RABBITMQ_URL);
      channel = await connection.createChannel();
      channel.prefetch(10);
      connection.on('error', (err: Error) => {
        logger.error('RabbitMQ subscriber connection error', { error: err.message });
      });
      connection.on('close', () => {
        channel = null;
        connection = null;
        if (!stopped) {
          logger.warn('RabbitMQ subscriber connection closed, reconnecting…');
          scheduleReconnect();
        }
      });
      for (const sub of subscriptions) {
        await consume(sub);
      }
      logger.info('RabbitMQ subscriber connected', { service: serviceName });
    } catch (err) {
      logger.error('RabbitMQ subscriber connect failed', {
        error: err instanceof Error ? err.message : String(err),
        retryInMs: RECONNECT_DELAY_MS,
      });
      scheduleReconnect();
    }
  }

  void connect();

  return {
    stop: async (): Promise<void> => {
      stopped = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      try {
        await channel?.close();
      } catch {
        // соединение могло уже закрыться
      }
      try {
        await connection?.close();
      } catch {
        // игнорируем
      }
      channel = null;
      connection = null;
    },
  };
}

export type { ConsumeMessage };
