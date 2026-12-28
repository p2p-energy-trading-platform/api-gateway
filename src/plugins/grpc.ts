import fp from 'fastify-plugin';
import type { FastifyPluginAsync } from 'fastify';
import { createGrpcTransport } from '@connectrpc/connect-node';
import { createTlsClientOptions } from '../transport/grpc/credentials.js';
import { createHeaderPropagationInterceptor } from '../transport/grpc/metadata.js';
import { AuthGrpcClient } from '../transport/grpc/clients/auth-client.js';
import { RegistrationGrpcClient } from '../transport/grpc/clients/registration-client.js';
import { IotGrpcClient } from '../transport/grpc/clients/iot-client.js';
import { WalletGrpcClient } from '../transport/grpc/clients/wallet-client.js';
import { NotificationGrpcClient } from '../transport/grpc/clients/notification-client.js';
import { MarketGrpcClient } from '../transport/grpc/clients/market-client.js';

export interface GrpcClients {
  auth: AuthGrpcClient;
  registration: RegistrationGrpcClient;
  iot: IotGrpcClient;
  wallet: WalletGrpcClient;
  notification: NotificationGrpcClient;
  market: MarketGrpcClient;
}

const grpcPlugin: FastifyPluginAsync = fp(async (fastify) => {
  const tlsOptions = createTlsClientOptions(fastify.config['grpc']['tls']);

  const authTransport = createGrpcTransport({
    baseUrl: fastify.config.grpc.authServiceUrl,
    ...(tlsOptions ? { nodeOptions: tlsOptions } : {}),
    interceptors: [
      createHeaderPropagationInterceptor(() => {
        // Retrieve current context from request store if available
        return fastify.requestContext?.get?.('tracing');
      }),
    ],
  });

  const registraionTransport = createGrpcTransport({
    baseUrl: fastify.config.grpc.iotServiceUrl,
    ...(tlsOptions ? { nodeOptions: tlsOptions } : {}),
    interceptors: [
      createHeaderPropagationInterceptor(() => {
        return fastify.requestContext?.get?.('tracing');
      }),
    ],
  });

  const iotTransport = createGrpcTransport({
    baseUrl: fastify.config.grpc.iotServiceUrl,
    ...(tlsOptions ? { nodeOptions: tlsOptions } : {}),
    // Live streams can be quiet for minutes; pings find a dead connection within 40 seconds.
    // iot-ingestion-dispatch allows pings every 20 seconds.
    pingIntervalMs: 30_000,
    pingTimeoutMs: 10_000,
    interceptors: [
      createHeaderPropagationInterceptor(() => {
        // Retrieve current context from request store if available
        return fastify.requestContext?.get?.('tracing');
      }),
    ],
  });

  const billingTransport = createGrpcTransport({
    baseUrl: fastify.config.grpc.billingServiceUrl,
    ...(tlsOptions ? { nodeOptions: tlsOptions } : {}),
    interceptors: [
      createHeaderPropagationInterceptor(() => {
        // Retrieve current context from request store if available
        return fastify.requestContext?.get?.('tracing');
      }),
    ],
  });

  const notificationTransport = createGrpcTransport({
    baseUrl: fastify.config.grpc.notificationServiceUrl,
    ...(tlsOptions ? { nodeOptions: tlsOptions } : {}),
    interceptors: [
      createHeaderPropagationInterceptor(() => fastify.requestContext?.get?.('tracing')),
    ],
  });

  const marketTransport = createGrpcTransport({
    baseUrl: fastify.config.grpc.marketServiceUrl,
    ...(tlsOptions ? { nodeOptions: tlsOptions } : {}),
    interceptors: [
      createHeaderPropagationInterceptor(() => fastify.requestContext?.get?.('tracing')),
    ],
  });

  fastify.decorate('grpcClients', {
    auth: new AuthGrpcClient(authTransport, fastify.log),
    iot: new IotGrpcClient(iotTransport, fastify.log),
    wallet: new WalletGrpcClient(billingTransport, fastify.log),
    notification: new NotificationGrpcClient(notificationTransport, fastify.log),
    market: new MarketGrpcClient(
      marketTransport,
      fastify.log,
      fastify.config.grpc.defaultTimeoutMs,
    ),
    registration: new RegistrationGrpcClient(registraionTransport),
  });
});

export default grpcPlugin;
