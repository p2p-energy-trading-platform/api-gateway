export const envSchema = {
  type: 'object',

  required: ['NODE_ENV', 'SERVICE_NAME', 'PORT', 'REDIS_URL'],

  properties: {
    NODE_ENV: {
      type: 'string',
      enum: ['development', 'test', 'production'],
    },

    SERVICE_NAME: {
      type: 'string',
      minLength: 1,
      default: 'api-gateway',
    },

    SERVICE_VERSION: {
      type: 'string',
      default: 'development',
    },

    HOST: {
      type: 'string',
      minLength: 1,
      default: '0.0.0.0',
    },

    PORT: {
      type: 'integer',
      minimum: 1,
      maximum: 65535,
      default: 3000,
    },

    LOG_LEVEL: {
      type: 'string',
      enum: ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'],
      default: 'info',
    },

    BODY_LIMIT_BYTES: {
      type: 'integer',
      minimum: 1024,
      default: 1048576,
    },

    REQUEST_TIMEOUT_MS: {
      type: 'integer',
      minimum: 100,
      default: 10000,
    },

    CORS_ORIGINS: {
      type: 'string',
      default: 'http://localhost:5173',
    },

    // Each StreamHouseLive stream to the IoT service is reopened after this long.
    IOT_LIVE_STREAM_TIMEOUT_MS: {
      type: 'integer',
      minimum: 60000,
      default: 1800000,
    },

    // An unwatched house's live stream stays open this long in case a client comes back.
    IOT_LIVE_IDLE_GRACE_MS: {
      type: 'integer',
      minimum: 0,
      default: 10000,
    },

    // The access-token lifetime: a WebSocket must reauthenticate this often (±10%).
    WS_MAX_CONNECTION_AGE_MS: {
      type: 'integer',
      minimum: 60000,
      default: 900000,
    },

    COOKIE_SECURE: {
      type: 'boolean',
      default: true,
    },

    COOKIE_SAME_SITE: {
      type: 'string',
      enum: ['lax', 'strict', 'none'],
      default: 'lax',
    },

    COOKIE_DOMAIN: {
      type: 'string',
      minLength: 1,
    },

    REFRESH_COOKIE_MAX_AGE_SECONDS: {
      type: 'integer',
      minimum: 1,
      default: 2592000,
    },

    REDIS_URL: {
      type: 'string',
      pattern: '^rediss?://.+',
    },

    REDIS_CONNECT_TIMEOUT_MS: {
      type: 'integer',
      minimum: 100,
      default: 2000,
    },

    TRUST_PROXY: {
      type: 'string',
      default: 'false',
    },

    RATE_LIMIT_HASH_SECRET: {
      type: 'string',
      minLength: 16,
    },

    METRICS_HOST: {
      type: 'string',
      minLength: 1,
      default: '127.0.0.1',
    },

    METRICS_PORT: {
      type: 'integer',
      minimum: 1,
      maximum: 65535,
      default: 9464,
    },

    AUTH_SERVICE_GRPC_URL: {
      type: 'string',
      minLength: 1,
      default: 'http://auth-service:50051',
    },

    IOT_SERVICE_GRPC_URL: {
      type: 'string',
      minLength: 1,
      default: 'http://iot-ingestion-dispatch:50051',
    },

    BILLING_SERVICE_GRPC_URL: {
      type: 'string',
      minLength: 1,
      default: 'http://billing-wallet-service:50051',
    },

    KAFKA_BROKERS: {
      type: 'string',
      default: '',
    },

    KAFKA_CLIENT_ID: {
      type: 'string',
      minLength: 1,
      default: 'gridx-api-gateway',
    },

    KAFKA_GROUP_ID: {
      type: 'string',
      minLength: 1,
      default: 'gridx-api-gateway',
    },

    KAFKA_USER_EVENTS_TOPIC: {
      type: 'string',
      minLength: 1,
      default: 'realtime.user-events.v1',
    },

    NOTIFICATION_SERVICE_GRPC_URL: {
      type: 'string',
      minLength: 1,
      default: 'http://notification-service:50051',
    },

    MARKET_SERVICE_GRPC_URL: {
      type: 'string',
      minLength: 1,
      default: 'http://market-ticker-service:50051',
    },

    AUTH_ISSUER: {
      type: 'string',
      minLength: 1,
      default: 'http://auth-service:3000',
    },

    AUTH_AUDIENCE: {
      type: 'string',
      minLength: 1,
      default: 'gridx-api',
    },

    AUTH_JWKS_URI: {
      type: 'string',
      pattern: '^https?://.+',
      default: 'http://auth-service:3000/.well-known/jwks.json',
    },

    AUTH_ALLOWED_ALGORITHMS: {
      type: 'string',
      default: 'EdDSA',
    },

    AUTH_CLOCK_TOLERANCE_SECONDS: {
      type: 'integer',
      minimum: 0,
      maximum: 300,
      default: 5,
    },

    AUTH_JWKS_CACHE_TTL_SECONDS: {
      type: 'integer',
      minimum: 30,
      default: 300,
    },

    AUTH_JWKS_REQUEST_TIMEOUT_MS: {
      type: 'integer',
      minimum: 100,
      default: 2000,
    },

    GRPC_DEFAULT_TIMEOUT_MS: {
      type: 'integer',
      minimum: 100,
      default: 5000,
    },

    GRPC_TLS_ENABLED: {
      type: 'boolean',
      default: false,
    },

    GRPC_TLS_CA_PATH: {
      type: 'string',
    },

    GRPC_TLS_CERT_PATH: {
      type: 'string',
    },

    GRPC_TLS_KEY_PATH: {
      type: 'string',
    },

    GOOGLE_CLIENT_ID: {
      type: 'string',
    },

    GOOGLE_OAUTH_REDIRECT_URI: {
      type: 'string',
    },

    FRONTEND_BASE_URL: {
      type: 'string',
    },

    MOBILE_OAUTH_REDIRECT_URI: {
      type: 'string',
    },
  },
} as const;
