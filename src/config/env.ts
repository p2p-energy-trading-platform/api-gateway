import 'dotenv/config';
import { isIP } from 'node:net';
import envSchema from 'env-schema';
import { envSchema as schema } from './schema.js';
import type { AppConfig, CookieSameSite, NodeEnvironment, TrustProxy } from './types.js';

interface RawEnvironment {
  NODE_ENV: NodeEnvironment;
  SERVICE_NAME: string;
  SERVICE_VERSION: string;
  HOST: string;
  PORT: number;
  LOG_LEVEL: string;
  BODY_LIMIT_BYTES: number;
  REQUEST_TIMEOUT_MS: number;
  CORS_ORIGINS: string;
  WS_MAX_CONNECTION_AGE_MS: number;
  IOT_LIVE_STREAM_TIMEOUT_MS: number;
  IOT_LIVE_IDLE_GRACE_MS: number;
  COOKIE_SECURE: boolean;
  COOKIE_SAME_SITE: CookieSameSite;
  COOKIE_DOMAIN?: string;
  REFRESH_COOKIE_MAX_AGE_SECONDS: number;
  REDIS_URL: string;
  REDIS_CONNECT_TIMEOUT_MS: number;
  TRUST_PROXY: string;
  RATE_LIMIT_HASH_SECRET: string;
  METRICS_HOST: string;
  METRICS_PORT: number;
  AUTH_SERVICE_GRPC_URL: string;
  IOT_SERVICE_GRPC_URL: string;
  BILLING_SERVICE_GRPC_URL: string;
  NOTIFICATION_SERVICE_GRPC_URL: string;
  MARKET_SERVICE_GRPC_URL: string;
  KAFKA_BROKERS: string;
  KAFKA_CLIENT_ID: string;
  KAFKA_GROUP_ID: string;
  KAFKA_USER_EVENTS_TOPIC: string;
  GRPC_DEFAULT_TIMEOUT_MS: number;
  GRPC_TLS_ENABLED: boolean;
  GRPC_TLS_CA_PATH?: string;
  GRPC_TLS_CERT_PATH?: string;
  GRPC_TLS_KEY_PATH?: string;
  AUTH_ISSUER: string;
  AUTH_AUDIENCE: string;
  AUTH_JWKS_URI: string;
  AUTH_ALLOWED_ALGORITHMS: string;
  AUTH_CLOCK_TOLERANCE_SECONDS: number;
  AUTH_JWKS_CACHE_TTL_SECONDS: number;
  AUTH_JWKS_REQUEST_TIMEOUT_MS: number;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_OAUTH_REDIRECT_URI?: string;
  FRONTEND_BASE_URL?: string;
  MOBILE_OAUTH_REDIRECT_URI?: string;
}

const SUPPORTED_JWT_ALGORITHMS = ['EdDSA', 'ES256', 'RS256'];

export function parseCorsOrigins(raw: string, nodeEnv: NodeEnvironment): string[] {
  const origins = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error('CORS_ORIGINS must contain at least one origin.');
  }

  for (const origin of origins) {
    if (origin === '*') {
      throw new Error('CORS_ORIGINS must not contain a wildcard (*).');
    }

    let url: URL;

    try {
      url = new URL(origin);
    } catch {
      throw new Error(`CORS_ORIGINS contains an invalid origin: "${origin}".`);
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`CORS_ORIGINS origin must use http or https: "${origin}".`);
    }

    if (url.origin !== origin) {
      throw new Error(
        `CORS_ORIGINS origin must not include a path or trailing slash: "${origin}" (use "${url.origin}").`,
      );
    }

    if (nodeEnv === 'production' && url.protocol !== 'https:') {
      throw new Error(`CORS_ORIGINS origin must use https in production: "${origin}".`);
    }
  }

  return origins;
}

export function parseTrustProxy(raw: string): TrustProxy {
  const value = raw.trim();

  if (value === '' || value === 'false' || value === '0') {
    return false;
  }

  if (value === 'true') {
    throw new Error(
      'TRUST_PROXY=true would let any client fake its IP. List the proxy IPs/CIDRs instead.',
    );
  }

  if (/^[0-9]+$/.test(value)) {
    throw new Error('TRUST_PROXY must list proxy IPs/CIDRs, not a hop count.');
  }

  const proxies = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  for (const proxy of proxies) {
    const [address = '', prefix] = proxy.split('/');
    const family = isIP(address);
    const maxPrefix = family === 6 ? 128 : 32;

    const validPrefix =
      prefix === undefined || (/^[0-9]+$/.test(prefix) && Number(prefix) <= maxPrefix);

    if (family === 0 || !validPrefix) {
      throw new Error(`TRUST_PROXY contains an invalid IP or CIDR: "${proxy}".`);
    }
  }

  return proxies;
}

export function parseAllowedAlgorithms(raw: string): string[] {
  const algorithms = raw
    .split(',')
    .map((algorithm) => algorithm.trim())
    .filter(Boolean);

  if (algorithms.length === 0) {
    throw new Error('AUTH_ALLOWED_ALGORITHMS must contain at least one algorithm.');
  }

  for (const algorithm of algorithms) {
    if (!SUPPORTED_JWT_ALGORITHMS.includes(algorithm)) {
      throw new Error(
        `AUTH_ALLOWED_ALGORITHMS contains an unsupported algorithm: "${algorithm}" (supported: ${SUPPORTED_JWT_ALGORITHMS.join(', ')}).`,
      );
    }
  }

  return algorithms;
}

/*
 * The web app the gateway sends browsers to (Stripe Checkout return, unsubscribe page):
 * FRONTEND_BASE_URL, or the first CORS origin when that is not set. Either way it must be an
 * origin the gateway already trusts.
 */
export function parseFrontendBaseUrl(
  env: Pick<RawEnvironment, 'FRONTEND_BASE_URL' | 'NODE_ENV'>,
  corsOrigins: string[],
): string | undefined {
  const frontendBaseUrl = env.FRONTEND_BASE_URL?.trim() ?? '';
  if (!frontendBaseUrl) {
    return corsOrigins[0];
  }

  const [origin] = parseCorsOrigins(frontendBaseUrl, env.NODE_ENV);
  if (origin === undefined || !corsOrigins.includes(origin)) {
    throw new Error(`FRONTEND_BASE_URL must be one of CORS_ORIGINS: "${frontendBaseUrl}".`);
  }

  return origin;
}

export function parseGoogleOAuthConfig(
  env: Pick<
    RawEnvironment,
    | 'GOOGLE_CLIENT_ID'
    | 'GOOGLE_OAUTH_REDIRECT_URI'
    | 'FRONTEND_BASE_URL'
    | 'MOBILE_OAUTH_REDIRECT_URI'
    | 'NODE_ENV'
  >,
  corsOrigins: string[],
): AppConfig['googleOAuth'] {
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const redirectUri = env.GOOGLE_OAUTH_REDIRECT_URI?.trim() ?? '';
  const frontendBaseUrl = env.FRONTEND_BASE_URL?.trim() ?? '';
  const mobileRedirectUri = env.MOBILE_OAUTH_REDIRECT_URI?.trim() ?? '';

  if (!clientId && !redirectUri && !frontendBaseUrl) {
    if (mobileRedirectUri) {
      throw new Error(
        'MOBILE_OAUTH_REDIRECT_URI requires GOOGLE_CLIENT_ID, GOOGLE_OAUTH_REDIRECT_URI and FRONTEND_BASE_URL.',
      );
    }

    return undefined;
  }

  if (!clientId || !redirectUri || !frontendBaseUrl) {
    throw new Error(
      'GOOGLE_CLIENT_ID, GOOGLE_OAUTH_REDIRECT_URI and FRONTEND_BASE_URL must be set together.',
    );
  }

  let redirect: URL;
  try {
    redirect = new URL(redirectUri);
  } catch {
    throw new Error(`GOOGLE_OAUTH_REDIRECT_URI is not a valid URL: "${redirectUri}".`);
  }

  if (!redirect.pathname.endsWith('/api/v1/auth/google/callback')) {
    throw new Error('GOOGLE_OAUTH_REDIRECT_URI must point to /api/v1/auth/google/callback.');
  }

  if (env.NODE_ENV === 'production' && redirect.protocol !== 'https:') {
    throw new Error('GOOGLE_OAUTH_REDIRECT_URI must use https in production.');
  }

  // Users are only ever sent back to the frontend the gateway already trusts.
  const [frontendOrigin] = parseCorsOrigins(frontendBaseUrl, env.NODE_ENV);

  if (frontendOrigin === undefined || !corsOrigins.includes(frontendOrigin)) {
    throw new Error(`FRONTEND_BASE_URL must be one of CORS_ORIGINS: "${frontendBaseUrl}".`);
  }

  return {
    clientId,
    redirectUri,
    frontendBaseUrl: frontendOrigin,
    ...(mobileRedirectUri
      ? { mobileRedirectUri: parseMobileRedirectUri(mobileRedirectUri, env.NODE_ENV) }
      : {}),
  };
}

const UNSAFE_MOBILE_REDIRECT_PROTOCOLS = ['javascript:', 'data:', 'file:', 'vbscript:', 'blob:'];

/*
 * The app's deep link (e.g. gridx://auth/google), or exp://… while developing in Expo Go.
 * It comes only from config, never from the request, so sign-in results go only to this app link.
 */
function parseMobileRedirectUri(value: string, nodeEnv: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`MOBILE_OAUTH_REDIRECT_URI is not a valid URL: "${value}".`);
  }

  if (UNSAFE_MOBILE_REDIRECT_PROTOCOLS.includes(url.protocol)) {
    throw new Error(`MOBILE_OAUTH_REDIRECT_URI must not use the ${url.protocol} scheme.`);
  }

  if (nodeEnv === 'production' && url.protocol === 'http:') {
    throw new Error('MOBILE_OAUTH_REDIRECT_URI must not use http in production.');
  }

  return value;
}

function validateCookieConfig(env: RawEnvironment): void {
  if (env.COOKIE_SAME_SITE === 'none' && !env.COOKIE_SECURE) {
    throw new Error('COOKIE_SAME_SITE=none requires COOKIE_SECURE=true.');
  }

  if (env.NODE_ENV === 'production' && !env.COOKIE_SECURE) {
    throw new Error('COOKIE_SECURE=false is not allowed in production.');
  }
}

export function loadConfig(): AppConfig {
  const env = envSchema<RawEnvironment>({
    schema,
    dotenv: false,
  });

  validateCookieConfig(env);

  const corsOrigins = parseCorsOrigins(env.CORS_ORIGINS, env.NODE_ENV);
  const frontendBaseUrl = parseFrontendBaseUrl(env, corsOrigins);

  return Object.freeze({
    nodeEnv: env.NODE_ENV,

    service: {
      name: env.SERVICE_NAME,
      version: env.SERVICE_VERSION,
    },

    http: {
      host: env.HOST,
      port: env.PORT,
      bodyLimitBytes: env.BODY_LIMIT_BYTES,
      requestTimeoutMs: env.REQUEST_TIMEOUT_MS,
      trustProxy: parseTrustProxy(env.TRUST_PROXY),
    },

    logging: {
      level: env.LOG_LEVEL,
    },

    cors: {
      origins: corsOrigins,
    },

    websocket: {
      maxConnectionAgeMs: env.WS_MAX_CONNECTION_AGE_MS,
    },

    frontend: { baseUrl: frontendBaseUrl },
    wallet: { depositReturnBaseUrl: frontendBaseUrl },
    iotLive: {
      streamTimeoutMs: env.IOT_LIVE_STREAM_TIMEOUT_MS,
      idleGraceMs: env.IOT_LIVE_IDLE_GRACE_MS,
    },

    cookies: {
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SAME_SITE,
      domain: env.COOKIE_DOMAIN,
      refreshMaxAgeSeconds: env.REFRESH_COOKIE_MAX_AGE_SECONDS,
    },

    redis: {
      url: env.REDIS_URL,
      connectTimeoutMs: env.REDIS_CONNECT_TIMEOUT_MS,
    },

    rateLimit: {
      hashSecret: env.RATE_LIMIT_HASH_SECRET,
    },

    metrics: {
      host: env.METRICS_HOST,
      port: env.METRICS_PORT,
    },

    kafka: {
      brokers: env.KAFKA_BROKERS.split(',')
        .map((broker) => broker.trim())
        .filter(Boolean),
      clientId: env.KAFKA_CLIENT_ID,
      groupId: env.KAFKA_GROUP_ID,
      userEventsTopic: env.KAFKA_USER_EVENTS_TOPIC,
    },

    grpc: {
      authServiceUrl: env.AUTH_SERVICE_GRPC_URL,
      iotServiceUrl: env.IOT_SERVICE_GRPC_URL,
      billingServiceUrl: env.BILLING_SERVICE_GRPC_URL,
      notificationServiceUrl: env.NOTIFICATION_SERVICE_GRPC_URL,
      marketServiceUrl: env.MARKET_SERVICE_GRPC_URL,
      defaultTimeoutMs: env.GRPC_DEFAULT_TIMEOUT_MS,
      tls: {
        enabled: env.GRPC_TLS_ENABLED,
        caPath: env.GRPC_TLS_CA_PATH,
        certPath: env.GRPC_TLS_CERT_PATH,
        keyPath: env.GRPC_TLS_KEY_PATH,
      },
    },

    auth: {
      issuer: env.AUTH_ISSUER,
      audience: env.AUTH_AUDIENCE,
      jwksUri: env.AUTH_JWKS_URI,
      allowedAlgorithms: parseAllowedAlgorithms(env.AUTH_ALLOWED_ALGORITHMS),
      clockToleranceSeconds: env.AUTH_CLOCK_TOLERANCE_SECONDS,
      jwksCacheTtlSeconds: env.AUTH_JWKS_CACHE_TTL_SECONDS,
      jwksRequestTimeoutMs: env.AUTH_JWKS_REQUEST_TIMEOUT_MS,
    },

    googleOAuth: parseGoogleOAuthConfig(env, corsOrigins),
  });
}
