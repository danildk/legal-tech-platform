// Минимальный AMQP 0-9-1 брокер-мок для E2E-проверки публикации событий
// identity-сервисом (в песочнице нет RabbitMQ). Поддерживает ровно тот
// сценарий, который использует amqplib: handshake (start/tune/open),
// channel.open, exchange.declare, basic.publish.
// Каждое опубликованное сообщение дописывается в JSONL-файл и в лог.
//
// Использование: node mock-amqp-broker.js <порт> <output.jsonl>

import net from 'node:net';
import fs from 'node:fs';

const PORT = Number.parseInt(process.argv[2] ?? '5673', 10);
const OUT = process.argv[3] ?? '/tmp/services/amqp-events.jsonl';
fs.writeFileSync(OUT, '');

const log = (msg: string, extra?: unknown): void =>
  console.log(`[mock-amqp] ${msg}`, extra ?? '');

// ---------- Кодирование AMQP-примитивов ----------
function shortstr(s: string): Buffer {
  const b = Buffer.alloc(1 + Buffer.byteLength(s));
  b.writeUInt8(Buffer.byteLength(s), 0);
  b.write(s, 1);
  return b;
}

function longstr(s: string): Buffer {
  const b = Buffer.alloc(4 + Buffer.byteLength(s));
  b.writeUInt32BE(Buffer.byteLength(s), 0);
  b.write(s, 4);
  return b;
}

function table(obj: Record<string, unknown>): Buffer {
  const parts: Buffer[] = [];
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'string') {
      parts.push(shortstr(key), Buffer.from([0x53]), longstr(value)); // 'S'
    } else if (typeof value === 'boolean') {
      parts.push(shortstr(key), Buffer.from([0x74, value ? 1 : 0])); // 't'
    } else if (typeof value === 'object' && value !== null) {
      // nested field table: 4-байтовая длина + тело (для пустой таблицы — 0)
      const nested = table(value as Record<string, unknown>);
      parts.push(shortstr(key), Buffer.from([0x46]), nested); // 'F'
    }
  }
  const body = Buffer.concat(parts);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(body.length, 0);
  return Buffer.concat([size, body]);
}

function methodFrame(channel: number, classId: number, methodId: number, args: Buffer): Buffer {
  const payload = Buffer.concat([
    (() => {
      const b = Buffer.alloc(4);
      b.writeUInt16BE(classId, 0);
      b.writeUInt16BE(methodId, 2);
      return b;
    })(),
    args,
  ]);
  const header = Buffer.alloc(7);
  header.writeUInt8(1, 0); // type: method
  header.writeUInt16BE(channel, 1);
  header.writeUInt32BE(payload.length, 3);
  return Buffer.concat([header, payload, Buffer.from([0xce])]);
}

// ---------- Ответы сервера ----------
const connStart = methodFrame(
  0, 10, 10,
  Buffer.concat([
    Buffer.from([0, 9]), // version 0-9
    table({
      product: 'mock-amqp',
      version: '1.0.0',
      capabilities: {},
    }),
    longstr('PLAIN'),
    longstr('en_US'),
  ]),
);

const connTune = methodFrame(
  0, 10, 30,
  (() => {
    const b = Buffer.alloc(8);
    b.writeUInt16BE(2047, 0); // channel-max
    b.writeUInt32BE(131072, 2); // frame-max
    b.writeUInt16BE(0, 6); // heartbeat off
    return b;
  })(),
);

const connOpenOk = methodFrame(0, 10, 41, Buffer.from([0x00]));
const connCloseOk = methodFrame(0, 10, 51, Buffer.alloc(0));
const channelOpenOk = methodFrame(1, 20, 11, Buffer.alloc(4));
const channelCloseOk = methodFrame(1, 20, 41, Buffer.alloc(0));
const exchangeDeclareOk = methodFrame(1, 40, 11, Buffer.alloc(0));

// ---------- Разбор кадров клиента ----------
interface PendingPublish {
  exchange: string;
  routingKey: string;
  bodySize: number;
  body: Buffer[];
}

const server = net.createServer((socket) => {
  log('client connected');
  let buffer = Buffer.alloc(0);
  let protocolHeaderSent = false;
  let pending: PendingPublish | null = null;

  socket.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);

    if (!protocolHeaderSent) {
      if (buffer.length < 8) return;
      if (buffer.subarray(0, 4).toString() !== 'AMQP') {
        log('BAD protocol header, closing');
        socket.destroy();
        return;
      }
      buffer = buffer.subarray(8);
      protocolHeaderSent = true;
      socket.write(connStart);
    }

    // Разбор кадров
    for (;;) {
      if (buffer.length < 7) break;
      const type = buffer.readUInt8(0);
      const channel = buffer.readUInt16BE(1);
      const size = buffer.readUInt32BE(3);
      if (buffer.length < 7 + size + 1) break;
      const payload = buffer.subarray(7, 7 + size);
      const endByte = buffer.readUInt8(7 + size);
      buffer = buffer.subarray(7 + size + 1);
      if (endByte !== 0xce) {
        log('BAD frame end, closing');
        socket.destroy();
        return;
      }

      if (type === 1) {
        // method frame
        const classId = payload.readUInt16BE(0);
        const methodId = payload.readUInt16BE(2);
        handleMethod(classId, methodId, payload.subarray(4));
      } else if (type === 2) {
        // content header: class-id(2) weight(2) body-size(8) property-flags(2)
        if (pending !== null && payload.length >= 12) {
          pending.bodySize = Number(payload.readBigUInt64BE(4));
        }
      } else if (type === 3) {
        // body frame
        if (pending !== null) {
          pending.body.push(payload);
          const total = pending.body.reduce((n, b) => n + b.length, 0);
          if (total >= pending.bodySize) {
            const body = Buffer.concat(pending.body).toString('utf8');
            const record = {
              ts: new Date().toISOString(),
              exchange: pending.exchange,
              routingKey: pending.routingKey,
              payload: body,
            };
            fs.appendFileSync(OUT, `${JSON.stringify(record)}\n`);
            log(`PUBLISH exchange=${pending.exchange} key=${pending.routingKey} body=${body}`);
            pending = null;
          }
        }
      }
    }
  });

  function handleMethod(classId: number, methodId: number, args: Buffer): void {
    if (classId === 10 && methodId === 11) {
      // connection.start-ok -> tune
      socket.write(connTune);
    } else if (classId === 10 && methodId === 31) {
      // tune-ok: ждём open
    } else if (classId === 10 && methodId === 40) {
      // connection.open
      socket.write(connOpenOk);
    } else if (classId === 10 && methodId === 50) {
      // connection.close
      socket.write(connCloseOk);
      socket.end();
    } else if (classId === 20 && methodId === 10) {
      // channel.open
      socket.write(channelOpenOk);
    } else if (classId === 20 && methodId === 40) {
      // channel.close
      socket.write(channelCloseOk);
    } else if (classId === 40 && methodId === 10) {
      // exchange.declare
      socket.write(exchangeDeclareOk);
    } else if (classId === 60 && methodId === 40) {
      // basic.publish: reserved(2) + exchange(shortstr) + routingKey(shortstr) + bits(1)
      let offset = 2;
      const exLen = args.readUInt8(offset);
      const exchange = args.subarray(offset + 1, offset + 1 + exLen).toString();
      offset += 1 + exLen;
      const rkLen = args.readUInt8(offset);
      const routingKey = args.subarray(offset + 1, offset + 1 + rkLen).toString();
      pending = { exchange, routingKey, bodySize: 0, body: [] };
    }
  }

  socket.on('error', (err: Error) => log('socket error', err.message));
  socket.on('close', () => log('client disconnected'));
});

server.listen(PORT, () => log(`listening on :${PORT}, events -> ${OUT}`));
