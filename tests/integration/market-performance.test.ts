import { once } from 'node:events';
import { performance } from 'node:perf_hooks';

import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import {
  ListCandlesResponseSchema,
  type ListCandlesRequest,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/market/v1/market_pb';
import { expect, it, vi } from 'vitest';
import WebSocket from 'ws';

import { startMarketGateway, type MarketGateway } from '../helpers/market-gateway.js';

const redisUrl = process.env.MARKET_PERF_REDIS_URL;

const durations = {
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '1h': 3_600_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
};

type Interval = keyof typeof durations;

const intervals = Object.keys(durations) as Interval[];
const epoch = Date.parse('2026-12-20T10:15:00Z');

function candle(interval: Interval, revision: number, index = 0) {
  const duration = durations[interval];
  const start = Math.floor(epoch / duration) * duration + index * duration;

  return {
    interval,
    openTime: new Date(start).toISOString(),
    closeTime: new Date(start + duration).toISOString(),
    open: 4600,
    high: 4600,
    low: 4600,
    close: 4600,
    volumeWh: revision * 100,
    tradeCount: revision,
    isClosed: false,
    revision,
  };
}

const marketService = {
  listCandles: async (request: ListCandlesRequest) =>
    create(ListCandlesResponseSchema, {
      candles: Array.from({ length: 72 }, (_, index) => {
        const row = candle(request.interval as Interval, 1, index - 71);

        return {
          ...row,
          openTime: timestampFromDate(new Date(row.openTime)),
          closeTime: timestampFromDate(new Date(row.closeTime)),
          open: BigInt(row.open),
          high: BigInt(row.high),
          low: BigInt(row.low),
          close: BigInt(row.close),
          volumeWh: BigInt(row.volumeWh),
          tradeCount: BigInt(row.tradeCount),
          revision: BigInt(row.revision),
        };
      }),
    }),
};

function report(name: string, samples: number[]) {
  expect(samples.length).toBeGreaterThan(0);

  const sorted = [...samples].sort((a, b) => a - b);

  const percentile = (p: number) => sorted[Math.ceil((p / 100) * sorted.length) - 1]!.toFixed(3);

  console.log(
    `${name}: samples=${samples.length} ` +
      `p50=${percentile(50)}ms ` +
      `p95=${percentile(95)}ms ` +
      `p99=${percentile(99)}ms`,
  );
}

it.skipIf(!redisUrl)(
  'measures market WebSocket fanout and reconnect performance',
  async () => {
    const gateways: MarketGateway[] = [];
    const sockets = new Set<WebSocket>();

    try {
      for (let i = 0; i < 2; i++) {
        gateways.push(await startMarketGateway(marketService, redisUrl));
      }

      async function connect(gateway: MarketGateway) {
        const address = gateway.app.server.listening
          ? `http://127.0.0.1:${(gateway.app.server.address() as { port: number }).port}`
          : await gateway.app.listen({ port: 0, host: '127.0.0.1' });

        const ticket = await gateway.app.inject({
          method: 'POST',
          url: '/api/v1/ws/ticket',
          headers: await gateway.auth(),
        });

        expect(ticket.statusCode).toBe(201);

        const socket = new WebSocket(
          `${address.replace('http', 'ws')}/api/v1/ws?ticket=${ticket.json().ticket}`,
        );

        sockets.add(socket);

        const subscribed = new Set<string>();
        const received = new Map<string, { at: number; volumeWh: number }>();

        socket.on('message', (data) => {
          const message = JSON.parse(String(data));

          if (message.type === 'subscribed') {
            subscribed.add(message.topic);
          }

          if (message.event === 'candle') {
            received.set(`${message.payload.interval}:${message.payload.revision}`, {
              at: performance.now(),
              volumeWh: message.payload.volumeWh,
            });
          }
        });

        await once(socket, 'open');

        for (const interval of intervals) {
          socket.send(
            JSON.stringify({
              type: 'subscribe',
              topic: `market.candles.${interval}`,
              id: `subscribe-${interval}`,
            }),
          );
        }

        await vi.waitFor(() => {
          expect(subscribed.size).toBe(6);
        });

        return { socket, received, gateway };
      }

      const clients: Awaited<ReturnType<typeof connect>>[] = [];

      for (const gateway of gateways) {
        for (let i = 0; i < 4; i++) {
          clients.push(await connect(gateway));
        }
      }

      const publisher = gateways[0]!.app.redis;

      await vi.waitFor(async () => {
        for (const interval of intervals) {
          const result = (await publisher.sendCommand([
            'PUBSUB',
            'NUMSUB',
            `market-ticker:{${interval}}:updates`,
          ])) as [string, number];

          expect(Number(result[1])).toBe(2);
        }
      });

      const auth = await Promise.all(gateways.map((gateway) => gateway.auth()));

      for (const mixed of [false, true]) {
        const name = mixed ? 'mixed' : 'fanout';
        const samples = new Map<Interval, number[]>();
        const historySamples: number[] = [];
        const reconnectSamples: number[] = [];

        const cpu = process.cpuUsage();
        const started = performance.now();
        let peakRss = process.memoryUsage().rss;

        for (let round = 0; round < 100; round++) {
          const revision = round + 1 + (mixed ? 100 : 0);

          if (mixed && round % 20 === 0) {
            for (const index of [0, 4]) {
              const previous = clients[index]!;
              const begin = performance.now();

              const closed = once(previous.socket, 'close');
              previous.socket.close();
              await closed;

              sockets.delete(previous.socket);
              clients[index] = await connect(previous.gateway);

              reconnectSamples.push(performance.now() - begin);
            }
          }

          const historyWork =
            mixed && round % 10 === 0
              ? Promise.all(
                  gateways.flatMap((gateway, index) =>
                    intervals.map(async (interval) => {
                      const begin = performance.now();

                      const response = await gateway.app.inject({
                        method: 'GET',
                        url: `/api/v1/market/candles?interval=${interval}`,
                        headers: auth[index]!,
                      });

                      expect(response.statusCode).toBe(200);
                      expect(response.json().candles).toHaveLength(72);

                      historySamples.push(performance.now() - begin);
                    }),
                  ),
                )
              : Promise.resolve([]);

          const sent = new Map<Interval, number>();

          await Promise.all(
            intervals.map(async (interval) => {
              sent.set(interval, performance.now());

              await publisher.publish(
                `market-ticker:{${interval}}:updates`,
                JSON.stringify(candle(interval, revision)),
              );
            }),
          );

          await vi.waitFor(
            () => {
              for (const client of clients) {
                for (const interval of intervals) {
                  expect(client.received.has(`${interval}:${revision}`)).toBe(true);
                }
              }
            },
            { interval: 5, timeout: 5000 },
          );

          await historyWork;

          for (const interval of intervals) {
            const delays = samples.get(interval) ?? [];

            for (const client of clients) {
              const key = `${interval}:${revision}`;
              const message = client.received.get(key)!;

              expect(message.volumeWh).toBe(revision * 100);

              delays.push(message.at - sent.get(interval)!);
              client.received.delete(key);
            }

            samples.set(interval, delays);
          }

          peakRss = Math.max(peakRss, process.memoryUsage().rss);
        }

        const elapsed = performance.now() - started;
        const used = process.cpuUsage(cpu);

        console.log(
          `${name}: deliveries=4800 elapsed=${elapsed.toFixed(2)}ms ` +
            `deliveries/s=${(4800000 / elapsed).toFixed(2)} ` +
            `peakRSS=${(peakRss / 1048576).toFixed(2)}MiB ` +
            `avgCPU=${((used.user + used.system) / (elapsed * 10)).toFixed(2)}%`,
        );

        for (const interval of intervals) {
          report(`${name} ${interval}`, samples.get(interval)!);
        }

        if (mixed) {
          report('gateway mocked history', historySamples);
          report('client reconnect and resubscribe', reconnectSamples);
        }

        for (const client of clients) {
          expect(client.socket.readyState).toBe(WebSocket.OPEN);
        }
      }
    } finally {
      for (const socket of sockets) {
        socket.terminate();
      }

      for (const gateway of gateways) {
        await gateway.close();
      }
    }
  },
  120000,
);
