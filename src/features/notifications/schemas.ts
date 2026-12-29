import { Type, type Static } from 'typebox';

import { isoDateTimeSchema, strictObject, uuidSchema } from '../../common/validation.js';

export const emptyQuerySchema = strictObject({});

export const listNotificationsQuerySchema = strictObject({
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 50 })),
  cursor: Type.Optional(Type.String({ minLength: 1, maxLength: 512 })), // nextCursor from the last page
  unreadOnly: Type.Optional(Type.Boolean()),
  category: Type.Optional(Type.String({ pattern: '^[a-z_]{1,32}$' })), // "trading"
});

export type ListNotificationsQuery = Static<typeof listNotificationsQuerySchema>;

export const markAsReadBodySchema = strictObject({
  notificationIds: Type.Array(uuidSchema, { minItems: 1, maxItems: 100 }),
});

export type MarkAsReadBody = Static<typeof markAsReadBodySchema>;

export const markAllAsReadBodySchema = strictObject({
  upTo: isoDateTimeSchema,
});

export type MarkAllAsReadBody = Static<typeof markAllAsReadBodySchema>;

export const notificationParamsSchema = strictObject({
  id: uuidSchema,
});

export type NotificationParams = Static<typeof notificationParamsSchema>;

export const unsubscribeQuerySchema = strictObject({
  token: Type.String({ minLength: 1, maxLength: 512, pattern: '^[A-Za-z0-9_.-]+$' }),
});

export type UnsubscribeQuery = Static<typeof unsubscribeQuerySchema>;

export const unsubscribeResponseSchema = strictObject({
  category: Type.String(), // "trading"
});

export type UnsubscribeResponse = Static<typeof unsubscribeResponseSchema>;

// Same shape as the notification in live user.self events.
export const notificationSchema = strictObject({
  id: Type.String(),
  type: Type.String(), // "trade.sold"
  category: Type.String(), // "trading"
  title: Type.String(),
  body: Type.String(),
  actionUrl: Type.Optional(Type.String()), // "/trades/123"
  data: Type.Record(Type.String(), Type.Unknown()),
  occurredAt: isoDateTimeSchema,
  readAt: Type.Optional(isoDateTimeSchema), // missing if unread
});

export type NotificationResponse = Static<typeof notificationSchema>;

export const listNotificationsResponseSchema = strictObject({
  notifications: Type.Array(notificationSchema),
  nextCursor: Type.Optional(Type.String()), // missing on the last page
});

export type ListNotificationsResponse = Static<typeof listNotificationsResponseSchema>;

export const unreadCountResponseSchema = strictObject({
  unreadCount: Type.Integer({ minimum: 0 }),
});

export type UnreadCountResponse = Static<typeof unreadCountResponseSchema>;

const channelSchema = Type.Union([
  Type.Literal('in_app'),
  Type.Literal('push'),
  Type.Literal('email'),
]);

export type NotificationChannel = Static<typeof channelSchema>;

const categorySchema = Type.String({ pattern: '^[a-z_]{1,32}$' }); // "trading"
const timeOfDaySchema = Type.String({ maxLength: 5 }); // "22:00", "" = no quiet hours

export const preferencesResponseSchema = strictObject({
  preferences: Type.Array(
    strictObject({
      category: categorySchema,
      channel: channelSchema,
      enabled: Type.Boolean(),
      locked: Type.Boolean(), // true = always on, show it greyed out
    }),
  ),
  locale: Type.String(), // "en"
  timeZone: Type.String(), // "Asia/Colombo"
  quietHoursFrom: timeOfDaySchema,
  quietHoursTo: timeOfDaySchema,
});

export type PreferencesResponse = Static<typeof preferencesResponseSchema>;

export const updatePreferencesBodySchema = strictObject({
  preferences: Type.Optional(
    Type.Array(
      strictObject({ category: categorySchema, channel: channelSchema, enabled: Type.Boolean() }),
      { maxItems: 15 },
    ),
  ),
  locale: Type.Optional(Type.String({ maxLength: 35 })),
  timeZone: Type.Optional(Type.String({ maxLength: 64 })),
  quietHoursFrom: Type.Optional(timeOfDaySchema),
  quietHoursTo: Type.Optional(timeOfDaySchema),
});

export type UpdatePreferencesBody = Static<typeof updatePreferencesBodySchema>;
