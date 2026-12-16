import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { Code, ConnectError } from '@connectrpc/connect';
import {
  CreateCardSetupSessionResponseSchema,
  CreateDepositIntentResponseSchema,
  DepositStatus,
  ListPaymentMethodsResponseSchema,
  RemovePaymentMethodResponseSchema,
  SetDefaultPaymentMethodResponseSchema,
  type CreateCardSetupSessionRequest,
  type CreateDepositIntentRequest,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/billing/v1/wallet_pb';
import { afterEach, describe, expect, it } from 'vitest';

import {
  FRONTEND_URL,
  startWalletGateway,
  WALLET_USER_ID,
  type WalletGateway,
} from '../helpers/wallet-gateway.js';

const CARD_ID = 'pm_1QabcDEF234ghi';
const SETUP_URL = 'https://checkout.stripe.com/c/pay/cs_test_setup';

describe('wallet payment method routes', () => {
  let gateway: WalletGateway | undefined;

  afterEach(async () => {
    await gateway?.close();
    gateway = undefined;
  });

  describe('GET /api/v1/wallet/payment-methods', () => {
    it("lists the caller's saved cards", async () => {
      let caller: string | null = null;
      gateway = await startWalletGateway({
        listPaymentMethods: async (_req, ctx) => {
          caller = ctx.requestHeader.get('x-gridx-user-id');
          return create(ListPaymentMethodsResponseSchema, {
            paymentMethods: [
              {
                paymentMethodId: CARD_ID,
                brand: 'visa',
                last4: '4242',
                expMonth: 12,
                expYear: 2030,
                isDefault: true,
              },
              {
                paymentMethodId: 'pm_2',
                brand: 'mastercard',
                last4: '4444',
                expMonth: 1,
                expYear: 2029,
              },
            ],
          });
        },
      });

      const response = await gateway.app.inject({
        method: 'GET',
        url: '/api/v1/wallet/payment-methods',
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        paymentMethods: [
          {
            id: CARD_ID,
            brand: 'visa',
            last4: '4242',
            expMonth: 12,
            expYear: 2030,
            isDefault: true,
          },
          {
            id: 'pm_2',
            brand: 'mastercard',
            last4: '4444',
            expMonth: 1,
            expYear: 2029,
            isDefault: false,
          },
        ],
      });
      expect(caller).toBe(WALLET_USER_ID);
    });

    it('returns an empty list when no card is saved', async () => {
      gateway = await startWalletGateway({
        listPaymentMethods: async () => create(ListPaymentMethodsResponseSchema, {}),
      });

      const response = await gateway.app.inject({
        method: 'GET',
        url: '/api/v1/wallet/payment-methods',
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ paymentMethods: [] });
    });

    it('requires an access token', async () => {
      gateway = await startWalletGateway({});

      const response = await gateway.app.inject({
        method: 'GET',
        url: '/api/v1/wallet/payment-methods',
      });

      expect(response.statusCode).toBe(401);
    });

    it('reports billing being unavailable', async () => {
      gateway = await startWalletGateway({
        listPaymentMethods: async () => {
          throw new ConnectError('stripe down', Code.Unavailable);
        },
      });

      const response = await gateway.app.inject({
        method: 'GET',
        url: '/api/v1/wallet/payment-methods',
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(503);
    });
  });

  describe('POST /api/v1/wallet/payment-methods/setup-session', () => {
    it('returns the Stripe page for adding a card, which returns to the trusted frontend', async () => {
      let received: CreateCardSetupSessionRequest | undefined;
      gateway = await startWalletGateway({
        createCardSetupSession: async (req) => {
          received = req;
          return create(CreateCardSetupSessionResponseSchema, { checkoutUrl: SETUP_URL });
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/payment-methods/setup-session',
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ checkoutUrl: SETUP_URL });
      expect(received?.successUrl).toBe(`${FRONTEND_URL}/wallet?card=added`);
      expect(received?.cancelUrl).toBe(`${FRONTEND_URL}/wallet?card=cancelled`);
    });

    it('ignores a client-chosen return URL', async () => {
      let received: CreateCardSetupSessionRequest | undefined;
      gateway = await startWalletGateway({
        createCardSetupSession: async (req) => {
          received = req;
          return create(CreateCardSetupSessionResponseSchema, { checkoutUrl: SETUP_URL });
        },
      });

      await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/payment-methods/setup-session',
        headers: await gateway.auth(),
        payload: { successUrl: 'https://evil.example/steal' },
      });

      expect(received?.successUrl).toBe(`${FRONTEND_URL}/wallet?card=added`);
    });

    it('fails clearly when no frontend URL is configured for Stripe to return to', async () => {
      let calls = 0;
      gateway = await startWalletGateway(
        {
          createCardSetupSession: async () => {
            calls += 1;
            return create(CreateCardSetupSessionResponseSchema, { checkoutUrl: SETUP_URL });
          },
        },
        { depositReturnBaseUrl: undefined },
      );

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/payment-methods/setup-session',
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(500);
      expect(calls).toBe(0);
    });
  });

  describe('DELETE /api/v1/wallet/payment-methods/:paymentMethodId', () => {
    it('removes the card', async () => {
      let receivedId = '';
      gateway = await startWalletGateway({
        removePaymentMethod: async (req) => {
          receivedId = req.paymentMethodId;
          return create(RemovePaymentMethodResponseSchema, {});
        },
      });

      const response = await gateway.app.inject({
        method: 'DELETE',
        url: `/api/v1/wallet/payment-methods/${CARD_ID}`,
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(204);
      expect(response.body).toBe('');
      expect(receivedId).toBe(CARD_ID);
    });

    it("returns 404 for someone else's card", async () => {
      gateway = await startWalletGateway({
        removePaymentMethod: async () => {
          throw new ConnectError('payment method not found', Code.NotFound);
        },
      });

      const response = await gateway.app.inject({
        method: 'DELETE',
        url: `/api/v1/wallet/payment-methods/${CARD_ID}`,
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(404);
    });

    it('rejects an id that is not a Stripe card id', async () => {
      let calls = 0;
      gateway = await startWalletGateway({
        removePaymentMethod: async () => {
          calls += 1;
          return create(RemovePaymentMethodResponseSchema, {});
        },
      });

      const response = await gateway.app.inject({
        method: 'DELETE',
        url: '/api/v1/wallet/payment-methods/cus_123',
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(400);
      expect(calls).toBe(0);
    });
  });

  describe('PUT /api/v1/wallet/payment-methods/:paymentMethodId/default', () => {
    it('makes the card the default', async () => {
      let receivedId = '';
      gateway = await startWalletGateway({
        setDefaultPaymentMethod: async (req) => {
          receivedId = req.paymentMethodId;
          return create(SetDefaultPaymentMethodResponseSchema, {});
        },
      });

      const response = await gateway.app.inject({
        method: 'PUT',
        url: `/api/v1/wallet/payment-methods/${CARD_ID}/default`,
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(204);
      expect(receivedId).toBe(CARD_ID);
    });

    it("returns 404 for someone else's card", async () => {
      gateway = await startWalletGateway({
        setDefaultPaymentMethod: async () => {
          throw new ConnectError('payment method not found', Code.NotFound);
        },
      });

      const response = await gateway.app.inject({
        method: 'PUT',
        url: `/api/v1/wallet/payment-methods/${CARD_ID}/default`,
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe('POST /api/v1/wallet/deposits with a saved card', () => {
    function pendingDeposit(checkoutUrl = '') {
      return create(CreateDepositIntentResponseSchema, {
        deposit: {
          depositId: '7d0f5c3a-1b2e-4c5d-8e9f-0a1b2c3d4e5f',
          status: DepositStatus.PENDING,
          checkoutUrl,
          amount: 100_000n,
          chargeCurrency: 'lkr',
          chargeAmount: 100_000n,
          createdAt: timestampFromDate(new Date('2026-12-06T10:00:00.000Z')),
        },
      });
    }

    it('passes the card to billing, which charges it at once', async () => {
      let received: CreateDepositIntentRequest | undefined;
      gateway = await startWalletGateway({
        createDepositIntent: async (req) => {
          received = req;
          return pendingDeposit();
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { ...(await gateway.auth()), 'idempotency-key': 'deposit-key-0002' },
        payload: { amount: 100_000, paymentMethodId: CARD_ID },
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).not.toHaveProperty('checkoutUrl');
      expect(received?.paymentMethodId).toBe(CARD_ID);
      // A bank's 3-D Secure page sends the user back here.
      expect(received?.successUrl).toBe(`${FRONTEND_URL}/wallet?deposit=success`);
    });

    it('sends no card when none is chosen', async () => {
      let received: CreateDepositIntentRequest | undefined;
      gateway = await startWalletGateway({
        createDepositIntent: async (req) => {
          received = req;
          return pendingDeposit('https://checkout.stripe.com/c/pay/cs_test_1');
        },
      });

      await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { ...(await gateway.auth()), 'idempotency-key': 'deposit-key-0003' },
        payload: { amount: 100_000 },
      });

      expect(received?.paymentMethodId).toBe('');
    });

    it('passes on a declined card as a client error with the bank message', async () => {
      gateway = await startWalletGateway({
        createDepositIntent: async () => {
          throw new ConnectError(
            'payment declined: Your card was declined.',
            Code.FailedPrecondition,
          );
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { ...(await gateway.auth()), 'idempotency-key': 'deposit-key-0004' },
        payload: { amount: 100_000, paymentMethodId: CARD_ID },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.message).toContain('Your card was declined');
    });

    it('rejects a card id that is not a Stripe card id', async () => {
      let calls = 0;
      gateway = await startWalletGateway({
        createDepositIntent: async () => {
          calls += 1;
          return pendingDeposit();
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/deposits',
        headers: { ...(await gateway.auth()), 'idempotency-key': 'deposit-key-0005' },
        payload: { amount: 100_000, paymentMethodId: 'not a card' },
      });

      expect(response.statusCode).toBe(400);
      expect(calls).toBe(0);
    });
  });
});
