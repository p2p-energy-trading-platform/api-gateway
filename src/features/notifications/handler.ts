import { timestampFromDate } from '@bufbuild/protobuf/wkt';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { grpcDeadlinesMs } from '../../transport/grpc/deadlines.js';
import { mapListNotificationsResponse } from './mapper.js';
import type {
  ListNotificationsQuery,
  ListNotificationsResponse,
  MarkAllAsReadBody,
  MarkAsReadBody,
  NotificationParams,
  UnreadCountResponse,
} from './schemas.js';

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
