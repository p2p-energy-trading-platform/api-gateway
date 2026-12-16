import { timestampDate } from '@bufbuild/protobuf/wkt';
import type {
  ListNotificationsResponse as GrpcListNotificationsResponse,
  Notification as GrpcNotification,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';

import { AppError } from '../../errors/app-error.js';
import type { ListNotificationsResponse, NotificationResponse } from './schemas.js';

function required<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new AppError('INTERNAL_ERROR');
  }
  return value;
}

export function mapNotification(notification: GrpcNotification): NotificationResponse {
  return {
    id: notification.id,
    type: notification.type,
    category: notification.category,
    title: notification.title,
    body: notification.body,
    ...(notification.actionUrl ? { actionUrl: notification.actionUrl } : {}),
    data: notification.data ?? {},
    occurredAt: timestampDate(required(notification.occurredAt)).toISOString(),
    ...(notification.readAt ? { readAt: timestampDate(notification.readAt).toISOString() } : {}),
  };
}

export function mapListNotificationsResponse(
  result: GrpcListNotificationsResponse,
): ListNotificationsResponse {
  return {
    notifications: result.notifications.map(mapNotification),
    ...(result.nextCursor ? { nextCursor: result.nextCursor } : {}),
  };
}
