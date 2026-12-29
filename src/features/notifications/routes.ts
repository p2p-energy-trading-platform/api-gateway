import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import type { FastifyInstance } from 'fastify';

import { UserEventsConsumer } from '../../transport/kafka/user-events-consumer.js';
import {
  archiveNotificationHandler,
  getPreferencesHandler,
  getUnreadCountHandler,
  listNotificationsHandler,
  markAllAsReadHandler,
  markAsReadHandler,
  unsubscribeHandler,
  unsubscribePageHandler,
  updatePreferencesHandler,
} from './handler.js';
import {
  emptyQuerySchema,
  listNotificationsQuerySchema,
  listNotificationsResponseSchema,
  markAllAsReadBodySchema,
  markAsReadBodySchema,
  notificationParamsSchema,
  preferencesResponseSchema,
  unreadCountResponseSchema,
  unsubscribeQuerySchema,
  unsubscribeResponseSchema,
  updatePreferencesBodySchema,
} from './schemas.js';
import { createUserEventForwarder } from './realtime.js';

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

  router.get(
    '/api/v1/notifications/preferences',
    {
      config: { rateLimit: 'authenticated-read', auth: 'required' },
      schema: {
        querystring: emptyQuerySchema,
        response: { 200: preferencesResponseSchema },
      },
    },
    getPreferencesHandler,
  );

  router.put(
    '/api/v1/notifications/preferences',
    {
      config: { rateLimit: 'authenticated-write', auth: 'required' },
      schema: {
        body: updatePreferencesBodySchema,
        response: { 200: preferencesResponseSchema },
      },
    },
    updatePreferencesHandler,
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

  await registerUnsubscribeRoutes(app);
  registerUserEventForwarding(app);
}

async function registerUnsubscribeRoutes(app: FastifyInstance): Promise<void> {
  await app.register(async (scope) => {
    scope.addContentTypeParser(
      'application/x-www-form-urlencoded',
      { parseAs: 'string', bodyLimit: 1_024 },
      (_request, _body, done) => done(null, undefined),
    );

    const router = scope.withTypeProvider<TypeBoxTypeProvider>();
    const config = { rateLimit: 'notification-unsubscribe', auth: 'public' } as const;

    router.post(
      '/api/v1/notifications/unsubscribe',
      {
        config,
        schema: {
          querystring: unsubscribeQuerySchema,
          response: { 200: unsubscribeResponseSchema },
        },
      },
      unsubscribeHandler,
    );

    router.get(
      '/api/v1/notifications/unsubscribe',
      { config, schema: { querystring: unsubscribeQuerySchema } },
      unsubscribePageHandler,
    );
  });
}

function registerUserEventForwarding(app: FastifyInstance): void {
  if (!app.hasDecorator('realtime')) {
    return;
  }

  if (app.config.kafka.brokers.length === 0) {
    app.log.warn('KAFKA_BROKERS is not set: live notifications on user.self are off');
    return;
  }

  const forward = createUserEventForwarder({
    publish: (key, event, payload) => app.realtime.publish(key, event, payload),
    log: app.log,
  });

  const consumer = new UserEventsConsumer({
    config: app.config.kafka,
    log: app.log,
    onMessage: (value) => app.metrics.userEvents.inc({ result: forward(value) }),
  });

  app.addHook('onReady', async () => consumer.start());
  app.addHook('onClose', async () => consumer.stop());
}
