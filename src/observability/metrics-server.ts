import { createServer, type Server } from 'node:http';

import type { Registry } from '@prometheus-io/client';

export function createMetricsServer(registry: Registry, onError: (error: unknown) => void): Server {
  return createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;

    if (path !== '/metrics') {
      response.statusCode = 404;
      response.end();

      return;
    }

    if (request.method !== 'GET') {
      response.setHeader('allow', 'GET');
      response.statusCode = 405;
      response.end();

      return;
    }

    void registry.metrics().then(
      (body) => {
        response.setHeader('content-type', registry.contentType);
        response.end(body);
      },
      (error: unknown) => {
        onError(error);
        response.statusCode = 500;
        response.end();
      },
    );
  });
}
