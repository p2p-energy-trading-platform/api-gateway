import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { Code, ConnectError } from '@connectrpc/connect';
import {
  CancelWithdrawalResponseSchema,
  ListWithdrawalsResponseSchema,
  RequestWithdrawalResponseSchema,
  WithdrawalStatus,
  type RequestWithdrawalRequest,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/billing/v1/wallet_pb';
import { afterEach, describe, expect, it } from 'vitest';

import {
  startWalletGateway,
  WALLET_USER_ID,
  type WalletGateway,
} from '../helpers/wallet-gateway.js';

const WITHDRAWAL_ID = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d';
const CREATED_AT = '2026-11-29T10:00:00.000Z';
const KEY = 'withdraw-key-0001';
const DESTINATION = {
  accountHolderName: 'Hanan Ahmed',
  bankName: 'Commercial Bank',
  accountNumber: '1234567890',
};

function withdrawal(status = WithdrawalStatus.PENDING) {
  return {
    withdrawalId: WITHDRAWAL_ID,
    walletId: 'wallet-1',
    amount: 50_000n,
    status,
    createdAt: timestampFromDate(new Date(CREATED_AT)),
    updatedAt: timestampFromDate(new Date(CREATED_AT)),
  };
}

const WITHDRAWAL_JSON = {
  withdrawalId: WITHDRAWAL_ID,
  amount: 50_000,
  status: 'pending',
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
};

describe('wallet withdrawal routes', () => {
  let gateway: WalletGateway | undefined;

  afterEach(async () => {
    await gateway?.close();
    gateway = undefined;
  });

  describe('POST /api/v1/wallet/withdrawals', () => {
    it.each([
      ['Sinhala', 'හනාන් අහමඩ්'],
      ['Tamil', 'ஹனான் அஹமட்'],
      ['an apostrophe, hyphen and initial', "A. D'Silva-Perera"],
    ])('accepts a holder name with %s', async (_name, accountHolderName) => {
      gateway = await startWalletGateway({
        requestWithdrawal: async () =>
          create(RequestWithdrawalResponseSchema, { withdrawal: withdrawal() }),
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/withdrawals',
        headers: { ...(await gateway.auth()), 'idempotency-key': KEY },
        payload: { amount: 50_000, destination: { ...DESTINATION, accountHolderName } },
      });

      expect(response.statusCode).toBe(201);
    });

    it('requests a withdrawal with the bank details as the destination', async () => {
      let received: RequestWithdrawalRequest | undefined;
      let caller: string | null = null;
      gateway = await startWalletGateway({
        requestWithdrawal: async (req, ctx) => {
          received = req;
          caller = ctx.requestHeader.get('x-gridx-user-id');
          return create(RequestWithdrawalResponseSchema, { withdrawal: withdrawal() });
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/withdrawals',
        headers: { ...(await gateway.auth()), 'idempotency-key': KEY },
        payload: { amount: 50_000, destination: DESTINATION },
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual(WITHDRAWAL_JSON);
      expect(caller).toBe(WALLET_USER_ID);
      expect(received?.amount).toBe(50_000n);
      expect(received?.idempotencyKey).toBe(KEY);
      expect(JSON.parse(new TextDecoder().decode(received?.destinationJson))).toEqual(DESTINATION);
    });

    it.each([
      ['no idempotency key', {}, { amount: 50_000, destination: DESTINATION }],
      ['a zero amount', { 'idempotency-key': KEY }, { amount: 0, destination: DESTINATION }],
      ['no destination', { 'idempotency-key': KEY }, { amount: 50_000 }],
      [
        'no account number',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, accountNumber: undefined } },
      ],
      [
        'an account number with a symbol',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, accountNumber: '1234$5678' } },
      ],
      [
        'an account number with letters',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, accountNumber: 'AB12345678' } },
      ],
      [
        'an account number with separators',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, accountNumber: '1234-5678-90' } },
      ],
      [
        'an account number under 6 digits',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, accountNumber: '12345' } },
      ],
      [
        'an account number over 18 digits',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, accountNumber: '1'.repeat(19) } },
      ],
      [
        'a holder name with digits',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, accountHolderName: 'Hanan 2' } },
      ],
      [
        'a one-letter holder name',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, accountHolderName: 'H' } },
      ],
      [
        'a holder name with markup',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, accountHolderName: '<script>' } },
      ],
      [
        'an empty bank name',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, bankName: '' } },
      ],
      [
        'a bank name with markup',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, bankName: '<b>Bank</b>' } },
      ],
      [
        'a bank name over 100 characters',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, bankName: 'B'.repeat(101) } },
      ],
      [
        'an unknown destination field',
        { 'idempotency-key': KEY },
        { amount: 50_000, destination: { ...DESTINATION, swift: 'X' } },
      ],
    ])('rejects %s without calling billing', async (_name, headers, payload) => {
      let calls = 0;
      gateway = await startWalletGateway({
        requestWithdrawal: async () => {
          calls += 1;
          return create(RequestWithdrawalResponseSchema, { withdrawal: withdrawal() });
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/withdrawals',
        headers: { ...(await gateway.auth()), ...headers },
        payload,
      });

      expect(response.statusCode).toBe(400);
      expect(calls).toBe(0);
    });

    it('passes on billing reporting too little available balance', async () => {
      gateway = await startWalletGateway({
        requestWithdrawal: async () => {
          throw new ConnectError('domain: insufficient available funds', Code.FailedPrecondition);
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/withdrawals',
        headers: { ...(await gateway.auth()), 'idempotency-key': KEY },
        payload: { amount: 50_000, destination: DESTINATION },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.message).toContain('insufficient');
    });
  });

  describe('GET /api/v1/wallet/withdrawals', () => {
    it("lists the caller's withdrawals without the bank details", async () => {
      let pageSize = 0;
      gateway = await startWalletGateway({
        listWithdrawals: async (req) => {
          pageSize = req.pageSize;
          return create(ListWithdrawalsResponseSchema, {
            withdrawals: [withdrawal(), withdrawal(WithdrawalStatus.CANCELLED)],
          });
        },
      });

      const response = await gateway.app.inject({
        method: 'GET',
        url: '/api/v1/wallet/withdrawals?limit=20',
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        withdrawals: [WITHDRAWAL_JSON, { ...WITHDRAWAL_JSON, status: 'cancelled' }],
      });
      expect(pageSize).toBe(20);
    });

    it('rejects a limit above 100', async () => {
      gateway = await startWalletGateway({});

      const response = await gateway.app.inject({
        method: 'GET',
        url: '/api/v1/wallet/withdrawals?limit=101',
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('POST /api/v1/wallet/withdrawals/:withdrawalId/cancel', () => {
    it('cancels the withdrawal', async () => {
      let receivedId = '';
      gateway = await startWalletGateway({
        cancelWithdrawal: async (req) => {
          receivedId = req.withdrawalId;
          return create(CancelWithdrawalResponseSchema, {
            withdrawal: withdrawal(WithdrawalStatus.CANCELLED),
          });
        },
      });

      const response = await gateway.app.inject({
        method: 'POST',
        url: `/api/v1/wallet/withdrawals/${WITHDRAWAL_ID}/cancel`,
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ ...WITHDRAWAL_JSON, status: 'cancelled' });
      expect(receivedId).toBe(WITHDRAWAL_ID);
    });

    it('rejects an id that is not a UUID', async () => {
      gateway = await startWalletGateway({});

      const response = await gateway.app.inject({
        method: 'POST',
        url: '/api/v1/wallet/withdrawals/nope/cancel',
        headers: await gateway.auth(),
      });

      expect(response.statusCode).toBe(400);
    });
  });
});
