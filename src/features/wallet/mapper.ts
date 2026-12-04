import { timestampDate } from '@bufbuild/protobuf/wkt';
import {
  DepositStatus,
  WalletStatus,
  WithdrawalStatus,
  type DepositIntent as GrpcDeposit,
  type GetWalletResponse as GrpcGetWalletResponse,
  type ListWithdrawalsResponse as GrpcListWithdrawalsResponse,
  type Withdrawal as GrpcWithdrawal,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/billing/v1/wallet_pb';

import { AppError } from '../../errors/app-error.js';
import type {
  DepositResponse,
  ListWithdrawalsResponse,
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
