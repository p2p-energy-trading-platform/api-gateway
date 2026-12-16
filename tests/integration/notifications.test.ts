import { create } from '@bufbuild/protobuf';
import { timestampDate, timestampFromDate } from '@bufbuild/protobuf/wkt';
import { Code, ConnectError } from '@connectrpc/connect';
import {
  ListNotificationsResponseSchema,
  type ListNotificationsRequest,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import { afterEach, describe, expect, it } from 'vitest';

import {
  NOTIFICATION_USER_ID,
  startNotificationGateway,
  type NotificationGateway,
} from '../helpers/notification-gateway.js';

const ID = '1f2e3d4c-5b6a-4978-8a1b-2c3d4e5f6a7b';
const OCCURRED_AT = '2026-12-14T08:30:00.000Z';
const READ_AT = '2026-12-14T09:00:00.000Z';

function notification(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    type: 'trade.sold',
    category: 'trading',
    title: 'Energy sold',
    body: 'You sold 4 kWh',
    actionUrl: '/trades/t-1',
    data: { tradeId: 't-1', quantityWh: 4000 },
    occurredAt: timestampFromDate(new Date(OCCURRED_AT)),
    ...overrides,
  };
}

describe('notification routes', () => {
  let gateway: NotificationGateway | undefined;

  afterEach(async () => {
    await gateway?.close();
    gateway = undefined;
  });

  async function request(
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    payload?: Record<string, unknown>,
  ) {
    return gateway!.app.inject({
      method,
      url,
      headers: await gateway!.auth(),
      ...(payload ? { payload } : {}),
    });
  }

  describe('GET /api/v1/notifications', () => {
    it('lists the caller’s notifications with the filters and cursor', async () => {
      let received: ListNotificationsRequest | undefined;
      let caller: string | null = null;
      gateway = await startNotificationGateway({
        listNotifications: async (req, ctx) => {
          received = req;
          caller = ctx.requestHeader.get('x-gridx-user-id');
          return create(ListNotificationsResponseSchema, {
            notifications: [
              notification(),
              notification({ actionUrl: '', readAt: timestampFromDate(new Date(READ_AT)) }),
            ],
            nextCursor: 'next-page',
          });
        },
      });

      const response = await request(
        'GET',
        '/api/v1/notifications?limit=10&cursor=abc&unreadOnly=true&category=trading',
      );

      expect(response.statusCode).toBe(200);
      expect(caller).toBe(NOTIFICATION_USER_ID);
      expect(received).toMatchObject({
        limit: 10,
        cursor: 'abc',
        unreadOnly: true,
        category: 'trading',
      });
      expect(response.json()).toEqual({
        notifications: [
          {
            id: ID,
            type: 'trade.sold',
            category: 'trading',
            title: 'Energy sold',
            body: 'You sold 4 kWh',
            actionUrl: '/trades/t-1',
            data: { tradeId: 't-1', quantityWh: 4000 },
            occurredAt: OCCURRED_AT,
          },
          {
            id: ID,
            type: 'trade.sold',
            category: 'trading',
            title: 'Energy sold',
            body: 'You sold 4 kWh',
            data: { tradeId: 't-1', quantityWh: 4000 },
            occurredAt: OCCURRED_AT,
            readAt: READ_AT,
          },
        ],
        nextCursor: 'next-page',
      });
    });

    it('uses the service defaults and leaves out nextCursor on the last page', async () => {
      let received: ListNotificationsRequest | undefined;
      gateway = await startNotificationGateway({
        listNotifications: async (req) => {
          received = req;
          return create(ListNotificationsResponseSchema, {});
        },
      });

      const response = await request('GET', '/api/v1/notifications');

      expect(response.json()).toEqual({ notifications: [] });
      expect(received).toMatchObject({ limit: 0, cursor: '', unreadOnly: false, category: '' });
    });

    it.each([
      ['a limit over 50', 'limit=51'],
      ['an unknown parameter', 'userId=someone-else'],
      ['a bad category', 'category=DROP%20TABLE'],
    ])('rejects %s', async (_name, query) => {
      gateway = await startNotificationGateway({});

      const response = await request('GET', `/api/v1/notifications?${query}`);

      expect(response.statusCode).toBe(400);
    });

    it('returns 400 for a cursor the service rejects', async () => {
      gateway = await startNotificationGateway({
        listNotifications: async () => {
          throw new ConnectError('Invalid cursor', Code.InvalidArgument);
        },
      });

      const response = await request('GET', '/api/v1/notifications?cursor=nope');

      expect(response.statusCode).toBe(400);
    });
  });

  describe('GET /api/v1/notifications/unread-count', () => {
    it('returns the unread count', async () => {
      gateway = await startNotificationGateway({ getUnreadCount: async () => ({ count: 7 }) });

      const response = await request('GET', '/api/v1/notifications/unread-count');

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ unreadCount: 7 });
    });
  });

  describe('POST /api/v1/notifications/read', () => {
    it('marks the ids read and returns the new unread count', async () => {
      let ids: string[] = [];
      gateway = await startNotificationGateway({
        markAsRead: async (req) => {
          ids = req.notificationIds;
          return { unreadCount: 2 };
        },
      });

      const response = await request('POST', '/api/v1/notifications/read', {
        notificationIds: [ID],
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ unreadCount: 2 });
      expect(ids).toEqual([ID]);
    });

    it.each([
      ['no ids', { notificationIds: [] }],
      ['more than 100 ids', { notificationIds: Array.from({ length: 101 }, () => ID) }],
      ['an id that is not a UUID', { notificationIds: ['1'] }],
      ['a user id', { notificationIds: [ID], userId: NOTIFICATION_USER_ID }],
    ])('rejects %s', async (_name, payload) => {
      gateway = await startNotificationGateway({});

      const response = await request('POST', '/api/v1/notifications/read', payload);

      expect(response.statusCode).toBe(400);
    });

    it('returns 404 for a notification that is not the caller’s', async () => {
      gateway = await startNotificationGateway({
        markAsRead: async () => {
          throw new ConnectError('Notification not found', Code.NotFound);
        },
      });

      const response = await request('POST', '/api/v1/notifications/read', {
        notificationIds: [ID],
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('POST /api/v1/notifications/read-all', () => {
    it('marks everything up to upTo as read', async () => {
      let upTo: Date | undefined;
      gateway = await startNotificationGateway({
        markAllAsRead: async (req) => {
          upTo = req.upTo && timestampDate(req.upTo);
          return { unreadCount: 0 };
        },
      });

      const response = await request('POST', '/api/v1/notifications/read-all', {
        upTo: OCCURRED_AT,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ unreadCount: 0 });
      expect(upTo?.toISOString()).toBe(OCCURRED_AT);
    });

    it('requires upTo', async () => {
      gateway = await startNotificationGateway({});

      const response = await request('POST', '/api/v1/notifications/read-all', {});

      expect(response.statusCode).toBe(400);
    });
  });

  describe('DELETE /api/v1/notifications/:id', () => {
    it('archives the notification', async () => {
      let archived = '';
      gateway = await startNotificationGateway({
        archiveNotification: async (req) => {
          archived = req.notificationId;
          return {};
        },
      });

      const response = await request('DELETE', `/api/v1/notifications/${ID}`);

      expect(response.statusCode).toBe(204);
      expect(response.body).toBe('');
      expect(archived).toBe(ID);
    });

    it('returns 404 for a notification that is not the caller’s', async () => {
      gateway = await startNotificationGateway({
        archiveNotification: async () => {
          throw new ConnectError('Notification not found', Code.NotFound);
        },
      });

      const response = await request('DELETE', `/api/v1/notifications/${ID}`);

      expect(response.statusCode).toBe(404);
    });

    it('rejects an id that is not a UUID', async () => {
      gateway = await startNotificationGateway({});

      const response = await request('DELETE', '/api/v1/notifications/1');

      expect(response.statusCode).toBe(400);
    });
  });

  describe('login', () => {
    it.each([
      ['GET', '/api/v1/notifications', undefined],
      ['GET', '/api/v1/notifications/unread-count', undefined],
      ['POST', '/api/v1/notifications/read', { notificationIds: [ID] }],
      ['POST', '/api/v1/notifications/read-all', { upTo: OCCURRED_AT }],
      ['DELETE', `/api/v1/notifications/${ID}`, undefined],
    ] as const)('%s %s requires an access token', async (method, url, payload) => {
      let calls = 0;
      const count = async () => {
        calls += 1;
        return {};
      };
      gateway = await startNotificationGateway({
        listNotifications: count,
        getUnreadCount: count,
        markAsRead: count,
        markAllAsRead: count,
        archiveNotification: count,
      });

      const response = await gateway.app.inject({
        method,
        url,
        ...(payload ? { payload } : {}),
      });

      expect(response.statusCode).toBe(401);
      expect(calls).toBe(0);
    });
  });

  it('maps an unavailable notification service to 503', async () => {
    gateway = await startNotificationGateway({
      getUnreadCount: async () => {
        throw new ConnectError('connection refused', Code.Unavailable);
      },
    });

    const response = await request('GET', '/api/v1/notifications/unread-count');

    expect(response.statusCode).toBe(503);
  });
});
