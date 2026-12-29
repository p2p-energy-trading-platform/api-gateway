import { timestampDate } from '@bufbuild/protobuf/wkt';
import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  Channel,
  type ListNotificationsResponse as GrpcListNotificationsResponse,
  type Notification as GrpcNotification,
  type Preferences as GrpcPreferences,
  type UpdatePreferencesRequestSchema,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';

import { AppError } from '../../errors/app-error.js';
import type {
  ListNotificationsResponse,
  NotificationChannel,
  NotificationResponse,
  PreferencesResponse,
  UpdatePreferencesBody,
} from './schemas.js';

const CHANNEL_NAMES: Partial<Record<Channel, NotificationChannel>> = {
  [Channel.IN_APP]: 'in_app',
  [Channel.PUSH]: 'push',
  [Channel.EMAIL]: 'email',
};

const CHANNELS: Record<NotificationChannel, Channel> = {
  in_app: Channel.IN_APP,
  push: Channel.PUSH,
  email: Channel.EMAIL,
};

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

export function mapPreferences(preferences: GrpcPreferences | undefined): PreferencesResponse {
  const result = required(preferences);

  return {
    preferences: result.preferences.map((item) => ({
      category: item.category,
      channel: required(CHANNEL_NAMES[item.channel]),
      enabled: item.enabled,
      locked: item.locked,
    })),
    locale: result.locale,
    timeZone: result.timeZone,
    quietHoursFrom: result.quietHoursFrom,
    quietHoursTo: result.quietHoursTo,
  };
}

export function toUpdatePreferencesRequest(
  body: UpdatePreferencesBody,
): MessageInitShape<typeof UpdatePreferencesRequestSchema> {
  return {
    preferences: (body.preferences ?? []).map((item) => ({
      ...item,
      channel: CHANNELS[item.channel],
    })),
    ...(body.locale !== undefined && { locale: body.locale }),
    ...(body.timeZone !== undefined && { timeZone: body.timeZone }),
    ...(body.quietHoursFrom !== undefined && { quietHoursFrom: body.quietHoursFrom }),
    ...(body.quietHoursTo !== undefined && { quietHoursTo: body.quietHoursTo }),
  };
}
