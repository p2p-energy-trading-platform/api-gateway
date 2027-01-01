import { fromBinary } from '@bufbuild/protobuf';
import { timestampDate } from '@bufbuild/protobuf/wkt';
import {
  RealtimeUserEventSchema,
  type RealtimeUserEvent,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import type { FastifyBaseLogger } from 'fastify';

import { userTopicKey } from '../../websocket/authorization.js';
import { mapNotification } from './mapper.js';

export type UserEventResult = 'delivered' | 'no_subscribers' | 'ignored' | 'invalid';

interface UserEventMessage {
  event: string;
  payload: Record<string, unknown>;
}

export function toUserEventMessage(event: RealtimeUserEvent): UserEventMessage | null {
  const common = {
    eventId: event.eventId,
    occurredAt: event.occurredAt ? timestampDate(event.occurredAt).toISOString() : undefined,
    unreadCount: event.unreadCount,
  };

  switch (event.type) {
    case 'notification.created':
      if (!event.notification) {
        throw new Error('notification.created without a notification');
      }
      return {
        event: event.type,
        payload: { ...common, notification: mapNotification(event.notification) },
      };

    case 'notification.read':
      return {
        event: event.type,
        payload: { ...common, notificationIds: event.notificationIds },
      };

    case 'notification.all_read':
    case 'notification.unread_count': 
      return { event: event.type, payload: common };

    default:
      return null;
  }
}

export interface UserEventForwarderDeps {
  publish: (key: string, event: string, payload: unknown) => number;
  log: Pick<FastifyBaseLogger, 'warn' | 'debug'>;
}

export function createUserEventForwarder({ publish, log }: UserEventForwarderDeps) {
  return (value: Uint8Array | null): UserEventResult => {
    let event: RealtimeUserEvent;
    let message: UserEventMessage | null;

    try {
      event = fromBinary(RealtimeUserEventSchema, value ?? new Uint8Array());

      if (event.eventId === '' || event.userId === '') {
        throw new Error('event_id and user_id are required');
      }

      message = toUserEventMessage(event);
    } catch (error) {
      log.warn({ err: error }, 'Skipping an invalid realtime user event');
      return 'invalid';
    }

    if (message === null) {
      log.debug({ type: event.type }, 'Ignoring an unknown realtime user event type');
      return 'ignored';
    }

    const delivered = publish(userTopicKey(event.userId), message.event, message.payload);

    return delivered > 0 ? 'delivered' : 'no_subscribers';
  };
}
