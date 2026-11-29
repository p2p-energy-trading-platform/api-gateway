import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import type { FastifyInstance } from 'fastify';

import {
  cancelWithdrawalHandler,
  createDepositHandler,
  getDepositHandler,
  getWalletHandler,
  listTransactionsHandler,
  listWithdrawalsHandler,
  requestWithdrawalHandler,
  stripeWebhookHandler,
} from './handler.js';
import {
  createDepositBodySchema,
  depositParamsSchema,
  depositResponseSchema,
  emptyQuerySchema,
  idempotencyHeadersSchema,
  listTransactionsQuerySchema,
  listTransactionsResponseSchema,
  listWithdrawalsQuerySchema,
  listWithdrawalsResponseSchema,
  requestWithdrawalBodySchema,
  stripeWebhookHeadersSchema,
  stripeWebhookResponseSchema,
  walletResponseSchema,
  withdrawalParamsSchema,
  withdrawalResponseSchema,
} from './schemas.js';

export async function registerWalletRoutes(app: FastifyInstance): Promise<void> {
  const router = app.withTypeProvider<TypeBoxTypeProvider>();

  router.get(
    '/api/v1/wallet',
    {
      config: { rateLimit: 'authenticated-read', auth: 'required' },
      schema: {
        querystring: emptyQuerySchema,
        response: { 200: walletResponseSchema },
      },
    },
    getWalletHandler,
  );

  router.get(
    '/api/v1/wallet/transactions',
    {
      config: { rateLimit: 'authenticated-read', auth: 'required' },
      schema: {
        querystring: listTransactionsQuerySchema,
        response: { 200: listTransactionsResponseSchema },
      },
    },
    listTransactionsHandler,
  );

  router.post(
    '/api/v1/wallet/deposits',
    {
      config: { rateLimit: 'wallet-write', auth: 'required' },
      schema: {
        headers: idempotencyHeadersSchema,
        body: createDepositBodySchema,
        response: { 201: depositResponseSchema },
      },
    },
    createDepositHandler,
  );

  router.get(
    '/api/v1/wallet/deposits/:depositId',
    {
      config: { rateLimit: 'authenticated-read', auth: 'required' },
      schema: {
        params: depositParamsSchema,
        querystring: emptyQuerySchema,
        response: { 200: depositResponseSchema },
      },
    },
    getDepositHandler,
  );

  router.post(
    '/api/v1/wallet/withdrawals',
    {
      config: { rateLimit: 'wallet-write', auth: 'required' },
      schema: {
        headers: idempotencyHeadersSchema,
        body: requestWithdrawalBodySchema,
        response: { 201: withdrawalResponseSchema },
      },
    },
    requestWithdrawalHandler,
  );

  router.get(
    '/api/v1/wallet/withdrawals',
    {
      config: { rateLimit: 'authenticated-read', auth: 'required' },
      schema: {
        querystring: listWithdrawalsQuerySchema,
        response: { 200: listWithdrawalsResponseSchema },
      },
    },
    listWithdrawalsHandler,
  );

  router.post(
    '/api/v1/wallet/withdrawals/:withdrawalId/cancel',
    {
      config: { rateLimit: 'wallet-write', auth: 'required' },
      schema: {
        params: withdrawalParamsSchema,
        response: { 200: withdrawalResponseSchema },
      },
    },
    cancelWithdrawalHandler,
  );

  // Stripe signs the exact request bytes, so this route keeps JSON as a raw Buffer. The
  // parser change is scoped to this plugin and does not affect any other route.
  await app.register(async (scope) => {
    scope.removeContentTypeParser('application/json');
    scope.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer' },
      (_request, body, done) => {
        done(null, body);
      },
    );

    scope.withTypeProvider<TypeBoxTypeProvider>().post(
      '/api/v1/billing/stripe/webhook',
      {
        config: { rateLimit: 'stripe-webhook', auth: 'public' },
        schema: {
          headers: stripeWebhookHeadersSchema,
          response: { 200: stripeWebhookResponseSchema },
        },
      },
      stripeWebhookHandler,
    );
  });
}
