import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { Code, ConnectError } from '@connectrpc/connect';
import {
  CreateDepositIntentResponseSchema,
  DepositStatus,
  GetDepositResponseSchema,
  type CreateDepositIntentRequest,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/billing/v1/wallet_pb';
import { afterEach, describe, expect, it } from 'vitest';

import {
  FRONTEND_URL,
  startWalletGateway,
  WALLET_USER_ID,
  type WalletGateway,
} from '../helpers/wallet-gateway.js';

const DEPOSIT_ID = '7d0f5c3a-1b2e-4c5d-8e9f-0a1b2c3d4e5f';
const EXPIRES_AT = '2026-11-29T10:30:00.000Z';
const CREATED_AT = '2026-11-29T10:00:00.000Z';
const KEY = 'deposit-key-0001';

function deposit(
  status = DepositStatus.PENDING,
  checkoutUrl = 'https://checkout.stripe.com/c/pay/cs_test_1',
) {
  return {
    depositId: DEPOSIT_ID,
    status,
    checkoutUrl,
    amount: 100_000n,
    chargeCurrency: 'lkr',
    chargeAmount: 100_000n,
    expiresAt: timestampFromDate(new Date(EXPIRES_AT)),
    createdAt: timestampFromDate(new Date(CREATED_AT)),
  };
}

describe('wallet deposit routes', () => {
  let gateway: WalletGateway | undefined;

  afterEach(async () => {
    await gateway?.close();
    gateway = undefined;
  });

  describe('POST /api/v1/wallet/deposits', () => {
    it('creates a deposit and returns the Stripe Checkout link', async () => {
      let received: CreateDepositIntentRequest | undefined;
      let caller: string | null = null;
      gateway = await startWalletGateway({
        createDepositIntent: async (req, ctx) => {
          received = req;
          caller = ctx.requestHeader.get('x-gridx-user-id');
          return create(CreateDepositIntentResponseSchema, { deposit: deposit() });
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { ...(await gateway.auth()), 'idempotency-key': KEY },
        payload: { amount: 100_000 },
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({
        depositId: DEPOSIT_ID,
        status: 'pending',
        amount: 100_000,
        chargeCurrency: 'lkr',
        chargeAmount: 100_000,
        expiresAt: EXPIRES_AT,
        createdAt: CREATED_AT,
        checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_1',
      });
      expect(caller).toBe(WALLET_USER_ID);
      expect(received?.amount).toBe(100_000n);
      expect(received?.idempotencyKey).toBe(KEY);
    });

    // A client must never choose where Stripe sends the user back to.
    it('sends Stripe back to the trusted frontend, not a client-chosen URL', async () => {
      let received: CreateDepositIntentRequest | undefined;
      gateway = await startWalletGateway({
        createDepositIntent: async (req) => {
          received = req;
          return create(CreateDepositIntentResponseSchema, { deposit: deposit() });
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { ...(await gateway.auth()), 'idempotency-key': KEY },
        payload: { amount: 100_000, successUrl: 'https://evil.example/steal' },
      });

      expect(response.statusCode).toBe(400);
      expect(received).toBeUndefined();

      const ok = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { ...(await gateway.auth()), 'idempotency-key': KEY },
        payload: { amount: 100_000 },
      });
      expect(ok.statusCode).toBe(201);
      expect(received?.successUrl).toBe(`${FRONTEND_URL}/wallet?deposit=success`);
      expect(received?.cancelUrl).toBe(`${FRONTEND_URL}/wallet?deposit=cancelled`);
    });

    it.each([
      ['no idempotency key', {}, { amount: 100_000 }],
      ['an idempotency key that is too short', { 'idempotency-key': 'abc' }, { amount: 100_000 }],
      ['a zero amount', { 'idempotency-key': KEY }, { amount: 0 }],
      ['a fractional amount', { 'idempotency-key': KEY }, { amount: 10.5 }],
      ['no amount', { 'idempotency-key': KEY }, {}],
    ])('rejects %s without calling billing', async (_name, headers, payload) => {
      let calls = 0;
      gateway = await startWalletGateway({
        createDepositIntent: async () => {
          calls += 1;
          return create(CreateDepositIntentResponseSchema, { deposit: deposit() });
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { ...(await gateway.auth()), ...headers },
        payload,
      });

      expect(response.statusCode).toBe(400);
      expect(calls).toBe(0);
    });

    it('requires an access token', async () => {
      gateway = await startWalletGateway({});

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { 'idempotency-key': KEY },
        payload: { amount: 100_000 },
      });

      expect(response.statusCode).toBe(401);
    });

    it('passes on billing rejecting the amount', async () => {
      gateway = await startWalletGateway({
        createDepositIntent: async () => {
          throw new ConnectError('minimum deposit is 1000', Code.InvalidArgument);
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { ...(await gateway.auth()), 'idempotency-key': KEY },
        payload: { amount: 1 },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.message).toContain('minimum deposit');
    });

    it('fails clearly when no frontend URL is configured for Stripe to return to', async () => {
      let calls = 0;
      gateway = await startWalletGateway(
        {
          createDepositIntent: async () => {
            calls += 1;
            return create(CreateDepositIntentResponseSchema, { deposit: deposit() });
          },
        },
        { depositReturnBaseUrl: undefined },
      );

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { ...(await gateway.auth()), 'idempotency-key': KEY },
        payload: { amount: 100_000 },
      });

      expect(response.statusCode).toBe(500);
      expect(calls).toBe(0);
    });
  });

  describe('GET /api/v1/wallet/deposits/:depositId', () => {
    it("returns the caller's deposit", async () => {
      let receivedId = '';
      gateway = await startWalletGateway({
        getDeposit: async (req) => {
          receivedId = req.depositId;
          return create(GetDepositResponseSchema, {
            deposit: deposit(DepositStatus.COMPLETED, ''),
          });
        },
      });

      const response = await gateway.app.inject({
        method: 'GET',
        url: `/api/v1/wallet/deposits/${DEPOSIT_ID}`,
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        depositId: DEPOSIT_ID,
        status: 'completed',
        amount: 100_000,
      });
      expect(response.json()).not.toHaveProperty('checkoutUrl');
      expect(receivedId).toBe(DEPOSIT_ID);
    });

    it('rejects an id that is not a UUID', async () => {
      gateway = await startWalletGateway({});

      const response = await gateway.app.inject({
        method: 'GET',
        url: '/api/v1/wallet/deposits/not-a-uuid',
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(400);
    });

    it("returns 404 for someone else's deposit", async () => {
      gateway = await startWalletGateway({
        getDeposit: async () => {
          throw new ConnectError('deposit not found', Code.NotFound);
        },
      });

      const response = await gateway.app.inject({
        method: 'GET',
        url: `/api/v1/wallet/deposits/${DEPOSIT_ID}`,
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(404);
    });
  });
});
