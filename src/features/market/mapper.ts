import { timestampDate, type Timestamp } from '@bufbuild/protobuf/wkt';

import type {
  Candle,
  ListCandlesResponse as GrpcListCandlesResponse,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/market/v1/market_pb';

import { AppError } from '../../errors/app-error.js';
import { isMarketInterval, type CandleResponse, type ListCandlesResponse } from './schemas.js';

function safeInteger(value: bigint): number {
  const result = Number(value);

  if (!Number.isSafeInteger(result)) {
    throw new AppError('INTERNAL_ERROR');
  }

  return result;
}

function requiredTimestamp(value: Timestamp | undefined): string {
  if (!value) {
    throw new AppError('INTERNAL_ERROR');
  }

  return timestampDate(value).toISOString();
}

export function mapCandle(candle: Candle): CandleResponse {
  if (!isMarketInterval(candle.interval)) {
    throw new AppError('INTERNAL_ERROR');
  }

  return {
    interval: candle.interval,
    openTime: requiredTimestamp(candle.openTime),
    closeTime: requiredTimestamp(candle.closeTime),
    open: safeInteger(candle.open),
    high: safeInteger(candle.high),
    low: safeInteger(candle.low),
    close: safeInteger(candle.close),
    volumeWh: safeInteger(candle.volumeWh),
    tradeCount: safeInteger(candle.tradeCount),
    isClosed: candle.isClosed,
    revision: safeInteger(candle.revision),
  };
}

export function mapListCandlesResponse(result: GrpcListCandlesResponse): ListCandlesResponse {
  return {
    candles: result.candles.map(mapCandle),
    ...(result.nextTo ? { nextTo: requiredTimestamp(result.nextTo) } : {}),
  };
}
