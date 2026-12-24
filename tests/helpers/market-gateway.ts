import * as http2 from 'node:http2';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';

import type { ServiceImpl } from '@connectrpc/connect';
import { connectNodeAdapter } from '@connectrpc/connect-node';
import { MarketService } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/market/v1/market_pb';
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

export const MARKET_USER_ID = '6b2d9e14-8c3a-4f5b-a7e1-2d4c6b8a0f13';

export interface MarketGateway {
  app: FastifyInstance;
  // An authorization header for MARKET_USER_ID.
  auth: () => Promise<{ authorization: string }>;
  close: () => Promise<void>;
}

/*
 * A real gRPC server on a random port that pretends to be market-ticker-service. Methods that are
 * not implemented return UNIMPLEMENTED.
 */
async function startFakeMarketService(implementation: Partial<ServiceImpl<typeof MarketService>>) {
  const server = http2.createServer(
    connectNodeAdapter({ routes: (router) => router.service(MarketService, implementation) }),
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

// The gateway wired to a fake market service, with a real access token.
export async function startMarketGateway(
  markets: Partial<ServiceImpl<typeof MarketService>>,
  redisUrl = testConfig.redis.url,
): Promise<MarketGateway> {
  const jwks: FakeJwks = await startFakeJwks();
  const fake = await startFakeMarketService(markets);

  const app = await buildApp({
    config: {
      ...testConfig,
      redis: { ...testConfig.redis, url: redisUrl },
      auth: { ...testConfig.auth, issuer: TEST_ISSUER, audience: TEST_AUDIENCE, jwksUri: jwks.url },
      grpc: { ...testConfig.grpc, marketServiceUrl: fake.url },
      // Fresh rate-limit keys for every test.
      rateLimit: { hashSecret: randomUUID() },
    },
    registerInfrastructure: true,
  });

  return {
    app,
    auth: async () => ({
      authorization: `Bearer ${await signAccessToken(jwks.key, { subject: MARKET_USER_ID })}`,
    }),
    close: async () => {
      await app.close();
      await fake.close();
      await jwks.close();
    },
  };
}
