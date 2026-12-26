import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import type { FastifyInstance } from 'fastify';

import { emptyQuerySchema } from '../notifications/schemas.js';
import { registerPushTokenHandler, unregisterPushTokenHandler } from './handler.js';
import { pushTokenParamsSchema, registerPushTokenBodySchema } from './schemas.js';

export async function registerDeviceRoutes(app: FastifyInstance): Promise<void> {
  const router = app.withTypeProvider<TypeBoxTypeProvider>();

  router.post(
    '/api/v1/devices/push-tokens',
    {
      config: { rateLimit: 'authenticated-write', auth: 'required' },
      schema: { body: registerPushTokenBodySchema },
    },
    registerPushTokenHandler,
  );

  router.delete(
    '/api/v1/devices/push-tokens/:installationId',
    {
      config: { rateLimit: 'authenticated-write', auth: 'required' },
      schema: { params: pushTokenParamsSchema, querystring: emptyQuerySchema },
    },
    unregisterPushTokenHandler,
  );
}
