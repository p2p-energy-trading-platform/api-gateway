import { createClient, type Client, type Transport } from '@connectrpc/connect';
import { MarketService } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/market/v1/market_pb';
import type { FastifyBaseLogger } from 'fastify';

import { DEFAULT_GRPC_TIMEOUT_MS } from '../deadlines.js';
import { toAppError } from '../errors.js';

type MarketClient = Client<typeof MarketService>;

export class MarketGrpcClient {
  private readonly client: MarketClient;
  private readonly log: FastifyBaseLogger;
  private readonly defaultTimeoutMs: number;

  constructor(
    transport: Transport,
    log: FastifyBaseLogger,
    defaultTimeoutMs = DEFAULT_GRPC_TIMEOUT_MS,
  ) {
    this.client = createClient(MarketService, transport);
    this.log = log;
    this.defaultTimeoutMs = defaultTimeoutMs;
  }

  async listCandles(
    params: Parameters<MarketClient['listCandles']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.listCandles(params, { timeoutMs });
    } catch (err) {
      this.log.error({ err }, 'Failed to list market candles');
      throw toAppError(err);
    }
  }
}
