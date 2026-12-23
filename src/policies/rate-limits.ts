export interface RateLimitPolicy {
  limit: number;
  windowMs: number;
}

const ONE_MINUTE_MS = 60_000;

export const rateLimitPolicies = {
  'public-read': { limit: 100, windowMs: ONE_MINUTE_MS },
  'authenticated-read': { limit: 100, windowMs: ONE_MINUTE_MS },
  'expensive-read': { limit: 100, windowMs: ONE_MINUTE_MS },
  'authenticated-write': { limit: 100, windowMs: ONE_MINUTE_MS },
  'auth-login': { limit: 10, windowMs: ONE_MINUTE_MS },
  'auth-refresh': { limit: 10, windowMs: ONE_MINUTE_MS },
  'auth-logout': { limit: 10, windowMs: ONE_MINUTE_MS },
  'auth-email-change': { limit: 3, windowMs: ONE_MINUTE_MS },
  'auth-password-reset': { limit: 10, windowMs: ONE_MINUTE_MS },
  'auth-register': { limit: 5, windowMs: ONE_MINUTE_MS },
  'auth-email-verification': { limit: 10, windowMs: ONE_MINUTE_MS },
  'auth-resend-otp': { limit: 3, windowMs: ONE_MINUTE_MS },
  'auth-kyc-upload-url': { limit: 10, windowMs: ONE_MINUTE_MS },
  'auth-kyc-submit': { limit: 10, windowMs: ONE_MINUTE_MS },
  'auth-kyc-nic-ocr': { limit: 5, windowMs: ONE_MINUTE_MS },
  'auth-google': { limit: 20, windowMs: ONE_MINUTE_MS },
  'auth-google-exchange': { limit: 10, windowMs: ONE_MINUTE_MS },
  'registration-claim': { limit: 10, windowMs: ONE_MINUTE_MS },
  'registration-check': { limit: 10, windowMs: ONE_MINUTE_MS },
  'registration-reverify': { limit: 50, windowMs: ONE_MINUTE_MS },
  'websocket-connect': { limit: 20, windowMs: ONE_MINUTE_MS },
  'wallet-write': { limit: 20, windowMs: ONE_MINUTE_MS },
  'notification-unsubscribe': { limit: 10, windowMs: ONE_MINUTE_MS },
  // Stripe retries in bursts after an outage, from addresses shared by many accounts.
  'stripe-webhook': { limit: 300, windowMs: ONE_MINUTE_MS },
} as const satisfies Record<string, RateLimitPolicy>;

export type RateLimitPolicyName = keyof typeof rateLimitPolicies;

export const DEFAULT_RATE_LIMIT_POLICY: RateLimitPolicyName = 'public-read';
