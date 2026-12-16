import { createClient, type Client, type Transport } from '@connectrpc/connect';
import { NotificationService } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import type { FastifyBaseLogger } from 'fastify';

import { DEFAULT_GRPC_TIMEOUT_MS } from '../deadlines.js';
import { toAppError } from '../errors.js';

type NotificationClient = Client<typeof NotificationService>;

/*
 * notification-service reads the caller from the x-gridx-user-id metadata, which the header
 * propagation interceptor sets from the verified access token.
 */
export class NotificationGrpcClient {
  private readonly client: NotificationClient;
  private readonly log: FastifyBaseLogger;
  private readonly defaultTimeoutMs: number;

  constructor(
    transport: Transport,
    log: FastifyBaseLogger,
    defaultTimeoutMs = DEFAULT_GRPC_TIMEOUT_MS,
  ) {
    this.client = createClient(NotificationService, transport);
    this.log = log;
    this.defaultTimeoutMs = defaultTimeoutMs;
  }

  async listNotifications(
    params: Parameters<NotificationClient['listNotifications']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.listNotifications(params, { timeoutMs });
    } catch (err) {
      this.log.error({ err }, 'Failed to list notifications');
      throw toAppError(err);
    }
  }

  async getUnreadCount(timeoutMs = this.defaultTimeoutMs) {
    try {
      return await this.client.getUnreadCount({}, { timeoutMs });
    } catch (err) {
      this.log.error({ err }, 'Failed to get unread count');
      throw toAppError(err);
    }
  }

  async markAsRead(
    params: Parameters<NotificationClient['markAsRead']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.markAsRead(params, { timeoutMs });
    } catch (err) {
      throw toAppError(err);
    }
  }

  async markAllAsRead(
    params: Parameters<NotificationClient['markAllAsRead']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.markAllAsRead(params, { timeoutMs });
    } catch (err) {
      throw toAppError(err);
    }
  }

  async archiveNotification(
    params: Parameters<NotificationClient['archiveNotification']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.archiveNotification(params, { timeoutMs });
    } catch (err) {
      throw toAppError(err);
    }
  }
}
