import * as http2 from 'node:http2';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';

import type { ServiceImpl } from '@connectrpc/connect';
import { connectNodeAdapter } from '@connectrpc/connect-node';
import { NotificationService } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import type { FastifyInstance } from 'fastify';

import { buildApp } from '../../src/app.js';
import {
  signAccessToken,
  startFakeJwks,
  TEST_AUDIENCE,
  TEST_ISSUER,
  type FakeJwks,
} from './fake-jwks.js';
import { testConfig } from './test-config.js';

export const NOTIFICATION_USER_ID = '6b2d9e14-8c3a-4f5b-a7e1-2d4c6b8a0f13';

export interface NotificationGateway {
  app: FastifyInstance;
  // An authorization header for NOTIFICATION_USER_ID.
  auth: () => Promise<{ authorization: string }>;
  close: () => Promise<void>;
}

/*
 * A real gRPC server on a random port that pretends to be notification-service. Methods that are
 * not implemented return UNIMPLEMENTED.
 */
async function startFakeNotificationService(
  implementation: Partial<ServiceImpl<typeof NotificationService>>,
) {
  const server = http2.createServer(
    connectNodeAdapter({ routes: (router) => router.service(NotificationService, implementation) }),
  );
  const sessions = new Set<http2.ServerHttp2Session>();

  server.on('session', (session) => {
    sessions.add(session);
    session.once('close', () => sessions.delete(session));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());

        for (const session of sessions) {
          session.destroy();
        }
      }),
  };
}

// The gateway wired to a fake notification service, with a real access token.
export async function startNotificationGateway(
  notifications: Partial<ServiceImpl<typeof NotificationService>>,
): Promise<NotificationGateway> {
  const jwks: FakeJwks = await startFakeJwks();
  const fake = await startFakeNotificationService(notifications);

  const app = await buildApp({
    config: {
      ...testConfig,
      auth: { ...testConfig.auth, issuer: TEST_ISSUER, audience: TEST_AUDIENCE, jwksUri: jwks.url },
      grpc: { ...testConfig.grpc, notificationServiceUrl: fake.url },
      // Fresh rate-limit keys for every test.
      rateLimit: { hashSecret: randomUUID() },
    },
    registerInfrastructure: true,
  });

  return {
    app,
    auth: async () => ({
      authorization: `Bearer ${await signAccessToken(jwks.key, { subject: NOTIFICATION_USER_ID })}`,
    }),
    close: async () => {
      await app.close();
      await fake.close();
      await jwks.close();
    },
  };
}
