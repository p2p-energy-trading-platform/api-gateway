import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Socket } from 'node:net';

import { create, toBinary } from '@bufbuild/protobuf';
import { timestampNow } from '@bufbuild/protobuf/wkt';
import { RealtimeUserEventSchema } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';

import { buildApp } from '../../src/app.js';
import type { AppConfig } from '../../src/config/types.js';
import { createUserEventForwarder } from '../../src/features/notifications/realtime.js';
import {
  signAccessToken,
  startFakeJwks,
  TEST_AUDIENCE,
  TEST_ISSUER,
  type FakeJwks,
} from '../helpers/fake-jwks.js';
import { testConfig } from '../helpers/test-config.js';

type Message = Record<string, unknown>;

const ALICE = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const BOB = '5e6f7a8b-9c0d-4e1f-a2b3-c4d5e6f7a8b9';
const CLIENT = { socket: { remoteAddress: '127.0.0.1' } as Socket };

function eventBytes(userId: string, unreadCount: number) {
  return toBinary(
    RealtimeUserEventSchema,
    create(RealtimeUserEventSchema, {
      eventId: randomUUID(),
      schemaVersion: 1,
      type: 'notification.all_read',
      userId,
      occurredAt: timestampNow(),
      unreadCount,
    }),
  );
}

async function nextMessage(socket: WebSocket): Promise<Message> {
  const [data] = await once(socket, 'message');
  return JSON.parse(String(data)) as Message;
}

/*
 * Notification events through the real WebSocket stack: subscribe to user.self, receive only
 * your own events. Needs Redis, like other tests that register the infrastructure plugins.
 */
describe('notification events on user.self', () => {
  let app: FastifyInstance;
  let jwks: FakeJwks;
  const sockets: WebSocket[] = [];

  async function startApp(kafka: AppConfig['kafka'] = testConfig.kafka) {
    const instance = await buildApp({
      config: {
        ...testConfig,
        auth: {
          ...testConfig.auth,
          issuer: TEST_ISSUER,
          audience: TEST_AUDIENCE,
          jwksUri: jwks.url,
        },
        rateLimit: { hashSecret: randomUUID() },
        kafka,
      },
      registerInfrastructure: true,
    });
    await instance.ready();
    return instance;
  }

  async function subscribeAs(userId: string): Promise<WebSocket> {
    const token = await signAccessToken(jwks.key, { subject: userId });
    const ticket = await app.inject({
      method: 'POST',
      url: '/api/v1/ws/ticket',
      headers: { authorization: `Bearer ${token}` },
    });
    const socket = await app.injectWS(`/api/v1/ws?ticket=${ticket.json().ticket}`, CLIENT);
    sockets.push(socket);

    const reply = nextMessage(socket);
    socket.send(JSON.stringify({ type: 'subscribe', id: '1', topic: 'user.self' }));
    expect(await reply).toMatchObject({ type: 'subscribed', topic: 'user.self' });

    return socket;
  }

  beforeEach(async () => {
    jwks = await startFakeJwks();
  });

  afterEach(async () => {
    for (const socket of sockets.splice(0)) {
      socket.terminate();
    }
    await app?.close();
    await jwks.close();
  });

  it('delivers an event only to the user it belongs to', async () => {
    app = await startApp();
    const alice = await subscribeAs(ALICE);
    const bob = await subscribeAs(BOB);
    const forward = createUserEventForwarder({
      publish: (key, event, payload) => app.realtime.publish(key, event, payload),
      log: app.log,
    });

    const forAlice = nextMessage(alice);
    const forBob = nextMessage(bob);

    expect(forward(eventBytes(ALICE, 3))).toBe('delivered');
    expect(forward(eventBytes(BOB, 9))).toBe('delivered');

    expect(await forAlice).toMatchObject({
      type: 'event',
      topic: 'user.self',
      event: 'notification.all_read',
      payload: { unreadCount: 3 },
    });
    // Bob's first event is his own, so he never received Alice's.
    expect(await forBob).toMatchObject({ payload: { unreadCount: 9 } });
  });

  it('still starts when Kafka is unreachable', async () => {
    app = await startApp({ ...testConfig.kafka, brokers: ['127.0.0.1:1'] });

    const response = await app.inject({ method: 'GET', url: '/health/live' });
    expect(response.statusCode).toBe(200);

    // Waits for the consumer to start trying, then checks shutdown does not wait for Kafka.
    await new Promise((resolve) => setTimeout(resolve, 500));
    const closing = Date.now();
    await app.close();
    expect(Date.now() - closing).toBeLessThan(3_000);
  });

  // Runs only against a real broker: KAFKA_TEST_BROKERS=localhost:9092 npm test
  describe.skipIf(!process.env['KAFKA_TEST_BROKERS'])('with a real Kafka broker', () => {
    it('forwards events from realtime.user-events.v1 to user.self', async () => {
      const brokers = process.env['KAFKA_TEST_BROKERS']!.split(',');
      const topic = `realtime.user-events.test-${randomUUID()}`;
      const { KafkaJS } = await import('@confluentinc/kafka-javascript');
      const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers, logLevel: KafkaJS.logLevel.NOTHING } });
      const admin = kafka.admin();
      const producer = kafka.producer();
      await Promise.all([admin.connect(), producer.connect()]);
      await admin.createTopics({ topics: [{ topic, numPartitions: 1 }] });

      try {
        app = await startApp({ ...testConfig.kafka, brokers, userEventsTopic: topic });
        const alice = await subscribeAs(ALICE);
        const received = nextMessage(alice);

        // The consumer starts at the newest event, so keep sending until it has joined.
        const timer = setInterval(() => {
          void producer.send({
            topic,
            messages: [{ key: ALICE, value: Buffer.from(eventBytes(ALICE, 4)) }],
          });
        }, 500);

        try {
          expect(await received).toMatchObject({
            event: 'notification.all_read',
            payload: { unreadCount: 4 },
          });
        } finally {
          clearInterval(timer);
        }
      } finally {
        await producer.disconnect();
        await admin.disconnect();
      }
    }, 60_000);
  });
});
