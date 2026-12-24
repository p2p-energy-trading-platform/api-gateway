import { once } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import WebSocket from 'ws';

import { startMarketGateway, type MarketGateway } from '../helpers/market-gateway.js';

const TOPIC = 'market.candles.5m';
const CHANNEL = 'market-ticker:{5m}:updates';
const REFRESH = 'market-ticker:{5m}:refresh';

const candle = {
  interval: '5m',
  openTime: '2026-12-20T10:15:00Z',
  closeTime: '2026-12-20T10:20:00Z',
  open: 4600,
  high: 4800,
  low: 4500,
  close: 4500,
  volumeWh: 3700,
  tradeCount: 3,
  isClosed: true,
  revision: 4,
};

const gateways: MarketGateway[] = [];
const sockets: WebSocket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) {
    socket.terminate();
  }

  for (const gateway of gateways.splice(0)) {
    await gateway.close();
  }
});

async function connect(gateway: MarketGateway) {
  const app = gateway.app;

  const address = app.server.listening
    ? `http://127.0.0.1:${(app.server.address() as { port: number }).port}`
    : await app.listen({ port: 0, host: '127.0.0.1' });

  const ticket = await app.inject({
    method: 'POST',
    url: '/api/v1/ws/ticket',
    headers: await gateway.auth(),
  });

  expect(ticket.statusCode).toBe(201);

  const socket = new WebSocket(
    `${address.replace('http', 'ws')}/api/v1/ws?ticket=${ticket.json().ticket}`,
  );

  const messages: Record<string, unknown>[] = [];

  sockets.push(socket);
  socket.on('message', (data) => messages.push(JSON.parse(String(data))));
  await once(socket, 'open');

  return { socket, messages };
}

async function subscribe(client: Awaited<ReturnType<typeof connect>>) {
  client.socket.send(
    JSON.stringify({
      type: 'subscribe',
      id: 'subscribe-market',
      topic: TOPIC,
    }),
  );

  await vi.waitFor(() => {
    expect(client.messages).toContainEqual(
      expect.objectContaining({
        type: 'subscribed',
        topic: TOPIC,
      }),
    );
  });
}

async function subscriberCount(gateway: MarketGateway): Promise<number> {
  const result = (await gateway.app.redis.sendCommand(['PUBSUB', 'NUMSUB', CHANNEL])) as [
    string,
    number,
  ];

  return Number(result[1]);
}

it('shares subscriptions across clients and isolates a slow browser', async () => {
  const a = await startMarketGateway({});
  const b = await startMarketGateway({});
  gateways.push(a, b);

  const baseline = await subscriberCount(a);

  const healthyA = await connect(a);
  const healthyB = await connect(b);

  const existingSockets = new Set(a.app.websocketServer.clients);
  const slow = await connect(a);

  const slowServerSocket = [...a.app.websocketServer.clients].find(
    (socket) => !existingSockets.has(socket),
  );

  expect(slowServerSocket).toBeDefined();

  await subscribe(healthyA);
  await subscribe(healthyB);
  await subscribe(slow);

  await vi.waitFor(async () => {
    expect(await subscriberCount(a)).toBe(baseline + 2);
  });

  // Invalid payloads must never reach the browser.
  await a.app.redis.publish(
    CHANNEL,
    JSON.stringify({
      ...candle,
      orderId: 'private-order',
    }),
  );

  await a.app.redis.publish(CHANNEL, JSON.stringify(candle));

  for (const client of [healthyA, healthyB, slow]) {
    await vi.waitFor(() => {
      const events = client.messages.filter((m) => m.event === 'candle');

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        topic: TOPIC,
        payload: { revision: 4, volumeWh: 3700 },
      });
    });
  }

  // Force this connection alone above the existing buffered-byte limit.
  Object.defineProperty(slowServerSocket!, 'bufferedAmount', {
    configurable: true,
    value: a.app.realtime.limits.maxBufferedBytes + 1,
  });

  const closed = once(slow.socket, 'close');

  await a.app.redis.publish(
    CHANNEL,
    JSON.stringify({
      ...candle,
      openTime: '2026-12-20T10:20:00Z',
      closeTime: '2026-12-20T10:25:00Z',
      revision: 1,
      isClosed: false,
    }),
  );

  const [code, reason] = await closed;
  expect(code).toBe(1008);
  expect(String(reason)).toBe('Slow consumer');

  for (const client of [healthyA, healthyB]) {
    await vi.waitFor(() => {
      expect(client.messages.filter((m) => m.event === 'candle')).toHaveLength(2);
    });

    expect(client.socket.readyState).toBe(WebSocket.OPEN);
  }

  // Recovery signals work without another trade.
  const previousStates = healthyA.messages.filter((m) => m.event === 'stream-state').length;

  await a.app.redis.publish(REFRESH, '{"state":"live"}');

  await vi.waitFor(() => {
    expect(healthyA.messages.filter((m) => m.event === 'stream-state')).toHaveLength(
      previousStates + 1,
    );
  });

  healthyA.socket.close();

  await vi.waitFor(async () => {
    expect(await subscriberCount(a)).toBe(baseline + 1);
  });

  healthyB.socket.close();

  await vi.waitFor(async () => {
    expect(await subscriberCount(a)).toBe(baseline);
  });
}, 15000);

it('recovers from Redis connectivity loss without another trade', async () => {
  const { createServer, createConnection } = await import('node:net');

  let available = true;
  const connections = new Set<import('node:net').Socket>();

  const proxy = createServer((incoming) => {
    if (!available) {
      incoming.destroy();
      return;
    }

    const upstream = createConnection({
      host: '127.0.0.1',
      port: 6379,
    });

    connections.add(incoming);
    connections.add(upstream);

    incoming.on('error', () => upstream.destroy());
    upstream.on('error', () => incoming.destroy());

    incoming.on('close', () => {
      connections.delete(incoming);
      upstream.destroy();
    });

    upstream.on('close', () => {
      connections.delete(upstream);
      incoming.destroy();
    });

    incoming.pipe(upstream);
    upstream.pipe(incoming);
  });

  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');

  const { port } = proxy.address() as { port: number };
  let gateway: MarketGateway | undefined;

  try {
    gateway = await startMarketGateway({}, `redis://127.0.0.1:${port}`);
    const client = await connect(gateway);

    await subscribe(client);

    const states = () =>
      client.messages
        .filter((message) => message.event === 'stream-state')
        .map((message) => (message.payload as { state: string }).state);

    await vi.waitFor(() => expect(states()).toEqual(['live']));

    // Disconnect and reject new Redis connections.
    available = false;

    for (const connection of connections) {
      connection.destroy();
    }

    await vi.waitFor(
      () => {
        expect(states()).toEqual(['live', 'interrupted']);
      },
      { timeout: 5000 },
    );

    // Keep Redis unreachable through at least one retry.
    await new Promise((resolve) => setTimeout(resolve, 1300));

    expect(client.socket.readyState).toBe(WebSocket.OPEN);
    expect(states()).toEqual(['live', 'interrupted']);

    available = true;

    await vi.waitFor(
      () => {
        expect(states()).toEqual(['live', 'interrupted', 'live']);
      },
      { timeout: 7000 },
    );

    await vi.waitFor(
      () => {
        expect(gateway!.app.redis.isReady).toBe(true);
      },
      { timeout: 7000 },
    );

    await gateway.app.redis.publish(CHANNEL, JSON.stringify(candle));

    await vi.waitFor(() => {
      expect(client.messages).toContainEqual(
        expect.objectContaining({
          event: 'candle',
          topic: TOPIC,
        }),
      );
    });
  } finally {
    available = true;

    for (const socket of sockets.splice(0)) {
      socket.terminate();
    }

    await gateway?.close();

    for (const connection of connections) {
      connection.destroy();
    }

    await new Promise<void>((resolve) => proxy.close(() => resolve()));
  }
}, 20000);
