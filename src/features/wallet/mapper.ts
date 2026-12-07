import { timestampDate } from '@bufbuild/protobuf/wkt';
import {
  DepositStatus,
  TransactionStatus,
  WalletStatus,
  WithdrawalStatus,
  type DepositIntent as GrpcDeposit,
  type GetWalletResponse as GrpcGetWalletResponse,
  type ListTransactionsResponse as GrpcListTransactionsResponse,
  type ListPaymentMethodsResponse as GrpcListPaymentMethodsResponse,
  type ListWithdrawalsResponse as GrpcListWithdrawalsResponse,
  type TransactionItem as GrpcTransaction,
  type Withdrawal as GrpcWithdrawal,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/billing/v1/wallet_pb';

import { AppError } from '../../errors/app-error.js';
import type {
  DepositResponse,
  ListPaymentMethodsResponse,
  ListTransactionsResponse,
  ListWithdrawalsResponse,
  TransactionResponse,
  TransactionType,
  WalletResponse,
  WithdrawalResponse,
} from './schemas.js';

const WALLET_STATUS_NAMES: Partial<Record<WalletStatus, WalletResponse['status']>> = {
  [WalletStatus.ACTIVE]: 'active',
  [WalletStatus.FROZEN]: 'frozen',
  [WalletStatus.CLOSED]: 'closed',
};

// billing-wallet-service always sets these; anything else is an upstream bug.
function required<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new AppError('INTERNAL_ERROR');
  }
  return value;
}

// Fails rather than returning a silently rounded balance.
function safeAmount(amount: bigint): number {
  const value = Number(amount);

  if (!Number.isSafeInteger(value)) {
    throw new AppError('INTERNAL_ERROR');
  }
  return value;
}

export function mapGetWalletResponse(result: GrpcGetWalletResponse): WalletResponse {
  const wallet = required(result.wallet);

  return {
    walletId: wallet.walletId,
    userId: wallet.userId,
    available: safeAmount(wallet.available),
    reserved: safeAmount(wallet.reserved),
    total: safeAmount(wallet.total),
    status: required(WALLET_STATUS_NAMES[wallet.status]),
    updatedAt: timestampDate(required(wallet.updatedAt)).toISOString(),
  };
}

const DEPOSIT_STATUS_NAMES: Partial<Record<DepositStatus, DepositResponse['status']>> = {
  [DepositStatus.PENDING]: 'pending',
  [DepositStatus.COMPLETED]: 'completed',
  [DepositStatus.FAILED]: 'failed',
  [DepositStatus.EXPIRED]: 'expired',
  [DepositStatus.REFUNDED]: 'refunded',
  [DepositStatus.DISPUTED]: 'disputed',
};

const WITHDRAWAL_STATUS_NAMES: Partial<Record<WithdrawalStatus, WithdrawalResponse['status']>> = {
  [WithdrawalStatus.PENDING]: 'pending',
  [WithdrawalStatus.APPROVED]: 'approved',
  [WithdrawalStatus.PAID]: 'paid',
  [WithdrawalStatus.REJECTED]: 'rejected',
  [WithdrawalStatus.CANCELLED]: 'cancelled',
  [WithdrawalStatus.FAILED]: 'failed',
};

export function mapDeposit(deposit: GrpcDeposit | undefined): DepositResponse {
  const d = required(deposit);

  return {
    depositId: d.depositId,
    status: required(DEPOSIT_STATUS_NAMES[d.status]),
    amount: safeAmount(d.amount),
    chargeCurrency: d.chargeCurrency,
    chargeAmount: safeAmount(d.chargeAmount),
    ...(d.expiresAt ? { expiresAt: timestampDate(d.expiresAt).toISOString() } : {}),
    createdAt: timestampDate(required(d.createdAt)).toISOString(),
    ...(d.checkoutUrl ? { checkoutUrl: d.checkoutUrl } : {}),
  };
}

export function mapWithdrawal(withdrawal: GrpcWithdrawal | undefined): WithdrawalResponse {
  const w = required(withdrawal);

  return {
    withdrawalId: w.withdrawalId,
    amount: safeAmount(w.amount),
    status: required(WITHDRAWAL_STATUS_NAMES[w.status]),
    createdAt: timestampDate(required(w.createdAt)).toISOString(),
    updatedAt: timestampDate(required(w.updatedAt)).toISOString(),
  };
}

export function mapListWithdrawalsResponse(
  result: GrpcListWithdrawalsResponse,
): ListWithdrawalsResponse {
  return { withdrawals: result.withdrawals.map(mapWithdrawal) };
}

// Billing's journal types, as the API names them.
const TRANSACTION_TYPES: Record<TransactionType, string> = {
  deposit: 'DEPOSIT',
  withdrawal: 'WITHDRAWAL',
  trade: 'TRADE_SETTLEMENT',
  adjustment: 'ADJUSTMENT',
};

const TRANSACTION_TYPE_NAMES = Object.fromEntries(
  Object.entries(TRANSACTION_TYPES).map(([name, billingType]) => [billingType, name]),
) as Partial<Record<string, TransactionType>>;

export function toBillingTransactionType(type: TransactionType | undefined): string {
  return type === undefined ? '' : TRANSACTION_TYPES[type];
}

export function mapTransaction(t: GrpcTransaction): TransactionResponse {
  const completed = t.status === TransactionStatus.COMPLETED;
  if (!completed && t.status !== TransactionStatus.PENDING) {
    throw new AppError('INTERNAL_ERROR');
  }

  return {
    // A trade can post two lines for the same reference, so completed entries use the line id.
    id: completed ? `entry-${String(t.entryId)}` : `pending-${t.referenceId}`,
    type: required(TRANSACTION_TYPE_NAMES[t.type]),
    status: completed ? 'completed' : 'pending',
    amount: safeAmount(t.amount),
    balanceAfter: completed ? safeAmount(t.balanceAfter) : null,
    reference: t.referenceId,
    createdAt: timestampDate(required(t.createdAt)).toISOString(),
  };
}

export function mapListTransactionsResponse(
  result: GrpcListTransactionsResponse,
): ListTransactionsResponse {
  return {
    items: result.transactions.map(mapTransaction),
    nextCursor: result.nextPageToken === '' ? null : result.nextPageToken,
  };
}

export function mapListPaymentMethodsResponse(
  result: GrpcListPaymentMethodsResponse,
): ListPaymentMethodsResponse {
  return {
    paymentMethods: result.paymentMethods.map((card) => ({
      id: card.paymentMethodId,
      brand: card.brand,
      last4: card.last4,
      expMonth: card.expMonth,
      expYear: card.expYear,
      isDefault: card.isDefault,
    })),
  };
}
