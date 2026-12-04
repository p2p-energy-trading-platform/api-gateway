import { randomUUID } from 'node:crypto';

import type { ServiceImpl } from '@connectrpc/connect';
import type { WalletService } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/billing/v1/wallet_pb';
import type { FastifyInstance } from 'fastify';

import { buildApp } from '../../src/app.js';
import type { AppConfig } from '../../src/config/types.js';
import { startFakeWalletService, type FakeWalletService } from './fake-wallet-service.js';
import {
  signAccessToken,
  startFakeJwks,
  TEST_AUDIENCE,
  TEST_ISSUER,
  type FakeJwks,
} from './fake-jwks.js';
import { testConfig } from './test-config.js';

export const WALLET_USER_ID = '3f1c8a52-6d0e-4f7a-9b21-5e8d7c6a4b10';
export const FRONTEND_URL = 'http://localhost:5173';

export interface WalletGateway {
  app: FastifyInstance;
  // An authorization header for WALLET_USER_ID.
  auth: () => Promise<{ authorization: string }>;
  close: () => Promise<void>;
}

/*
 * The gateway wired to a fake billing service, with a real access token for WALLET_USER_ID.
 */
export async function startWalletGateway(
  billing: Partial<ServiceImpl<typeof WalletService>>,
  wallet: AppConfig['wallet'] = { depositReturnBaseUrl: FRONTEND_URL },
): Promise<WalletGateway> {
  const jwks: FakeJwks = await startFakeJwks();
  const fake: FakeWalletService = await startFakeWalletService(billing);

  const app = await buildApp({
    config: {
      ...testConfig,
      auth: { ...testConfig.auth, issuer: TEST_ISSUER, audience: TEST_AUDIENCE, jwksUri: jwks.url },
      grpc: { ...testConfig.grpc, billingServiceUrl: fake.url },
      wallet,
      // Fresh rate-limit keys for every test.
      rateLimit: { hashSecret: randomUUID() },
    },
    registerInfrastructure: true,
  });

  return {
    app,
    auth: async () => ({
      authorization: `Bearer ${await signAccessToken(jwks.key, { subject: WALLET_USER_ID })}`,
    }),
    close: async () => {
      await app.close();
      await fake.close();
      await jwks.close();
    },
  };
}
