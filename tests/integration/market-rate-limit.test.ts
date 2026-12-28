import { describe, expect, it } from 'vitest';

import { startMarketGateway } from '../helpers/market-gateway.js';

const URL = '/api/v1/market/candles?interval=5m';
const redisUrl = process.env.MARKET_TEST_REDIS_URL;

describe('market candle rate limiting', () => {
  it('rejects excess requests before calling the upstream service', async () => {
    let upstreamCalls = 0;

    const gateway = await startMarketGateway(
      {
        listCandles: async () => {
          upstreamCalls++;
          return { candles: [] };
        },
      },
      redisUrl,
    );

    try {
      const headers = await gateway.auth();

      const first = await gateway.app.inject({
        method: 'GET',
        url: URL,
        headers,
      });

      expect(first.statusCode).toBe(200);
      expect(first.headers['ratelimit-limit']).toBe('100');

      const responses = await Promise.all(
        Array.from({ length: 150 }, () =>
          gateway.app.inject({
            method: 'GET',
            url: URL,
            headers,
          }),
        ),
      );

      const allowed = responses.filter((response) => response.statusCode === 200);

      const rejected = responses.filter((response) => response.statusCode === 429);

      expect(allowed.length).toBeGreaterThan(0);
      expect(rejected.length).toBeGreaterThan(0);
      expect(allowed.length + rejected.length).toBe(150);

      expect(upstreamCalls).toBe(allowed.length + 1);

      for (const response of rejected) {
        expect(response.json().error.code).toBe('RATE_LIMITED');
        expect(response.headers['ratelimit-remaining']).toBe('0');
        expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
      }
    } finally {
      await gateway.close();
    }
  }, 30000);

  it('fails closed when the Redis connection is unavailable', async () => {
    let upstreamCalls = 0;

    const gateway = await startMarketGateway(
      {
        listCandles: async () => {
          upstreamCalls++;
          return { candles: [] };
        },
      },
      redisUrl,
    );

    try {
      const headers = await gateway.auth();

      const first = await gateway.app.inject({
        method: 'GET',
        url: URL,
        headers,
      });

      expect(first.statusCode).toBe(200);
      expect(upstreamCalls).toBe(1);

      gateway.app.redis.destroy();

      const response = await gateway.app.inject({
        method: 'GET',
        url: URL,
        headers,
      });

      expect(response.statusCode).toBe(503);
      expect(response.json().error.code).toBe('UPSTREAM_UNAVAILABLE');

      expect(upstreamCalls).toBe(1);
    } finally {
      await gateway.close();
    }
  });
});
