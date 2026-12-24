import { fromJson } from '@bufbuild/protobuf';
import { TimestampSchema, type Timestamp } from '@bufbuild/protobuf/wkt';
import type { FastifyRequest } from 'fastify';

import { AppError } from '../../errors/app-error.js';
import { mapListCandlesResponse } from './mapper.js';
import type { ListCandlesQuery, ListCandlesResponse } from './schemas.js';

function parseTimestamp(value: string | undefined): Timestamp | undefined {
  if (value === undefined) {
    return undefined;
  }

  try {
    return fromJson(TimestampSchema, value);
  } catch {
    throw new AppError('VALIDATION_ERROR', 'Invalid candle timestamp.');
  }
}

export async function listCandlesHandler(
  request: FastifyRequest<{ Querystring: ListCandlesQuery }>,
): Promise<ListCandlesResponse> {
  const { interval, limit } = request.query;

  const from = parseTimestamp(request.query.from);
  const to = parseTimestamp(request.query.to);

  if (
    from &&
    to &&
    (from.seconds > to.seconds || (from.seconds === to.seconds && from.nanos >= to.nanos))
  ) {
    throw new AppError('VALIDATION_ERROR', 'from must be earlier than to.');
  }

  const result = await request.server.grpcClients.market.listCandles({
    interval,
    limit: limit ?? 72,
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  });

  return mapListCandlesResponse(result);
}
