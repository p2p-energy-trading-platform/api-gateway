import { Code, ConnectError } from '@connectrpc/connect';
import {
  Platform,
  type RegisterPushTokenRequest,
  type UnregisterPushTokenRequest,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import { afterEach, describe, expect, it } from 'vitest';

import {
  NOTIFICATION_USER_ID,
  startNotificationGateway,
  type NotificationGateway,
} from '../helpers/notification-gateway.js';

const INSTALLATION_ID = 'b6f1c2e0-4c1a-4f2e-9d3b-7a8e5c6d1f20';
const PUSH_TOKENS_URL = '/api/v1/devices/push-tokens';

const phone = {
  installationId: INSTALLATION_ID,
  expoToken: 'ExponentPushToken[xk3Pq9]',
  platform: 'ios',
  appVersion: '1.4.0',
  deviceName: "Aisha's iPhone",
};

describe('push token routes', () => {
  let gateway: NotificationGateway | undefined;

  afterEach(async () => {
    await gateway?.close();
    gateway = undefined;
  });

  async function request(method: 'POST' | 'DELETE', url: string, payload?: object) {
    return gateway!.app.inject({
      method,
      url,
      headers: await gateway!.auth(),
      ...(payload ? { payload } : {}),
    });
  }

  describe('POST /api/v1/devices/push-tokens', () => {
    it('registers the phone for the logged-in user', async () => {
      let received: RegisterPushTokenRequest | undefined;
      let caller: string | null = null;
      gateway = await startNotificationGateway({
        registerPushToken: async (req, ctx) => {
          received = req;
          caller = ctx.requestHeader.get('x-gridx-user-id');
          return {};
        },
      });

      const response = await request('POST', PUSH_TOKENS_URL, phone);

      expect(response.statusCode).toBe(204);
      expect(response.body).toBe('');
      expect(caller).toBe(NOTIFICATION_USER_ID);
      expect(received).toMatchObject({
        installationId: INSTALLATION_ID,
        expoToken: 'ExponentPushToken[xk3Pq9]',
        platform: Platform.IOS,
        appVersion: '1.4.0',
        deviceName: "Aisha's iPhone",
      });
    });

    it('sends empty strings when the optional fields are left out', async () => {
      let received: RegisterPushTokenRequest | undefined;
      gateway = await startNotificationGateway({
        registerPushToken: async (req) => {
          received = req;
          return {};
        },
      });

      const response = await request('POST', PUSH_TOKENS_URL, {
        installationId: INSTALLATION_ID,
        expoToken: 'ExpoPushToken[abc]',
        platform: 'android',
      });

      expect(response.statusCode).toBe(204);
      expect(received).toMatchObject({
        platform: Platform.ANDROID,
        appVersion: '',
        deviceName: '',
      });
    });

    it.each([
      ['a token that is not from Expo', { expoToken: 'fcm-123' }],
      ['an unknown platform', { platform: 'windows' }],
      ['an empty installation id', { installationId: '' }],
      ['an unknown field', { userId: NOTIFICATION_USER_ID }],
    ])('rejects %s without calling the service', async (_, overrides) => {
      let calls = 0;
      gateway = await startNotificationGateway({
        registerPushToken: async () => {
          calls += 1;
          return {};
        },
      });

      const response = await request('POST', PUSH_TOKENS_URL, { ...phone, ...overrides });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('VALIDATION_ERROR');
      expect(calls).toBe(0);
    });

    it('returns 400 when the service rejects the input', async () => {
      gateway = await startNotificationGateway({
        registerPushToken: async () => {
          throw new ConnectError('must be an Expo push token', Code.InvalidArgument);
        },
      });

      const response = await request('POST', PUSH_TOKENS_URL, phone);

      expect(response.statusCode).toBe(400);
    });

    it('maps an unavailable notification service to 503', async () => {
      gateway = await startNotificationGateway({
        registerPushToken: async () => {
          throw new ConnectError('connection refused', Code.Unavailable);
        },
      });

      const response = await request('POST', PUSH_TOKENS_URL, phone);

      expect(response.statusCode).toBe(503);
    });
  });

  describe('DELETE /api/v1/devices/push-tokens/:installationId', () => {
    it('unregisters the phone for the logged-in user', async () => {
      let received: UnregisterPushTokenRequest | undefined;
      let caller: string | null = null;
      gateway = await startNotificationGateway({
        unregisterPushToken: async (req, ctx) => {
          received = req;
          caller = ctx.requestHeader.get('x-gridx-user-id');
          return {};
        },
      });

      const response = await request('DELETE', `${PUSH_TOKENS_URL}/${INSTALLATION_ID}`);

      expect(response.statusCode).toBe(204);
      expect(caller).toBe(NOTIFICATION_USER_ID);
      expect(received).toMatchObject({ installationId: INSTALLATION_ID });
    });

    it('rejects an installation id with unsafe characters', async () => {
      let calls = 0;
      gateway = await startNotificationGateway({
        unregisterPushToken: async () => {
          calls += 1;
          return {};
        },
      });

      const response = await request('DELETE', `${PUSH_TOKENS_URL}/bad%20id%3B`);

      expect(response.statusCode).toBe(400);
      expect(calls).toBe(0);
    });
  });

  describe('login', () => {
    it.each([
      ['POST', PUSH_TOKENS_URL, phone],
      ['DELETE', `${PUSH_TOKENS_URL}/${INSTALLATION_ID}`, undefined],
    ] as const)('%s %s requires an access token', async (method, url, payload) => {
      let calls = 0;
      const count = async () => {
        calls += 1;
        return {};
      };
      gateway = await startNotificationGateway({
        registerPushToken: count,
        unregisterPushToken: count,
      });

      const response = await gateway.app.inject({ method, url, ...(payload ? { payload } : {}) });

      expect(response.statusCode).toBe(401);
      expect(calls).toBe(0);
    });
  });
});
