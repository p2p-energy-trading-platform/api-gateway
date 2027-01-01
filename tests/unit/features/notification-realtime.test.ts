import { create, toBinary } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { RealtimeUserEventSchema } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import { describe, expect, it, vi } from 'vitest';

import { createUserEventForwarder } from '../../../src/features/notifications/realtime.js';

const USER_ID = '6b2d9e14-8c3a-4f5b-a7e1-2d4c6b8a0f13';
const AT = '2026-12-17T08:30:00.000Z';

function bytes(overrides: Record<string, unknown> = {}) {
  return toBinary(
    RealtimeUserEventSchema,
    create(RealtimeUserEventSchema, {
      eventId: 'evt-1',
      schemaVersion: 1,
      type: 'notification.read',
      userId: USER_ID,
      occurredAt: timestampFromDate(new Date(AT)),
      unreadCount: 2,
      notificationIds: ['n-1'],
      ...overrides,
    }),
  );
}

function setup(delivered = 1) {
  const publish = vi.fn<(key: string, event: string, payload: unknown) => number>(() => delivered);
  const log = {
    warn: vi.fn<(...args: unknown[]) => void>(),
    debug: vi.fn<(...args: unknown[]) => void>(),
  };
  return { forward: createUserEventForwarder({ publish, log }), publish, log };
}

describe('createUserEventForwarder', () => {
  it('sends notification.created with the notification in its REST shape', () => {
    const { forward, publish } = setup();

    const result = forward(
      bytes({
        type: 'notification.created',
        notificationIds: [],
        notification: {
          id: 'n-1',
          type: 'trade.sold',
          category: 'trading',
          title: 'Energy sold',
          body: 'You sold 4 kWh',
          data: { tradeId: 't-1' },
          occurredAt: timestampFromDate(new Date(AT)),
        },
      }),
    );

    expect(result).toBe('delivered');
    expect(publish).toHaveBeenCalledWith(`user:${USER_ID}`, 'notification.created', {
      eventId: 'evt-1',
      occurredAt: AT,
      unreadCount: 2,
      notification: {
        id: 'n-1',
        type: 'trade.sold',
        category: 'trading',
        title: 'Energy sold',
        body: 'You sold 4 kWh',
        data: { tradeId: 't-1' },
        occurredAt: AT,
      },
    });
  });

  it('sends notification.read with the ids', () => {
    const { forward, publish } = setup();

    forward(bytes());

    expect(publish).toHaveBeenCalledWith(`user:${USER_ID}`, 'notification.read', {
      eventId: 'evt-1',
      occurredAt: AT,
      unreadCount: 2,
      notificationIds: ['n-1'],
    });
  });

  it('sends notification.all_read with the unread count', () => {
    const { forward, publish } = setup();

    forward(bytes({ type: 'notification.all_read', notificationIds: [], unreadCount: 0 }));

    expect(publish).toHaveBeenCalledWith(`user:${USER_ID}`, 'notification.all_read', {
      eventId: 'evt-1',
      occurredAt: AT,
      unreadCount: 0,
    });
  });

  it('sends notification.unread_count with only the unread count', () => {
    const { forward, publish } = setup();

    forward(bytes({ type: 'notification.unread_count', notificationIds: [], unreadCount: 7 }));

    expect(publish).toHaveBeenCalledWith(`user:${USER_ID}`, 'notification.unread_count', {
      eventId: 'evt-1',
      occurredAt: AT,
      unreadCount: 7,
    });
  });

  it('reports when the user has no open connection here', () => {
    expect(setup(0).forward(bytes())).toBe('no_subscribers');
  });

  it('ignores an unknown event type', () => {
    const { forward, publish } = setup();

    expect(forward(bytes({ type: 'notification.snoozed' }))).toBe('ignored');
    expect(publish).not.toHaveBeenCalled();
  });

  it.each([
    ['bytes that are not protobuf', new Uint8Array([0xff, 0xff, 0xff])],
    ['an empty record', null],
    ['no user id', bytes({ userId: '' })],
    ['no event id', bytes({ eventId: '' })],
    ['notification.created without a notification', bytes({ type: 'notification.created' })],
  ])('skips %s without throwing', (_name, value) => {
    const { forward, publish, log } = setup();

    expect(forward(value)).toBe('invalid');
    expect(publish).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalled();
  });
});
