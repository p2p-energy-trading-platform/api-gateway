import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { AppError } from '../../errors/app-error.js';
import { grpcDeadlinesMs } from '../../transport/grpc/deadlines.js';
import {
  mapListNotificationsResponse,
  mapPreferences,
  toUpdatePreferencesRequest,
} from './mapper.js';
import type {
  ListNotificationsQuery,
  ListNotificationsResponse,
  MarkAllAsReadBody,
  MarkAsReadBody,
  NotificationParams,
  PreferencesResponse,
  UnreadCountResponse,
  UpdatePreferencesBody,
  UnsubscribeQuery,
  UnsubscribeResponse,
} from './schemas.js';

export const UNSUBSCRIBE_PAGE_PATH = '/unsubscribe';

export async function listNotificationsHandler(
  request: FastifyRequest<{ Querystring: ListNotificationsQuery }>,
): Promise<ListNotificationsResponse> {
  const { limit, cursor, unreadOnly, category } = request.query;

  const result = await request.server.grpcClients.notification.listNotifications(
    {
      limit: limit ?? 0, // 0 = the service default (20)
      cursor: cursor ?? '',
      unreadOnly: unreadOnly ?? false,
      category: category ?? '',
    },
    grpcDeadlinesMs.notificationList,
  );

  return mapListNotificationsResponse(result);
}

export async function getUnreadCountHandler(request: FastifyRequest): Promise<UnreadCountResponse> {
  const result = await request.server.grpcClients.notification.getUnreadCount(
    grpcDeadlinesMs.notificationUnreadCount,
  );

  return { unreadCount: result.count };
}

export async function markAsReadHandler(
  request: FastifyRequest<{ Body: MarkAsReadBody }>,
): Promise<UnreadCountResponse> {
  const result = await request.server.grpcClients.notification.markAsRead(
    { notificationIds: request.body.notificationIds },
    grpcDeadlinesMs.notificationMarkAsRead,
  );

  return { unreadCount: result.unreadCount };
}

export async function markAllAsReadHandler(
  request: FastifyRequest<{ Body: MarkAllAsReadBody }>,
): Promise<UnreadCountResponse> {
  const result = await request.server.grpcClients.notification.markAllAsRead(
    { upTo: timestampFromDate(new Date(request.body.upTo)) },
    grpcDeadlinesMs.notificationMarkAllAsRead,
  );

  return { unreadCount: result.unreadCount };
}

export async function getPreferencesHandler(request: FastifyRequest): Promise<PreferencesResponse> {
  const result = await request.server.grpcClients.notification.getPreferences(
    grpcDeadlinesMs.notificationGetPreferences,
  );

  return mapPreferences(result.preferences);
}

export async function updatePreferencesHandler(
  request: FastifyRequest<{ Body: UpdatePreferencesBody }>,
): Promise<PreferencesResponse> {
  const result = await request.server.grpcClients.notification.updatePreferences(
    toUpdatePreferencesRequest(request.body),
    grpcDeadlinesMs.notificationUpdatePreferences,
  );

  return mapPreferences(result.preferences);
}

// Archives the notification. It is hidden from the inbox, not deleted.
export async function archiveNotificationHandler(
  request: FastifyRequest<{ Params: NotificationParams }>,
  reply: FastifyReply,
): Promise<FastifyReply> {
  await request.server.grpcClients.notification.archiveNotification(
    { notificationId: request.params.id },
    grpcDeadlinesMs.notificationArchive,
  );

  return reply.code(204).send();
}

export async function unsubscribeHandler(
  request: FastifyRequest<{ Querystring: UnsubscribeQuery }>,
): Promise<UnsubscribeResponse> {
  const result = await request.server.grpcClients.notification.unsubscribeByToken(
    request.query.token,
    grpcDeadlinesMs.notificationUnsubscribe,
  );

  return { category: result.category };
}

// Redirects to the unsubscribe page with the token in the query string.
export async function unsubscribePageHandler(
  request: FastifyRequest<{ Querystring: UnsubscribeQuery }>,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { baseUrl } = request.server.config.frontend;

  if (!baseUrl) {
    throw new AppError('INTERNAL_ERROR', 'FRONTEND_BASE_URL is not configured.');
  }

  const page = new URL(UNSUBSCRIBE_PAGE_PATH, baseUrl);
  page.searchParams.set('token', request.query.token);

  return reply.redirect(page.href, 303);
}
