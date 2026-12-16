import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { Code, ConnectError } from '@connectrpc/connect';
import {
  ListTransactionsResponseSchema,
  TransactionStatus,
  type ListTransactionsRequest,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/billing/v1/wallet_pb';
import { afterEach, describe, expect, it } from 'vitest';

import {
  startWalletGateway,
  WALLET_USER_ID,
  type WalletGateway,
} from '../helpers/wallet-gateway.js';

const CREATED_AT = '2026-11-29T10:00:00.000Z';

const BILLING_PAGE = create(ListTransactionsResponseSchema, {
  transactions: [
    {
      type: 'WITHDRAWAL',
      amount: -25_000n,
      createdAt: timestampFromDate(new Date(CREATED_AT)),
      status: TransactionStatus.PENDING,
      referenceId: 'b2c3d4e5-0000-4000-8000-000000000002',
    },
    {
      entryId: 7n,
      journalId: 'c3d4e5f6-0000-4000-8000-000000000003',
      type: 'DEPOSIT',
      amount: 100_000n,
      balanceAfter: 100_000n,
      createdAt: timestampFromDate(new Date(CREATED_AT)),
      status: TransactionStatus.COMPLETED,
      referenceId: 'a1b2c3d4-0000-4000-8000-000000000001',
    },
  ],
  nextPageToken: 'billing-token',
});

describe('GET /api/v1/wallet/transactions', () => {
  let gateway: WalletGateway | undefined;

  afterEach(async () => {
    await gateway?.close();
    gateway = undefined;
  });

  async function get(url: string) {
    if (!gateway) throw new Error('start the gateway first');
    return gateway.app.inject({ method: 'GET', url, headers: await gateway.auth() });
  }

  it('returns a page of the caller’s history', async () => {
    let received: ListTransactionsRequest | undefined;
    let caller: string | null = null;
    gateway = await startWalletGateway({
      listTransactions: async (req, ctx) => {
        received = req;
        caller = ctx.requestHeader.get('x-gridx-user-id');
        return BILLING_PAGE;
      },
    });

    const response = await get('/api/v1/wallet/transactions');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      items: [
        {
          id: 'pending-b2c3d4e5-0000-4000-8000-000000000002',
          type: 'withdrawal',
          status: 'pending',
          amount: -25_000,
          balanceAfter: null,
          reference: 'b2c3d4e5-0000-4000-8000-000000000002',
          createdAt: CREATED_AT,
        },
        {
          id: 'entry-7',
          type: 'deposit',
          status: 'completed',
          amount: 100_000,
          balanceAfter: 100_000,
          reference: 'a1b2c3d4-0000-4000-8000-000000000001',
          createdAt: CREATED_AT,
        },
      ],
      nextCursor: 'billing-token',
    });
    expect(caller).toBe(WALLET_USER_ID);
    // The default page size, every type, from the newest.
    expect(received).toMatchObject({ pageSize: 20, pageToken: '', type: '' });
  });

  it('passes the page size, cursor and type filter to billing', async () => {
    let received: ListTransactionsRequest | undefined;
    gateway = await startWalletGateway({
      listTransactions: async (req) => {
        received = req;
        return create(ListTransactionsResponseSchema, {});
      },
    });

    const response = await get('/api/v1/wallet/transactions?limit=50&cursor=abc&type=trade');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [], nextCursor: null });
    expect(received).toMatchObject({ pageSize: 50, pageToken: 'abc', type: 'TRADE_SETTLEMENT' });
  });

  it.each([
    ['an unknown type', '?type=refund'],
    ['a billing type name', '?type=TRADE_SETTLEMENT'],
    ['a zero limit', '?limit=0'],
    ['a limit over 100', '?limit=101'],
    ['an empty cursor', '?cursor='],
    ['an unknown parameter', '?status=pending'],
  ])('rejects %s without calling billing', async (_name, query) => {
    let calls = 0;
    gateway = await startWalletGateway({
      listTransactions: async () => {
        calls += 1;
        return create(ListTransactionsResponseSchema, {});
      },
    });

    const response = await get(`/api/v1/wallet/transactions${query}`);

    expect(response.statusCode).toBe(400);
    expect(calls).toBe(0);
  });

  it('reports a cursor billing refuses as a bad request', async () => {
    gateway = await startWalletGateway({
      listTransactions: async () => {
        throw new ConnectError(
          'page_token is not a token from an earlier page',
          Code.InvalidArgument,
        );
      },
    });

    const response = await get('/api/v1/wallet/transactions?cursor=forged');

    expect(response.statusCode).toBe(400);
  });

  it('reports billing being down as unavailable', async () => {
    gateway = await startWalletGateway({
      listTransactions: async () => {
        throw new ConnectError('down', Code.Unavailable);
      },
    });

    const response = await get('/api/v1/wallet/transactions');

    expect(response.statusCode).toBe(503);
  });

  it('requires a signed-in user', async () => {
    gateway = await startWalletGateway({});

    const response = await gateway.app.inject({
      method: 'GET',
      url: '/api/v1/wallet/transactions',
    });

    expect(response.statusCode).toBe(401);
  });
});
