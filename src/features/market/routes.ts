import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import type { FastifyInstance } from 'fastify';

import { listCandlesHandler } from './handler.js';
import { MarketLiveFeed } from './live.js';
import { listCandlesQuerySchema, listCandlesResponseSchema } from './schemas.js';

export async function registerMarketRoutes(app: FastifyInstance): Promise<void> {
  const router = app.withTypeProvider<TypeBoxTypeProvider>();

  if (app.hasDecorator('realtime') && app.hasDecorator('redis')) {
    const feed = new MarketLiveFeed({
      redisUrl: app.config.redis.url,
      connectTimeoutMs: app.config.redis.connectTimeoutMs,
      publish: (key, event, payload) => app.realtime.publish(key, event, payload),
      log: app.log,
    });

    app.realtime.registerTopicProvider(feed);
    app.addHook('onClose', async () => feed.close());
  }

  router.get(
    '/api/v1/market/candles',
    {
      config: {
        rateLimit: 'authenticated-read',
        auth: 'required',
      },
      schema: {
        querystring: listCandlesQuerySchema,
        response: { 200: listCandlesResponseSchema },
      },
    },
    listCandlesHandler,
  );
}
