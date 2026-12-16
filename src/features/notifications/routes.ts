import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import type { FastifyInstance } from 'fastify';

import {
  archiveNotificationHandler,
  getUnreadCountHandler,
  listNotificationsHandler,
  markAllAsReadHandler,
  markAsReadHandler,
} from './handler.js';
import {
  emptyQuerySchema,
  listNotificationsQuerySchema,
  listNotificationsResponseSchema,
  markAllAsReadBodySchema,
  markAsReadBodySchema,
  notificationParamsSchema,
  unreadCountResponseSchema,
} from './schemas.js';

export async function registerNotificationRoutes(app: FastifyInstance): Promise<void> {
  const router = app.withTypeProvider<TypeBoxTypeProvider>();

  router.get(
    '/api/v1/notifications',
    {
      config: { rateLimit: 'authenticated-read', auth: 'required' },
      schema: {
        querystring: listNotificationsQuerySchema,
        response: { 200: listNotificationsResponseSchema },
      },
    },
    listNotificationsHandler,
  );

  router.get(
    '/api/v1/notifications/unread-count',
    {
      config: { rateLimit: 'authenticated-read', auth: 'required' },
      schema: {
        querystring: emptyQuerySchema,
        response: { 200: unreadCountResponseSchema },
      },
    },
    getUnreadCountHandler,
  );

  router.post(
    '/api/v1/notifications/read',
    {
      config: { rateLimit: 'authenticated-write', auth: 'required' },
      schema: {
        body: markAsReadBodySchema,
        response: { 200: unreadCountResponseSchema },
      },
    },
    markAsReadHandler,
  );

  router.post(
    '/api/v1/notifications/read-all',
    {
      config: { rateLimit: 'authenticated-write', auth: 'required' },
      schema: {
        body: markAllAsReadBodySchema,
        response: { 200: unreadCountResponseSchema },
      },
    },
    markAllAsReadHandler,
  );

  router.delete(
    '/api/v1/notifications/:id',
    {
      config: { rateLimit: 'authenticated-write', auth: 'required' },
      schema: {
        params: notificationParamsSchema,
        querystring: emptyQuerySchema,
      },
    },
    archiveNotificationHandler,
  );
}
