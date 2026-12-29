import { create } from '@bufbuild/protobuf';
import { Code, ConnectError } from '@connectrpc/connect';
import {
  Channel,
  GetPreferencesResponseSchema,
  UpdatePreferencesResponseSchema,
  type UpdatePreferencesRequest,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import { afterEach, describe, expect, it } from 'vitest';

import {
  NOTIFICATION_USER_ID,
  startNotificationGateway,
  type NotificationGateway,
} from '../helpers/notification-gateway.js';

const URL = '/api/v1/notifications/preferences';

function grid(overrides: Record<string, unknown> = {}) {
  return {
    preferences: [
      { category: 'security', channel: Channel.EMAIL, enabled: true, locked: true },
      { category: 'trading', channel: Channel.EMAIL, enabled: false, locked: false },
      { category: 'trading', channel: Channel.PUSH, enabled: true, locked: false },
    ],
    locale: 'en',
    timeZone: 'Asia/Colombo',
    quietHoursFrom: '',
    quietHoursTo: '',
    ...overrides,
  };
}

const gridJson = {
  preferences: [
    { category: 'security', channel: 'email', enabled: true, locked: true },
    { category: 'trading', channel: 'email', enabled: false, locked: false },
    { category: 'trading', channel: 'push', enabled: true, locked: false },
  ],
  locale: 'en',
  timeZone: 'Asia/Colombo',
  quietHoursFrom: '',
  quietHoursTo: '',
};

describe('notification preference routes', () => {
  let gateway: NotificationGateway | undefined;

  afterEach(async () => {
    await gateway?.close();
    gateway = undefined;
  });

  async function request(method: 'GET' | 'PUT', payload?: Record<string, unknown>) {
    return gateway!.app.inject({
      method,
      url: URL,
      headers: await gateway!.auth(),
      ...(payload ? { payload } : {}),
    });
  }

  describe('GET /api/v1/notifications/preferences', () => {
    it('returns the caller’s preferences with channel names', async () => {
      let caller: string | null = null;
      gateway = await startNotificationGateway({
        getPreferences: async (_req, ctx) => {
          caller = ctx.requestHeader.get('x-gridx-user-id');
          return create(GetPreferencesResponseSchema, { preferences: grid() });
        },
      });

      const response = await request('GET');

      expect(response.statusCode).toBe(200);
      expect(caller).toBe(NOTIFICATION_USER_ID);
      expect(response.json()).toEqual(gridJson);
    });
  });

  describe('PUT /api/v1/notifications/preferences', () => {
    it('sends the changes and returns the new grid', async () => {
      let received: UpdatePreferencesRequest | undefined;
      let caller: string | null = null;
      gateway = await startNotificationGateway({
        updatePreferences: async (req, ctx) => {
          received = req;
          caller = ctx.requestHeader.get('x-gridx-user-id');
          return create(UpdatePreferencesResponseSchema, {
            preferences: grid({
              timeZone: 'Europe/London',
              quietHoursFrom: '22:00',
              quietHoursTo: '07:00',
            }),
          });
        },
      });

      const response = await request('PUT', {
        preferences: [{ category: 'trading', channel: 'email', enabled: true }],
        timeZone: 'Europe/London',
        quietHoursFrom: '22:00',
        quietHoursTo: '07:00',
      });

      expect(response.statusCode).toBe(200);
      expect(caller).toBe(NOTIFICATION_USER_ID);
      expect(received?.preferences).toMatchObject([
        { category: 'trading', channel: Channel.EMAIL, enabled: true },
      ]);
      expect(received).toMatchObject({
        timeZone: 'Europe/London',
        quietHoursFrom: '22:00',
        quietHoursTo: '07:00',
      });
      expect(response.json()).toMatchObject({ timeZone: 'Europe/London', quietHoursFrom: '22:00' });
    });

    it('leaves out the settings that were not sent and keeps empty quiet hours', async () => {
      let received: UpdatePreferencesRequest | undefined;
      gateway = await startNotificationGateway({
        updatePreferences: async (req) => {
          received = req;
          return create(UpdatePreferencesResponseSchema, { preferences: grid() });
        },
      });

      const response = await request('PUT', { quietHoursFrom: '', quietHoursTo: '' });

      expect(response.statusCode).toBe(200);
      expect(received?.preferences).toEqual([]);
      expect(received?.locale).toBeUndefined();
      expect(received?.timeZone).toBeUndefined();
      expect(received).toMatchObject({ quietHoursFrom: '', quietHoursTo: '' });
    });

    it.each([
      [
        'an unknown channel',
        { preferences: [{ category: 'trading', channel: 'sms', enabled: true }] },
      ],
      ['a missing enabled', { preferences: [{ category: 'trading', channel: 'push' }] }],
      ['a user id in the body', { userId: '11111111-1111-4111-8111-111111111111' }],
      [
        'an extra field in a preference',
        { preferences: [{ category: 'trading', channel: 'push', enabled: true, locked: false }] },
      ],
      [
        'too many preferences',
        {
          preferences: Array.from({ length: 16 }, () => ({
            category: 'trading',
            channel: 'push',
            enabled: true,
          })),
        },
      ],
    ])('rejects %s without calling the service', async (_name, payload) => {
      let calls = 0;
      gateway = await startNotificationGateway({
        updatePreferences: async () => {
          calls += 1;
          return {};
        },
      });

      const response = await request('PUT', payload);

      expect(response.statusCode).toBe(400);
      expect(calls).toBe(0);
    });

    it('returns 400 when the service rejects a value', async () => {
      gateway = await startNotificationGateway({
        updatePreferences: async () => {
          throw new ConnectError(
            'must be a time zone name, e.g. Asia/Colombo',
            Code.InvalidArgument,
          );
        },
      });

      const response = await request('PUT', { timeZone: 'Mars/Base' });

      expect(response.statusCode).toBe(400);
    });
  });

  it.each([
    ['GET', undefined],
    ['PUT', { timeZone: 'Asia/Colombo' }],
  ] as const)('%s requires an access token', async (method, payload) => {
    let calls = 0;
    const count = async () => {
      calls += 1;
      return {};
    };
    gateway = await startNotificationGateway({ getPreferences: count, updatePreferences: count });

    const response = await gateway.app.inject({
      method,
      url: URL,
      ...(payload ? { payload } : {}),
    });

    expect(response.statusCode).toBe(401);
    expect(calls).toBe(0);
  });

  it('maps an unavailable notification service to 503', async () => {
    gateway = await startNotificationGateway({
      getPreferences: async () => {
        throw new ConnectError('connection refused', Code.Unavailable);
      },
    });

    const response = await request('GET');

    expect(response.statusCode).toBe(503);
  });
});
