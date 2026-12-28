import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  loadConfig,
  parseAllowedAlgorithms,
  parseCorsOrigins,
  parseTrustProxy,
  parseFrontendBaseUrl,
} from './env.js';

const REQUIRED_ENV = {
  NODE_ENV: 'test',
  SERVICE_NAME: 'api-gateway',
  PORT: '3000',
  REDIS_URL: 'redis://localhost:6379',
};

// Every key loadConfig()/schema.ts reads from process.env. Cleared before
// each test so results never depend on a local .env file being present.
const ALL_SCHEMA_KEYS = [
  'NODE_ENV',
  'SERVICE_NAME',
  'SERVICE_VERSION',
  'HOST',
  'PORT',
  'LOG_LEVEL',
  'BODY_LIMIT_BYTES',
  'REQUEST_TIMEOUT_MS',
  'CORS_ORIGINS',
  'COOKIE_SECURE',
  'COOKIE_SAME_SITE',
  'COOKIE_DOMAIN',
  'REFRESH_COOKIE_MAX_AGE_SECONDS',
  'REDIS_URL',
  'REDIS_CONNECT_TIMEOUT_MS',
  'TRUST_PROXY',
  'RATE_LIMIT_HASH_SECRET',
  'METRICS_HOST',
  'METRICS_PORT',
  'AUTH_ISSUER',
  'AUTH_AUDIENCE',
  'AUTH_JWKS_URI',
  'AUTH_ALLOWED_ALGORITHMS',
  'AUTH_CLOCK_TOLERANCE_SECONDS',
  'AUTH_JWKS_CACHE_TTL_SECONDS',
  'AUTH_JWKS_REQUEST_TIMEOUT_MS',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_OAUTH_REDIRECT_URI',
  'MOBILE_OAUTH_REDIRECT_URI',
  'FRONTEND_BASE_URL',
  'IOT_SERVICE_GRPC_URL',
  'BILLING_SERVICE_GRPC_URL',
  'NOTIFICATION_SERVICE_GRPC_URL',
  'MARKET_SERVICE_GRPC_URL',
  'KAFKA_BROKERS',
  'KAFKA_CLIENT_ID',
  'KAFKA_GROUP_ID',
  'KAFKA_USER_EVENTS_TOPIC',
];

let originalEnv: NodeJS.ProcessEnv;

beforeEach(() => {
  originalEnv = { ...process.env };

  for (const key of ALL_SCHEMA_KEYS) {
    delete process.env[key];
  }
});

afterEach(() => {
  process.env = originalEnv;
});

function setEnv(overrides: Record<string, string | undefined>): void {
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

describe('parseFrontendBaseUrl', () => {
  const cors = ['http://localhost:3000', 'http://localhost:5173'];

  it('uses FRONTEND_BASE_URL when it is a CORS origin', () => {
    expect(
      parseFrontendBaseUrl({ FRONTEND_BASE_URL: 'http://localhost:5173', NODE_ENV: 'test' }, cors),
    ).toBe('http://localhost:5173');
  });

  it('falls back to the first CORS origin', () => {
    expect(parseFrontendBaseUrl({ NODE_ENV: 'test' }, cors)).toBe('http://localhost:3000');
  });

  it('is unset when there is no frontend URL and no CORS origin', () => {
    expect(parseFrontendBaseUrl({ NODE_ENV: 'test' }, [])).toBeUndefined();
  });

  it('refuses a FRONTEND_BASE_URL the gateway does not trust', () => {
    expect(() =>
      parseFrontendBaseUrl({ FRONTEND_BASE_URL: 'https://evil.example', NODE_ENV: 'test' }, cors),
    ).toThrowError(/FRONTEND_BASE_URL/);
  });
});

describe('loadConfig: frontend URL', () => {
  it('uses the same web app address for the wallet and the unsubscribe page', () => {
    setEnv({ ...REQUIRED_ENV, CORS_ORIGINS: 'http://localhost:3000,http://localhost:5173' });

    const config = loadConfig();

    expect(config.frontend.baseUrl).toBe('http://localhost:3000');
    expect(config.wallet.depositReturnBaseUrl).toBe('http://localhost:3000');
  });
});

describe('loadConfig: billing service', () => {
  it('defaults the billing gRPC URL to the in-cluster service', () => {
    setEnv({ ...REQUIRED_ENV });

    expect(loadConfig().grpc.billingServiceUrl).toBe('http://billing-wallet-service:50051');
  });

  it('reads BILLING_SERVICE_GRPC_URL', () => {
    setEnv({ ...REQUIRED_ENV, BILLING_SERVICE_GRPC_URL: 'http://localhost:50062' });

    expect(loadConfig().grpc.billingServiceUrl).toBe('http://localhost:50062');
  });

  it('rejects an empty BILLING_SERVICE_GRPC_URL', () => {
    setEnv({ ...REQUIRED_ENV, BILLING_SERVICE_GRPC_URL: '' });

    expect(() => loadConfig()).toThrowError(/BILLING_SERVICE_GRPC_URL/);
  });
});

describe('loadConfig: kafka', () => {
  it('turns live notifications off when KAFKA_BROKERS is not set', () => {
    setEnv({ ...REQUIRED_ENV });

    expect(loadConfig().kafka).toEqual({
      brokers: [],
      clientId: 'gridx-api-gateway',
      groupId: 'gridx-api-gateway',
      userEventsTopic: 'realtime.user-events.v1',
    });
  });

  it('splits KAFKA_BROKERS into a list', () => {
    setEnv({ ...REQUIRED_ENV, KAFKA_BROKERS: 'kafka-1:29092, kafka-2:29092' });

    expect(loadConfig().kafka.brokers).toEqual(['kafka-1:29092', 'kafka-2:29092']);
  });
});

describe('loadConfig: notification service', () => {
  it('defaults the notification gRPC URL to the in-cluster service', () => {
    setEnv({ ...REQUIRED_ENV });

    expect(loadConfig().grpc.notificationServiceUrl).toBe('http://notification-service:50051');
  });

  it('reads NOTIFICATION_SERVICE_GRPC_URL', () => {
    setEnv({ ...REQUIRED_ENV, NOTIFICATION_SERVICE_GRPC_URL: 'http://localhost:50057' });

    expect(loadConfig().grpc.notificationServiceUrl).toBe('http://localhost:50057');
  });

  it('rejects an empty NOTIFICATION_SERVICE_GRPC_URL', () => {
    setEnv({ ...REQUIRED_ENV, NOTIFICATION_SERVICE_GRPC_URL: '' });

    expect(() => loadConfig()).toThrowError(/NOTIFICATION_SERVICE_GRPC_URL/);
  });
});

describe('loadConfig: IoT service', () => {
  it('defaults the IoT gRPC URL to the in-cluster service', () => {
    setEnv(REQUIRED_ENV);

    expect(loadConfig().grpc.iotServiceUrl).toBe('http://iot-ingestion-dispatch:50051');
  });

  it('reads IOT_SERVICE_GRPC_URL', () => {
    setEnv({ ...REQUIRED_ENV, IOT_SERVICE_GRPC_URL: 'http://localhost:50061' });

    expect(loadConfig().grpc.iotServiceUrl).toBe('http://localhost:50061');
  });

  it('rejects an empty IOT_SERVICE_GRPC_URL', () => {
    setEnv({ ...REQUIRED_ENV, IOT_SERVICE_GRPC_URL: '' });

    expect(() => loadConfig()).toThrowError(/IOT_SERVICE_GRPC_URL/);
  });
});

describe('loadConfig', () => {
  it('loads successfully with all required env vars present', () => {
    setEnv(REQUIRED_ENV);

    const config = loadConfig();

    expect(config.nodeEnv).toBe('test');
    expect(config.service.name).toBe('api-gateway');
    expect(config.http.port).toBe(3000);
    expect(config.redis.url).toBe('redis://localhost:6379');
  });

  it('applies documented defaults for optional env vars', () => {
    setEnv(REQUIRED_ENV);

    const config = loadConfig();

    expect(config.http.host).toBe('0.0.0.0');
    expect(config.logging.level).toBe('info');
    expect(config.cors.origins).toEqual(['http://localhost:5173']);
    expect(config.cookies).toEqual({
      secure: true,
      sameSite: 'lax',
      refreshMaxAgeSeconds: 2_592_000,
    });
  });

  it('rejects insecure cookies in production', () => {
    setEnv({
      ...REQUIRED_ENV,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://app.gridx.io',
      COOKIE_SECURE: 'false',
    });

    expect(() => loadConfig()).toThrowError(/COOKIE_SECURE/);
  });

  it('rejects SameSite none without secure cookies', () => {
    setEnv({ ...REQUIRED_ENV, COOKIE_SECURE: 'false', COOKIE_SAME_SITE: 'none' });

    expect(() => loadConfig()).toThrowError(/COOKIE_SAME_SITE/);
  });

  it('throws a clear error when a required env var is missing', () => {
    setEnv({ ...REQUIRED_ENV, REDIS_URL: undefined });

    expect(() => loadConfig()).toThrowError(/REDIS_URL/);
  });

  it('throws when NODE_ENV is not one of the allowed values', () => {
    setEnv({ ...REQUIRED_ENV, NODE_ENV: 'staging' });

    expect(() => loadConfig()).toThrowError(/NODE_ENV/);
  });

  it('throws when PORT is out of the allowed range', () => {
    setEnv({ ...REQUIRED_ENV, PORT: '70000' });

    expect(() => loadConfig()).toThrowError(/PORT/);
  });

  it('splits and trims comma-separated CORS_ORIGINS', () => {
    setEnv({
      ...REQUIRED_ENV,
      CORS_ORIGINS: 'http://localhost:5173, http://localhost:4000 ,http://example.com',
    });

    const config = loadConfig();

    expect(config.cors.origins).toEqual([
      'http://localhost:5173',
      'http://localhost:4000',
      'http://example.com',
    ]);
  });

  it.each(['', 'localhost:6379', 'http://localhost:6379'])(
    'throws when REDIS_URL is "%s"',
    (redisUrl) => {
      setEnv({ ...REQUIRED_ENV, REDIS_URL: redisUrl });

      expect(() => loadConfig()).toThrowError(/REDIS_URL/);
    },
  );

  it('accepts a TLS rediss:// REDIS_URL', () => {
    setEnv({ ...REQUIRED_ENV, REDIS_URL: 'rediss://user:pass@redis.internal:6380' });

    expect(loadConfig().redis.url).toBe('rediss://user:pass@redis.internal:6380');
  });

  it.each(['SERVICE_NAME', 'HOST'])('throws when %s is empty', (key) => {
    setEnv({ ...REQUIRED_ENV, [key]: '' });

    expect(() => loadConfig()).toThrowError(new RegExp(key));
  });
});

describe('parseCorsOrigins', () => {
  it.each([
    ['*', /wildcard/],
    ['http://localhost:5173,*', /wildcard/],
    [' , ', /at least one origin/],
    ['localhost:5173', /http or https/],
    ['not a url', /invalid origin/],
    ['ftp://example.com', /http or https/],
    ['http://localhost:5173/', /trailing slash/],
    ['https://app.gridx.io/dashboard', /path/],
  ])('rejects "%s"', (raw, message) => {
    expect(() => parseCorsOrigins(raw, 'development')).toThrowError(message);
  });

  it('rejects http origins in production', () => {
    expect(() => parseCorsOrigins('http://app.gridx.io', 'production')).toThrowError(/https/);
  });

  it('accepts https origins in production', () => {
    expect(parseCorsOrigins('https://app.gridx.io, https://m.gridx.io', 'production')).toEqual([
      'https://app.gridx.io',
      'https://m.gridx.io',
    ]);
  });

  it('makes loadConfig fail on an invalid origin', () => {
    setEnv({ ...REQUIRED_ENV, CORS_ORIGINS: '*' });

    expect(() => loadConfig()).toThrowError(/CORS_ORIGINS/);
  });
});

describe('parseTrustProxy', () => {
  it.each([
    ['', false],
    ['false', false],
    ['0', false],
    ['10.0.0.1', ['10.0.0.1']],
    ['10.0.0.0/8, 192.168.1.10', ['10.0.0.0/8', '192.168.1.10']],
    ['2001:db8::/32', ['2001:db8::/32']],
  ])('parses "%s"', (raw, expected) => {
    expect(parseTrustProxy(raw)).toEqual(expected);
  });

  it('rejects "true" because any client could fake its IP', () => {
    expect(() => parseTrustProxy('true')).toThrowError(/fake its IP/);
  });

  it.each(['1', '2'])('rejects hop count "%s"', (raw) => {
    expect(() => parseTrustProxy(raw)).toThrowError(/not a hop count/);
  });

  it.each(['proxy.local', '10.0.0.0/33', '2001:db8::/129', '10.0.0.1/abc'])(
    'rejects invalid entry "%s"',
    (raw) => {
      expect(() => parseTrustProxy(raw)).toThrowError(/TRUST_PROXY/);
    },
  );
});

describe('metrics config', () => {
  it('defaults to an internal-only host and port 9464', () => {
    setEnv(REQUIRED_ENV);

    const config = loadConfig();

    expect(config.metrics.host).toBe('127.0.0.1');
    expect(config.metrics.port).toBe(9464);
  });

  it('throws when METRICS_PORT is out of range', () => {
    setEnv({ ...REQUIRED_ENV, METRICS_PORT: '70000' });

    expect(() => loadConfig()).toThrowError(/METRICS_PORT/);
  });
});

describe('rate-limit config', () => {
  it('defaults to not trusting proxies', () => {
    setEnv(REQUIRED_ENV);

    expect(loadConfig().http.trustProxy).toBe(false);
  });

  it('rejects a hash secret shorter than 16 characters', () => {
    setEnv({ ...REQUIRED_ENV, RATE_LIMIT_HASH_SECRET: 'short' });

    expect(() => loadConfig()).toThrowError(/RATE_LIMIT_HASH_SECRET/);
  });

  it('accepts a real hash secret in production', () => {
    setEnv({
      ...REQUIRED_ENV,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://app.gridx.io',
      RATE_LIMIT_HASH_SECRET: 'a-real-production-secret-value',
    });

    expect(loadConfig().rateLimit.hashSecret).toBe('a-real-production-secret-value');
  });
});

describe('auth config', () => {
  it('defaults to the local auth-service settings and EdDSA', () => {
    setEnv(REQUIRED_ENV);

    const { auth } = loadConfig();

    expect(auth.issuer).toBe('http://auth-service:3000');
    expect(auth.audience).toBe('gridx-api');
    expect(auth.jwksUri).toBe('http://auth-service:3000/.well-known/jwks.json');
    expect(auth.allowedAlgorithms).toEqual(['EdDSA']);
  });

  it('throws when AUTH_JWKS_URI is not an http(s) URL', () => {
    setEnv({ ...REQUIRED_ENV, AUTH_JWKS_URI: 'auth-service/jwks.json' });

    expect(() => loadConfig()).toThrowError(/AUTH_JWKS_URI/);
  });
});

describe('parseAllowedAlgorithms', () => {
  it('parses a comma-separated list', () => {
    expect(parseAllowedAlgorithms('EdDSA, ES256')).toEqual(['EdDSA', 'ES256']);
  });

  it.each(['EDDSA', 'HS256', 'none', ''])('rejects "%s"', (raw) => {
    expect(() => parseAllowedAlgorithms(raw)).toThrowError(/AUTH_ALLOWED_ALGORITHMS/);
  });
});

describe('Google sign-in config', () => {
  const GOOGLE_ENV = {
    GOOGLE_CLIENT_ID: 'client-id.apps.googleusercontent.com',
    GOOGLE_OAUTH_REDIRECT_URI: 'http://localhost:8000/api/v1/auth/google/callback',
    FRONTEND_BASE_URL: 'http://localhost:3000',
    CORS_ORIGINS: 'http://localhost:3000',
  };

  it('is disabled when none of the Google settings are set', () => {
    setEnv(REQUIRED_ENV);

    expect(loadConfig().googleOAuth).toBeUndefined();
  });

  it('loads when all Google settings are set', () => {
    setEnv({ ...REQUIRED_ENV, ...GOOGLE_ENV });

    expect(loadConfig().googleOAuth).toEqual({
      clientId: 'client-id.apps.googleusercontent.com',
      redirectUri: 'http://localhost:8000/api/v1/auth/google/callback',
      frontendBaseUrl: 'http://localhost:3000',
    });
  });

  it.each(['GOOGLE_CLIENT_ID', 'GOOGLE_OAUTH_REDIRECT_URI', 'FRONTEND_BASE_URL'])(
    'requires all Google settings together (missing %s)',
    (missing) => {
      setEnv({ ...REQUIRED_ENV, ...GOOGLE_ENV, [missing]: undefined });

      expect(() => loadConfig()).toThrowError(/must be set together/);
    },
  );

  it('rejects a redirect URI that is not the gateway callback', () => {
    setEnv({
      ...REQUIRED_ENV,
      ...GOOGLE_ENV,
      GOOGLE_OAUTH_REDIRECT_URI: 'http://localhost:8000/somewhere-else',
    });

    expect(() => loadConfig()).toThrowError(/api\/v1\/auth\/google\/callback/);
  });

  it('rejects a frontend URL that is not a trusted CORS origin', () => {
    setEnv({ ...REQUIRED_ENV, ...GOOGLE_ENV, FRONTEND_BASE_URL: 'https://evil.example.com' });

    expect(() => loadConfig()).toThrowError(/FRONTEND_BASE_URL must be one of CORS_ORIGINS/);
  });

  it('loads the mobile redirect URI when set', () => {
    setEnv({ ...REQUIRED_ENV, ...GOOGLE_ENV, MOBILE_OAUTH_REDIRECT_URI: 'gridx://auth/google' });

    expect(loadConfig().googleOAuth?.mobileRedirectUri).toBe('gridx://auth/google');
  });

  it('leaves mobile sign-in off when the mobile redirect URI is not set', () => {
    setEnv({ ...REQUIRED_ENV, ...GOOGLE_ENV });

    expect(loadConfig().googleOAuth?.mobileRedirectUri).toBeUndefined();
  });

  it('requires the other Google settings for mobile sign-in', () => {
    setEnv({ ...REQUIRED_ENV, MOBILE_OAUTH_REDIRECT_URI: 'gridx://auth/google' });

    expect(() => loadConfig()).toThrowError(/MOBILE_OAUTH_REDIRECT_URI requires/);
  });

  it.each(['javascript:alert(1)', 'data:text/html,hi', 'not a url'])(
    'rejects the mobile redirect URI "%s"',
    (uri) => {
      setEnv({ ...REQUIRED_ENV, ...GOOGLE_ENV, MOBILE_OAUTH_REDIRECT_URI: uri });

      expect(() => loadConfig()).toThrowError(/MOBILE_OAUTH_REDIRECT_URI/);
    },
  );
});

describe('loadConfig: market service', () => {
  it('defaults to the in-cluster market ticker service', () => {
    setEnv(REQUIRED_ENV);
    expect(loadConfig().grpc.marketServiceUrl).toBe('http://market-ticker-service:50051');
  });

  it('reads MARKET_SERVICE_GRPC_URL', () => {
    setEnv({ ...REQUIRED_ENV, MARKET_SERVICE_GRPC_URL: 'http://localhost:50071' });
    expect(loadConfig().grpc.marketServiceUrl).toBe('http://localhost:50071');
  });

  it('rejects an empty MARKET_SERVICE_GRPC_URL', () => {
    setEnv({ ...REQUIRED_ENV, MARKET_SERVICE_GRPC_URL: '' });
    expect(() => loadConfig()).toThrowError(/MARKET_SERVICE_GRPC_URL/);
  });
});
