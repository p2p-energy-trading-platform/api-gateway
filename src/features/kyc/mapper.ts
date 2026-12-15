import { timestampDate } from '@bufbuild/protobuf/wkt';

import { mapKycState } from '../../common/mapper.js';
import {
  type CreateKycUploadUrlResponse as GrpcCreateKycUploadUrlResponse,
  type KycSubmission,
  type SubmitKycResponse as GrpcSubmitKycResponse,
  type GetKycSubmissionResponse as GrpcGetKycSubmissionResponse,
} from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/auth/v1/auth_pb';

import { AppError } from '../../errors/app-error.js';
import type {
  KycSubmissionViewResponse,
  KycSubmitResponse,
  KycUploadUrlResponse,
} from './schemas.js';

export function mapKycUploadUrlResponse(
  result: GrpcCreateKycUploadUrlResponse,
): KycUploadUrlResponse {
  return {
    uploadUrl: result.uploadUrl,
    objectKey: result.objectKey,
    expiresIn: Number(result.expiresIn),
  };
}

export function mapKycSubmitResponse(result: GrpcSubmitKycResponse): KycSubmitResponse {
  if (!result.submission) throw new AppError('INTERNAL_ERROR');
  return mapKycSubmission(result.submission);
}

function mapKycSubmission(submission: KycSubmission): KycSubmitResponse {
  const state = mapKycState(submission.state);
  if (!state || !submission.createdAt || !submission.updatedAt) {
    throw new AppError('INTERNAL_ERROR');
  }

  return {
    id: submission.id,
    state,
    ...(submission.rejectionReason ? { rejectionReason: submission.rejectionReason } : {}),
    createdAt: timestampDate(submission.createdAt).toISOString(),
    updatedAt: timestampDate(submission.updatedAt).toISOString(),
  };
}

export function mapKycSubmissionViewResponse(
  result: GrpcGetKycSubmissionResponse,
): KycSubmissionViewResponse | null {
  const { submission } = result;

  if (!submission) return null;

  const dateOfBirth = formatDateOfBirth(submission.dateOfBirth);
  if (!dateOfBirth) throw new AppError('INTERNAL_ERROR');

  return {
    ...mapKycSubmission(submission),
    fullName: submission.fullName,
    dateOfBirth,
    nicNumber: submission.nicNumber,
  };
}

export function formatDateOfBirth(date: KycSubmission['dateOfBirth']): string {
  if (
    !date ||
    !Number.isInteger(date.year) ||
    date.year < 1 ||
    date.year > 9999 ||
    !Number.isInteger(date.month) ||
    date.month < 1 ||
    date.month > 12 ||
    !Number.isInteger(date.day) ||
    date.day < 1
  ) {
    return '';
  }

  const isLeapYear = date.year % 4 === 0 && (date.year % 100 !== 0 || date.year % 400 === 0);
  const daysInMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][
    date.month - 1
  ];

  if (daysInMonth === undefined || date.day > daysInMonth) {
    return '';
  }

  return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}
