import { create } from '@bufbuild/protobuf';
import { Code, ConnectError } from '@connectrpc/connect';
import {
  ConfirmDepositResponseSchema,
  DepositStatus,
  type ConfirmDepositRequest,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/billing/v1/wallet_pb';
import { afterEach, describe, expect, it } from 'vitest';

import { startWalletGateway, type WalletGateway } from '../helpers/wallet-gateway.js';

const ROUTE = '/api/v1/billing/stripe/webhook';
const SIGNATURE =
  't=1764400000,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd';

// Odd spacing and key order on purpose: Stripe signs these exact bytes, so re-encoding
// the JSON would break the signature.
const RAW_BODY =
  '{ "id":"evt_1",  "type":"checkout.session.completed","data":{"object":{"id":"cs_test_1"}} }\n';

describe('Stripe webhook route', () => {
  let gateway: WalletGateway | undefined;

  afterEach(async () => {
    await gateway?.close();
    gateway = undefined;
  });

  it('passes the exact body bytes and the signature to billing', async () => {
    let received: ConfirmDepositRequest | undefined;
    gateway = await startWalletGateway({
      confirmDeposit: async (req) => {
        received = req;
        return create(ConfirmDepositResponseSchema, {
          processed: true,
          depositId: 'd-1',
          status: DepositStatus.COMPLETED,
        });
      },
    });

    const response = await gateway.app.inject({
      method: 'POST',
      url: ROUTE,
      headers: { 'content-type': 'application/json; charset=utf-8', 'stripe-signature': SIGNATURE },
      payload: RAW_BODY,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ received: true });
    expect(new TextDecoder().decode(received?.rawBody)).toBe(RAW_BODY);
    expect(received?.headers['Stripe-Signature']).toBe(SIGNATURE);
  });

  it('needs no access token, because Stripe calls it', async () => {
    let calls = 0;
    gateway = await startWalletGateway({
      confirmDeposit: async () => {
        calls += 1;
        return create(ConfirmDepositResponseSchema, { processed: false });
      },
    });

    const response = await gateway.app.inject({
      method: 'POST',
      url: ROUTE,
      headers: { 'content-type': 'application/json', 'stripe-signature': SIGNATURE },
      payload: RAW_BODY,
    });

    expect(response.statusCode).toBe(200);
    expect(calls).toBe(1);
  });

  it('rejects a request without a Stripe signature without calling billing', async () => {
    let calls = 0;
    gateway = await startWalletGateway({
      confirmDeposit: async () => {
        calls += 1;
        return create(ConfirmDepositResponseSchema, {});
      },
    });

    const response = await gateway.app.inject({
      method: 'POST',
      url: ROUTE,
      headers: { 'content-type': 'application/json' },
      payload: RAW_BODY,
    });

    expect(response.statusCode).toBe(400);
    expect(calls).toBe(0);
  });

  // Stripe retries any non-2xx, so a bad signature must not look like success, and an
  // outage must look retryable.
  it.each([
    [Code.InvalidArgument, 400],
    [Code.Unavailable, 503],
  ])('maps billing code %s to HTTP %s', async (code, status) => {
    gateway = await startWalletGateway({
      confirmDeposit: async () => {
        throw new ConnectError('nope', code);
      },
    });

    const response = await gateway.app.inject({
      method: 'POST',
      url: ROUTE,
      headers: { 'content-type': 'application/json', 'stripe-signature': SIGNATURE },
      payload: RAW_BODY,
    });

    expect(response.statusCode).toBe(status);
  });

  it('leaves JSON parsing unchanged for every other route', async () => {
    gateway = await startWalletGateway({});

    const response = await gateway.app.inject({
      method: 'POST',
      url: '/api/v1/wallet/deposits',
      headers: {
        ...(await gateway.auth()),
        'content-type': 'application/json',
        'idempotency-key': 'deposit-key-0001',
      },
      payload: '{"amount": "not-a-number"}',
    });

    // Parsed as JSON and rejected by the schema, not treated as raw bytes.
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });
});
