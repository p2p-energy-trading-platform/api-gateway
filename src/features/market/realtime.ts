import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';

import {
  candleSchema,
  isMarketInterval,
  type CandleResponse,
  type MarketInterval,
} from './schemas.js';

export const MARKET_TOPIC_PREFIX = 'market.candles.';

const ajv = new Ajv({ coerceTypes: false });
addFormats.default(ajv);

const validateCandle = ajv.compile<CandleResponse>(candleSchema);

export function marketIntervalForTopic(topic: string): MarketInterval | null {
  if (!topic.startsWith(MARKET_TOPIC_PREFIX)) {
    return null;
  }

  const interval = topic.slice(MARKET_TOPIC_PREFIX.length);
  return isMarketInterval(interval) ? interval : null;
}

export function marketRedisChannels(interval: MarketInterval) {
  const prefix = `market-ticker:{${interval}}:`;

  return {
    updates: `${prefix}updates`,
    refresh: `${prefix}refresh`,
  };
}

export function parseCandleUpdate(
  message: string,
  interval: MarketInterval,
): CandleResponse | null {
  try {
    const value: unknown = JSON.parse(message);

    if (!validateCandle(value) || value.interval !== interval) {
      return null;
    }

    if (
      value.tradeCount <= 0 ||
      value.revision <= 0 ||
      value.volumeWh <= 0 ||
      Date.parse(value.openTime) >= Date.parse(value.closeTime)
    ) {
      return null;
    }

    return {
      ...value,
      openTime: new Date(value.openTime).toISOString(),
      closeTime: new Date(value.closeTime).toISOString(),
    };
  } catch {
    return null;
  }
}

export function isMarketRefresh(message: string): boolean {
  try {
    const value = JSON.parse(message);

    return (
      value !== null &&
      typeof value === 'object' &&
      value.state === 'live' &&
      Object.keys(value).length === 1
    );
  } catch {
    return false;
  }
}
