import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { Code, ConnectError } from '@connectrpc/connect';
import {
  ListCandlesResponseSchema,
  type ListCandlesRequest,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/market/v1/market_pb';
import { afterEach, describe, expect, it } from 'vitest';

import { startMarketGateway, type MarketGateway } from '../helpers/market-gateway.js';

const URL = '/api/v1/market/candles';

const candle = {
  interval: '5m',
  openTime: timestampFromDate(new Date('2026-12-20T10:15:00Z')),
  closeTime: timestampFromDate(new Date('2026-12-20T10:20:00Z')),
  open: 4600n,
  high: 4800n,
  low: 4500n,
  close: 4500n,
  volumeWh: 3700n,
  tradeCount: 3n,
  isClosed: true,
  revision: 4n,
};

describe('market candle routes', () => {
  let gateway: MarketGateway | undefined;

  afterEach(async () => {
    await gateway?.close();
    gateway = undefined;
  });

  async function request(query: string) {
    return gateway!.app.inject({
      method: 'GET',
      url: `${URL}?${query}`,
      headers: await gateway!.auth(),
    });
  }

  it('returns candles and pagination with safe JSON integers', async () => {
    let received: ListCandlesRequest | undefined;

    gateway = await startMarketGateway({
      listCandles: async (req) => {
        received = req;
        return create(ListCandlesResponseSchema, {
          candles: [candle],
          nextTo: candle.openTime,
        });
      },
    });

    const response = await request('interval=5m&limit=10');

    expect(response.statusCode).toBe(200);
    expect(received).toMatchObject({ interval: '5m', limit: 10 });
    expect(response.headers['ratelimit-limit']).toBeDefined();

    expect(response.json()).toEqual({
      candles: [
        {
          interval: '5m',
          openTime: '2026-12-20T10:15:00.000Z',
          closeTime: '2026-12-20T10:20:00.000Z',
          open: 4600,
          high: 4800,
          low: 4500,
          close: 4500,
          volumeWh: 3700,
          tradeCount: 3,
          isClosed: true,
          revision: 4,
        },
      ],
      nextTo: '2026-12-20T10:15:00.000Z',
    });
  });

  it('returns an empty list and defaults limit to 72', async () => {
    let received: ListCandlesRequest | undefined;

    gateway = await startMarketGateway({
      listCandles: async (req) => {
        received = req;
        return { candles: [] };
      },
    });

    const response = await request('interval=1h');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ candles: [] });
    expect(received?.limit).toBe(72);
  });

  it.each([
    '',
    'interval=30m',
    'interval=5m&limit=0',
    'interval=5m&limit=501',
    'interval=5m&from=invalid',
    'interval=5m&deliverySlot=abc',
    'interval=5m&from=2026-12-20T11:00:00Z&to=2026-12-20T10:00:00Z',
    'interval=5m&from=2026-12-20T10:00:00Z&to=2026-12-20T10:00:00Z',
  ])('rejects invalid query: %s', async (query) => {
    gateway = await startMarketGateway({});

    const response = await request(query);
    expect(response.statusCode).toBe(400);
  });

  it('requires authentication', async () => {
    gateway = await startMarketGateway({});

    const response = await gateway.app.inject({
      method: 'GET',
      url: `${URL}?interval=5m`,
    });

    expect(response.statusCode).toBe(401);
  });

  it('returns 503 when the ticker is unavailable', async () => {
    gateway = await startMarketGateway({
      listCandles: async () => {
        throw new ConnectError('Ticker unavailable', Code.Unavailable);
      },
    });

    const response = await request('interval=5m');
    expect(response.statusCode).toBe(503);
  });

  it('rejects unsafe integer values instead of rounding', async () => {
    gateway = await startMarketGateway({
      listCandles: async () =>
        create(ListCandlesResponseSchema, {
          candles: [{ ...candle, volumeWh: 9007199254740993n }],
        }),
    });

    const response = await request('interval=5m');
    expect(response.statusCode).toBe(500);
  });
});
