import { Type, type Static } from 'typebox';

import { isoDateTimeSchema, strictObject } from '../../common/validation.js';

export const MARKET_INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;

export type MarketInterval = (typeof MARKET_INTERVALS)[number];

export function isMarketInterval(value: string): value is MarketInterval {
  return MARKET_INTERVALS.some((interval) => interval === value);
}

export const marketIntervalSchema = Type.Union([
  Type.Literal('1m'),
  Type.Literal('5m'),
  Type.Literal('15m'),
  Type.Literal('1h'),
  Type.Literal('4h'),
  Type.Literal('1d'),
]);

const safeIntegerSchema = Type.Integer({
  minimum: Number.MIN_SAFE_INTEGER,
  maximum: Number.MAX_SAFE_INTEGER,
});

export const listCandlesQuerySchema = strictObject({
  interval: marketIntervalSchema,
  from: Type.Optional(isoDateTimeSchema),
  to: Type.Optional(isoDateTimeSchema),
  limit: Type.Optional(
    Type.Integer({
      minimum: 1,
      maximum: 500,
      default: 72,
    }),
  ),
});

export const candleSchema = strictObject({
  interval: marketIntervalSchema,
  openTime: isoDateTimeSchema,
  closeTime: isoDateTimeSchema,
  open: safeIntegerSchema,
  high: safeIntegerSchema,
  low: safeIntegerSchema,
  close: safeIntegerSchema,
  volumeWh: safeIntegerSchema,
  tradeCount: safeIntegerSchema,
  isClosed: Type.Boolean(),
  revision: safeIntegerSchema,
});

export const listCandlesResponseSchema = strictObject({
  candles: Type.Array(candleSchema),
  nextTo: Type.Optional(isoDateTimeSchema),
});

export type ListCandlesQuery = Static<typeof listCandlesQuerySchema>;
export type CandleResponse = Static<typeof candleSchema>;
export type ListCandlesResponse = Static<typeof listCandlesResponseSchema>;
