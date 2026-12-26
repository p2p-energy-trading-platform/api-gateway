import { Type, type Static } from 'typebox';

import { strictObject } from '../../common/validation.js';

const installationIdSchema = Type.String({
  minLength: 1,
  maxLength: 200,
  pattern: '^[A-Za-z0-9_.:-]+$', // e.g. "b6f1c2e0-4c1a-4f2e-9d3b-7a8e5c6d1f20"
});

export const registerPushTokenBodySchema = strictObject({
  installationId: installationIdSchema,
  expoToken: Type.String({ maxLength: 200, pattern: '^Expo(nent)?PushToken\\[[^\\]]+\\]$' }), // "ExponentPushToken[xxxx]"
  platform: Type.Union([Type.Literal('ios'), Type.Literal('android')]),
  appVersion: Type.Optional(Type.String({ maxLength: 50 })), // "1.4.0"
  deviceName: Type.Optional(Type.String({ maxLength: 100 })), // "Aisha's iPhone"
});

export type RegisterPushTokenBody = Static<typeof registerPushTokenBodySchema>;

export const pushTokenParamsSchema = strictObject({
  installationId: installationIdSchema,
});

export type PushTokenParams = Static<typeof pushTokenParamsSchema>;
