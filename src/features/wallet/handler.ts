import type { FastifyReply, FastifyRequest } from 'fastify';

import { AppError } from '../../errors/app-error.js';
import { grpcDeadlinesMs } from '../../transport/grpc/deadlines.js';
import {
  mapDeposit,
  mapGetWalletResponse,
  mapListTransactionsResponse,
  mapListWithdrawalsResponse,
  mapWithdrawal,
  toBillingTransactionType,
} from './mapper.js';
import type {
  CreateDepositBody,
  DepositParams,
  DepositResponse,
  IdempotencyHeaders,
  ListTransactionsQuery,
  ListTransactionsResponse,
  ListWithdrawalsQuery,
  ListWithdrawalsResponse,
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

export async function createDepositHandler(
  request: FastifyRequest<{ Body: CreateDepositBody; Headers: IdempotencyHeaders }>,
  reply: FastifyReply,
): Promise<DepositResponse> {
  // Stripe only ever sends users back to the trusted frontend, never a client-chosen URL.
  const returnBaseUrl = request.server.config.wallet.depositReturnBaseUrl;
  if (returnBaseUrl === undefined) {
    request.log.error('Deposits need FRONTEND_BASE_URL or CORS_ORIGINS for the Stripe return URL');
    throw new AppError('INTERNAL_ERROR');
  }

  const result = await request.server.grpcClients.wallet.createDepositIntent(
    {
      idempotencyKey: request.headers['idempotency-key'],
      amount: BigInt(request.body.amount),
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
