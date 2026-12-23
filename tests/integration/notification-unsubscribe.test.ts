import { create } from '@bufbuild/protobuf';
import { Code, ConnectError } from '@connectrpc/connect';
import { UnsubscribeByTokenResponseSchema } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import { afterEach, describe, expect, it } from 'vitest';

import { startNotificationGateway, type NotificationGateway } from '../helpers/notification-gateway.js';

const TOKEN = 'eyJrIjoidGVzdC0xIn0.c2lnbmF0dXJl'; // shape only; notification-service checks it
const URL = `/api/v1/notifications/unsubscribe?token=${TOKEN}`;

describe('one-click unsubscribe routes', () => {
  let gateway: NotificationGateway | undefined;

  afterEach(async () => {
    await gateway?.close();
    gateway = undefined;
  });

  // A fake notification-service that records each call.
  async function start(answer: () => Promise<{ category: string }> = async () => ({ category: 'trading' })) {
    const calls: { token: string; userHeader: string | null }[] = [];

    gateway = await startNotificationGateway({
      unsubscribeByToken: async (req, ctx) => {
        calls.push({ token: req.token, userHeader: ctx.requestHeader.get('x-gridx-user-id') });
        return create(UnsubscribeByTokenResponseSchema, await answer());
      },
    });

    return calls;
  }

  describe('POST', () => {
    it("accepts Gmail's one-click request without login and returns the category", async () => {
      const calls = await start();

      const response = await gateway!.app.inject({
        method: 'POST',
        url: URL,
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: 'List-Unsubscribe=One-Click',
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ category: 'trading' });
      expect(calls).toEqual([{ token: TOKEN, userHeader: null }]);
    });

    it.each([
      ['an empty body', {}],
      ['a JSON body', { headers: { 'content-type': 'application/json' }, payload: '{}' }],
    ])('accepts the web page button with %s', async (_name, body) => {
      await start();

      const response = await gateway!.app.inject({ method: 'POST', url: URL, ...body });

      expect(response.statusCode).toBe(200);
    });

    it.each([
      [Code.InvalidArgument, 400, 'UNSUBSCRIBE_LINK_INVALID'],
      [Code.FailedPrecondition, 410, 'UNSUBSCRIBE_LINK_EXPIRED'],
      [Code.PermissionDenied, 403, 'UNSUBSCRIBE_NOT_ALLOWED'],
      [Code.Unavailable, 503, 'UPSTREAM_UNAVAILABLE'],
    ])('turns gRPC code %i into HTTP %i %s', async (grpcCode, status, code) => {
      await start(async () => {
        throw new ConnectError('from notification-service', grpcCode);
      });

      const response = await gateway!.app.inject({ method: 'POST', url: URL });

      expect(response.statusCode).toBe(status);
      expect(response.json().error.code).toBe(code);
    });

    it.each([
      ['no token', '/api/v1/notifications/unsubscribe'],
      ['an empty token', '/api/v1/notifications/unsubscribe?token='],
      ['a token with other characters', '/api/v1/notifications/unsubscribe?token=a%20b<c>'],
      ['an extra parameter', `${URL}&userId=someone`],
    ])('rejects %s without calling notification-service', async (_name, url) => {
      const calls = await start();

      const response = await gateway!.app.inject({ method: 'POST', url });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('VALIDATION_ERROR');
      expect(calls).toEqual([]);
    });

    it('allows 10 requests a minute per IP', async () => {
      await start();

      const responses = await Promise.all(
        Array.from({ length: 11 }, () => gateway!.app.inject({ method: 'POST', url: URL })),
      );

      expect(responses.filter((response) => response.statusCode === 200)).toHaveLength(10);
      expect(responses.filter((response) => response.statusCode === 429)).toHaveLength(1);
    });
  });

  describe('GET', () => {
    it('sends the browser to the confirmation page without unsubscribing', async () => {
      const calls = await start();

      const response = await gateway!.app.inject({ method: 'GET', url: URL });

      expect(response.statusCode).toBe(303);
      expect(response.headers.location).toBe(`http://localhost:5173/unsubscribe?token=${TOKEN}`);
      expect(calls).toEqual([]);
    });

    it('rejects a bad token instead of putting it in the redirect', async () => {
      await start();

      const response = await gateway!.app.inject({
        method: 'GET',
        url: '/api/v1/notifications/unsubscribe?token=%22%3E%3Cscript%3E',
      });

      expect(response.statusCode).toBe(400);
      expect(response.headers.location).toBeUndefined();
    });
  });

  it('keeps the form parser to these routes', async () => {
    await start();

    const response = await gateway!.app.inject({
      method: 'POST',
      url: '/api/v1/notifications/read',
      headers: { ...(await gateway!.auth()), 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'notificationIds=x',
    });

    expect(response.statusCode).toBe(415);
  });
});
