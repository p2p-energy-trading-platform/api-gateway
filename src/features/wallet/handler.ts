import type { FastifyReply, FastifyRequest } from 'fastify';

import { AppError } from '../../errors/app-error.js';
import { grpcDeadlinesMs } from '../../transport/grpc/deadlines.js';
import {
  mapDeposit,
  mapGetWalletResponse,
  mapListPaymentMethodsResponse,
  mapListTransactionsResponse,
  mapListWithdrawalsResponse,
  mapWithdrawal,
  toBillingTransactionType,
} from './mapper.js';
import type {
  CardSetupSessionResponse,
  CreateDepositBody,
  DepositParams,
  DepositResponse,
  IdempotencyHeaders,
  ListPaymentMethodsResponse,
  ListTransactionsQuery,
  ListTransactionsResponse,
  ListWithdrawalsQuery,
  ListWithdrawalsResponse,
  PaymentMethodParams,
  RequestWithdrawalBody,
  StripeWebhookHeaders,
  WalletResponse,
  WithdrawalParams,
  WithdrawalResponse,
} from './schemas.js';

export async function getWalletHandler(request: FastifyRequest): Promise<WalletResponse> {
  const result = await request.server.grpcClients.wallet.getWallet(grpcDeadlinesMs.walletGetWallet);

  return mapGetWalletResponse(result);
}

// Stripe only ever sends users back to the trusted frontend, never a client-chosen URL.
function stripeReturnBaseUrl(request: FastifyRequest): string {
  const returnBaseUrl = request.server.config.wallet.depositReturnBaseUrl;
  if (returnBaseUrl === undefined) {
    request.log.error('Stripe pages need FRONTEND_BASE_URL or CORS_ORIGINS to return to');
    throw new AppError('INTERNAL_ERROR');
  }
  return returnBaseUrl;
}

export async function createDepositHandler(
  request: FastifyRequest<{ Body: CreateDepositBody; Headers: IdempotencyHeaders }>,
  reply: FastifyReply,
): Promise<DepositResponse> {
  const returnBaseUrl = stripeReturnBaseUrl(request);

  // With a saved card, a bank's 3-D Secure page also returns to successUrl.
  const result = await request.server.grpcClients.wallet.createDepositIntent(
    {
      idempotencyKey: request.headers['idempotency-key'],
      amount: BigInt(request.body.amount),
      paymentMethodId: request.body.paymentMethodId ?? '',
      successUrl: `${returnBaseUrl}/wallet?deposit=success`,
      cancelUrl: `${returnBaseUrl}/wallet?deposit=cancelled`,
    },
    grpcDeadlinesMs.walletCreateDeposit,
  );

  reply.code(201);
  return mapDeposit(result.deposit);
}

export async function getDepositHandler(
  request: FastifyRequest<{ Params: DepositParams }>,
): Promise<DepositResponse> {
  const result = await request.server.grpcClients.wallet.getDeposit(
    { depositId: request.params.depositId },
    grpcDeadlinesMs.walletGetDeposit,
  );

  return mapDeposit(result.deposit);
}

export async function requestWithdrawalHandler(
  request: FastifyRequest<{ Body: RequestWithdrawalBody; Headers: IdempotencyHeaders }>,
  reply: FastifyReply,
): Promise<WithdrawalResponse> {
  const result = await request.server.grpcClients.wallet.requestWithdrawal(
    {
      idempotencyKey: request.headers['idempotency-key'],
      amount: BigInt(request.body.amount),
      destinationJson: new TextEncoder().encode(JSON.stringify(request.body.destination)),
    },
    grpcDeadlinesMs.walletRequestWithdrawal,
  );

  reply.code(201);
  return mapWithdrawal(result.withdrawal);
}

export async function listWithdrawalsHandler(
  request: FastifyRequest<{ Querystring: ListWithdrawalsQuery }>,
): Promise<ListWithdrawalsResponse> {
  const result = await request.server.grpcClients.wallet.listWithdrawals(
    { pageSize: request.query.limit ?? 20 },
    grpcDeadlinesMs.walletListWithdrawals,
  );

  return mapListWithdrawalsResponse(result);
}

export async function listTransactionsHandler(
  request: FastifyRequest<{ Querystring: ListTransactionsQuery }>,
): Promise<ListTransactionsResponse> {
  const { limit, cursor, type } = request.query;
  const result = await request.server.grpcClients.wallet.listTransactions(
    { pageSize: limit, pageToken: cursor ?? '', type: toBillingTransactionType(type) },
    grpcDeadlinesMs.walletListTransactions,
  );

  return mapListTransactionsResponse(result);
}

export async function cancelWithdrawalHandler(
  request: FastifyRequest<{ Params: WithdrawalParams }>,
): Promise<WithdrawalResponse> {
  const result = await request.server.grpcClients.wallet.cancelWithdrawal(
    { withdrawalId: request.params.withdrawalId },
    grpcDeadlinesMs.walletCancelWithdrawal,
  );

  return mapWithdrawal(result.withdrawal);
}

export async function listPaymentMethodsHandler(
  request: FastifyRequest,
): Promise<ListPaymentMethodsResponse> {
  const result = await request.server.grpcClients.wallet.listPaymentMethods(
    grpcDeadlinesMs.walletListPaymentMethods,
  );

  return mapListPaymentMethodsResponse(result);
}

export async function createCardSetupSessionHandler(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<CardSetupSessionResponse> {
  const returnBaseUrl = stripeReturnBaseUrl(request);

  const result = await request.server.grpcClients.wallet.createCardSetupSession(
    {
      successUrl: `${returnBaseUrl}/wallet?card=added`,
      cancelUrl: `${returnBaseUrl}/wallet?card=cancelled`,
    },
    grpcDeadlinesMs.walletCreateCardSetupSession,
  );

  reply.code(201);
  return { checkoutUrl: result.checkoutUrl };
}

export async function removePaymentMethodHandler(
  request: FastifyRequest<{ Params: PaymentMethodParams }>,
  reply: FastifyReply,
): Promise<void> {
  await request.server.grpcClients.wallet.removePaymentMethod(
    { paymentMethodId: request.params.paymentMethodId },
    grpcDeadlinesMs.walletRemovePaymentMethod,
  );

  reply.code(204);
}

export async function setDefaultPaymentMethodHandler(
  request: FastifyRequest<{ Params: PaymentMethodParams }>,
  reply: FastifyReply,
): Promise<void> {
  await request.server.grpcClients.wallet.setDefaultPaymentMethod(
    { paymentMethodId: request.params.paymentMethodId },
    grpcDeadlinesMs.walletSetDefaultPaymentMethod,
  );

  reply.code(204);
}

// Billing verifies the signature against these exact bytes, so the body is passed on unparsed.
export async function stripeWebhookHandler(
  request: FastifyRequest<{ Body: Buffer; Headers: StripeWebhookHeaders }>,
): Promise<{ received: true }> {
  await request.server.grpcClients.wallet.confirmDeposit(
    {
      rawBody: new Uint8Array(request.body),
      headers: { 'Stripe-Signature': request.headers['stripe-signature'] },
    },
    grpcDeadlinesMs.walletConfirmDeposit,
  );

  return { received: true };
}
