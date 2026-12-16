import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import {
  DepositIntentSchema,
  DepositStatus,
  GetWalletResponseSchema,
  TransactionItemSchema,
  TransactionStatus,
  WalletStatus,
  WithdrawalSchema,
  WithdrawalStatus,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/billing/v1/wallet_pb';
import { describe, expect, it } from 'vitest';

import { AppError } from '../../../src/errors/app-error.js';
import {
  mapDeposit,
  mapGetWalletResponse,
  mapTransaction,
  mapWithdrawal,
  toBillingTransactionType,
} from '../../../src/features/wallet/mapper.js';

const UPDATED_AT = '2026-11-02T10:00:00.000Z';

function response(overrides: Record<string, unknown> = {}) {
  return create(GetWalletResponseSchema, {
    wallet: {
      walletId: 'wallet-1',
      userId: 'user-1',
      available: 700n,
      reserved: 300n,
      total: 1000n,
      status: WalletStatus.ACTIVE,
      updatedAt: timestampFromDate(new Date(UPDATED_AT)),
      ...overrides,
    },
  });
}

describe('mapGetWalletResponse', () => {
  it('maps a wallet, keeping amounts in minor units', () => {
    expect(mapGetWalletResponse(response())).toEqual({
      walletId: 'wallet-1',
      userId: 'user-1',
      available: 700,
      reserved: 300,
      total: 1000,
      status: 'active',
      updatedAt: UPDATED_AT,
    });
  });

  it.each([
    [WalletStatus.ACTIVE, 'active'],
    [WalletStatus.FROZEN, 'frozen'],
    [WalletStatus.CLOSED, 'closed'],
  ])('maps status %s to %s', (status, expected) => {
    expect(mapGetWalletResponse(response({ status })).status).toBe(expected);
  });

  it('maps the largest amount a JSON number holds exactly', () => {
    const largest = BigInt(Number.MAX_SAFE_INTEGER);

    expect(mapGetWalletResponse(response({ available: largest })).available).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });

  it('refuses an amount a JSON number cannot hold exactly, rather than rounding it', () => {
    const tooLarge = BigInt(Number.MAX_SAFE_INTEGER) + 1n;

    expect(() => mapGetWalletResponse(response({ available: tooLarge }))).toThrow(AppError);
    expect(() => mapGetWalletResponse(response({ reserved: tooLarge }))).toThrow(AppError);
    expect(() => mapGetWalletResponse(response({ total: tooLarge }))).toThrow(AppError);
  });

  it('treats a missing wallet as an upstream bug', () => {
    expect(() => mapGetWalletResponse(create(GetWalletResponseSchema, {}))).toThrow(AppError);
  });

  it('treats an unspecified status as an upstream bug', () => {
    expect(() => mapGetWalletResponse(response({ status: WalletStatus.UNSPECIFIED }))).toThrow(
      AppError,
    );
  });

  it('treats a missing timestamp as an upstream bug', () => {
    expect(() => mapGetWalletResponse(response({ updatedAt: undefined }))).toThrow(AppError);
  });
});

describe('mapDeposit', () => {
  const deposit = {
    depositId: 'd-1',
    status: DepositStatus.PENDING,
    checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_1',
    amount: 100_000n,
    chargeCurrency: 'lkr',
    chargeAmount: 100_000n,
    expiresAt: timestampFromDate(new Date('2026-11-29T10:30:00.000Z')),
    createdAt: timestampFromDate(new Date(UPDATED_AT)),
  };

  it.each([
    [DepositStatus.PENDING, 'pending'],
    [DepositStatus.COMPLETED, 'completed'],
    [DepositStatus.FAILED, 'failed'],
    [DepositStatus.EXPIRED, 'expired'],
    [DepositStatus.REFUNDED, 'refunded'],
    [DepositStatus.DISPUTED, 'disputed'],
  ])('maps status %s to %s', (status, expected) => {
    expect(mapDeposit(create(DepositIntentSchema, { ...deposit, status })).status).toBe(expected);
  });

  it('leaves out an empty checkout link', () => {
    expect(
      mapDeposit(create(DepositIntentSchema, { ...deposit, checkoutUrl: '' })),
    ).not.toHaveProperty('checkoutUrl');
  });

  it('treats an unspecified status or a missing deposit as an upstream bug', () => {
    expect(() =>
      mapDeposit(create(DepositIntentSchema, { ...deposit, status: DepositStatus.UNSPECIFIED })),
    ).toThrow(AppError);
    expect(() => mapDeposit(undefined)).toThrow(AppError);
  });

  it('refuses an amount a JSON number cannot hold exactly', () => {
    const tooLarge = BigInt(Number.MAX_SAFE_INTEGER) + 1n;

    expect(() =>
      mapDeposit(create(DepositIntentSchema, { ...deposit, chargeAmount: tooLarge })),
    ).toThrow(AppError);
  });
});

describe('mapWithdrawal', () => {
  const withdrawal = {
    withdrawalId: 'w-1',
    walletId: 'wallet-1',
    amount: 50_000n,
    status: WithdrawalStatus.PENDING,
    createdAt: timestampFromDate(new Date(UPDATED_AT)),
    updatedAt: timestampFromDate(new Date(UPDATED_AT)),
  };

  it.each([
    [WithdrawalStatus.PENDING, 'pending'],
    [WithdrawalStatus.APPROVED, 'approved'],
    [WithdrawalStatus.PAID, 'paid'],
    [WithdrawalStatus.REJECTED, 'rejected'],
    [WithdrawalStatus.CANCELLED, 'cancelled'],
    [WithdrawalStatus.FAILED, 'failed'],
  ])('maps status %s to %s', (status, expected) => {
    expect(mapWithdrawal(create(WithdrawalSchema, { ...withdrawal, status })).status).toBe(
      expected,
    );
  });

  it('never includes the wallet id or bank details', () => {
    expect(Object.keys(mapWithdrawal(create(WithdrawalSchema, withdrawal))).sort()).toEqual([
      'amount',
      'createdAt',
      'status',
      'updatedAt',
      'withdrawalId',
    ]);
  });

  it('treats an unspecified status as an upstream bug', () => {
    expect(() =>
      mapWithdrawal(
        create(WithdrawalSchema, { ...withdrawal, status: WithdrawalStatus.UNSPECIFIED }),
      ),
    ).toThrow(AppError);
  });
});

describe('mapTransaction', () => {
  const at = '2026-11-29T10:00:00.000Z';

  function item(overrides: Record<string, unknown> = {}) {
    return create(TransactionItemSchema, {
      entryId: 7n,
      journalId: 'journal-1',
      type: 'DEPOSIT',
      amount: 100_000n,
      balanceAfter: 100_000n,
      createdAt: timestampFromDate(new Date(at)),
      status: TransactionStatus.COMPLETED,
      referenceId: 'deposit-1',
      ...overrides,
    });
  }

  it('maps a completed ledger entry', () => {
    expect(mapTransaction(item())).toEqual({
      id: 'entry-7',
      type: 'deposit',
      status: 'completed',
      amount: 100_000,
      balanceAfter: 100_000,
      reference: 'deposit-1',
      createdAt: at,
    });
  });

  it('maps a pending withdrawal with no balance after it', () => {
    expect(
      mapTransaction(
        item({
          entryId: 0n,
          journalId: '',
          type: 'WITHDRAWAL',
          amount: -25_000n,
          balanceAfter: 0n,
          status: TransactionStatus.PENDING,
          referenceId: 'withdrawal-1',
        }),
      ),
    ).toMatchObject({
      id: 'pending-withdrawal-1',
      type: 'withdrawal',
      status: 'pending',
      amount: -25_000,
      balanceAfter: null,
    });
  });

  it.each([
    ['TRADE_SETTLEMENT', 'trade'],
    ['ADJUSTMENT', 'adjustment'],
  ])('names %s as %s', (billingType, type) => {
    expect(mapTransaction(item({ type: billingType })).type).toBe(type);
  });

  it.each([
    ['an unknown type', { type: 'REFUND' }],
    ['no status', { status: TransactionStatus.UNSPECIFIED }],
    ['no date', { createdAt: undefined }],
    ['an amount too large for JSON', { amount: 2n ** 60n }],
  ])('refuses an entry with %s', (_name, overrides) => {
    expect(() => mapTransaction(item(overrides))).toThrow(AppError);
  });
});

describe('toBillingTransactionType', () => {
  it.each([
    [undefined, ''],
    ['deposit', 'DEPOSIT'],
    ['withdrawal', 'WITHDRAWAL'],
    ['trade', 'TRADE_SETTLEMENT'],
    ['adjustment', 'ADJUSTMENT'],
  ] as const)('sends %s to billing as "%s"', (type, billingType) => {
    expect(toBillingTransactionType(type)).toBe(billingType);
  });
});
