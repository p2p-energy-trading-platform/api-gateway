import { create } from '@bufbuild/protobuf';
import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import { NotificationSchema } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import { describe, expect, it } from 'vitest';

import { AppError } from '../../../src/errors/app-error.js';
import { mapNotification } from '../../../src/features/notifications/mapper.js';

const OCCURRED_AT = '2026-12-14T08:30:00.000Z';

describe('mapNotification', () => {
  it('leaves out an empty actionUrl and a missing readAt', () => {
    const notification = create(NotificationSchema, {
      id: 'n-1',
      type: 'order.filled',
      category: 'trading',
      title: 'Order filled',
      body: 'Your order is filled',
      occurredAt: timestampFromDate(new Date(OCCURRED_AT)),
    });

    expect(mapNotification(notification)).toEqual({
      id: 'n-1',
      type: 'order.filled',
      category: 'trading',
      title: 'Order filled',
      body: 'Your order is filled',
      data: {},
      occurredAt: OCCURRED_AT,
    });
  });

  it('fails when occurredAt is missing', () => {
    expect(() => mapNotification(create(NotificationSchema, { id: 'n-1' }))).toThrow(AppError);
  });
});
