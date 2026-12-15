import type { FastifyReply, FastifyRequest } from 'fastify';
import { grpcDeadlinesMs } from '../../transport/grpc/deadlines.js';

import type {
  KycNicOcrBody,
  KycNicOcrResponse,
  KycSubmitBody,
  KycSubmitResponse,
  KycUploadUrlBody,
  KycUploadUrlResponse,
} from './schemas.js';

import {
  formatDateOfBirth,
  mapKycSubmissionViewResponse,
  mapKycSubmitResponse,
  mapKycUploadUrlResponse,
} from './mapper.js';

export async function createKycNicOcrHandler(
  request: FastifyRequest<{ Body: KycNicOcrBody }>,
): Promise<KycNicOcrResponse> {
  const result = await request.server.grpcClients.auth.extractKycNicOcr(
    { objectKey: request.body.objectKey },
    grpcDeadlinesMs.authKycNicOcr,
  );

  return {
    fullName: result.fullName,
    dateOfBirth: formatDateOfBirth(result.dateOfBirth),
    nicNumber: result.nicNumber,
  };
}

export async function createKycUploadUrlHandler(
  request: FastifyRequest<{ Body: KycUploadUrlBody }>,
): Promise<KycUploadUrlResponse> {
  const result = await request.server.grpcClients.auth.createKycUploadUrl(
    { contentType: request.body.contentType, sizeBytes: BigInt(request.body.sizeBytes) },
    grpcDeadlinesMs.authCreateKycUploadUrl,
  );

  return mapKycUploadUrlResponse(result);
}

export async function submitKycHandler(
  request: FastifyRequest<{ Body: KycSubmitBody }>,
  reply: FastifyReply,
): Promise<KycSubmitResponse> {
  // The body schema guarantees YYYY-MM-DD; the proto expects google.type.Date.
  const [year = 0, month = 0, day = 0] = request.body.dateOfBirth.split('-').map(Number);

  const result = await request.server.grpcClients.auth.submitKyc(
    {
      fullName: request.body.fullName,
      dateOfBirth: { year, month, day },
      nicNumber: request.body.nicNumber,
      documentPath: request.body.documentPath,
    },
    grpcDeadlinesMs.authSubmitKyc,
  );

  reply.code(201);

  return mapKycSubmitResponse(result);
}

export async function getKycSubmissionHandler(request: FastifyRequest) {
  const result = await request.server.grpcClients.auth.getKycSubmission(
    {},
    grpcDeadlinesMs.authGetKycSubmission,
  );

  return mapKycSubmissionViewResponse(result);
}
