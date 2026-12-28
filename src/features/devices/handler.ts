import { Platform } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/notification/v1/notification_pb';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { grpcDeadlinesMs } from '../../transport/grpc/deadlines.js';
import type { PushTokenParams, RegisterPushTokenBody } from './schemas.js';

const PLATFORMS: Record<RegisterPushTokenBody['platform'], Platform> = {
  ios: Platform.IOS,
  android: Platform.ANDROID,
};

export async function registerPushTokenHandler(
  request: FastifyRequest<{ Body: RegisterPushTokenBody }>,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { installationId, expoToken, platform, appVersion, deviceName } = request.body;

  await request.server.grpcClients.notification.registerPushToken(
    {
      installationId,
      expoToken,
      platform: PLATFORMS[platform],
      appVersion: appVersion ?? '',
      deviceName: deviceName ?? '',
    },
    grpcDeadlinesMs.notificationRegisterPushToken,
  );

  return reply.code(204).send();
}

export async function unregisterPushTokenHandler(
  request: FastifyRequest<{ Params: PushTokenParams }>,
  reply: FastifyReply,
): Promise<FastifyReply> {
  await request.server.grpcClients.notification.unregisterPushToken(
    { installationId: request.params.installationId },
    grpcDeadlinesMs.notificationUnregisterPushToken,
  );

  return reply.code(204).send();
}
