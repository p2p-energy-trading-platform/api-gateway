import { Type, type Static } from 'typebox';

import { pageResponseSchema, paginationProperties } from '../../common/pagination.js';
import { isoDateTimeSchema, strictObject } from '../../common/validation.js';

export const emptyQuerySchema = strictObject({});

/*
 * Amounts are whole minor units (1 credit = 100 units), so plain JSON integers carry them without
 * the rounding risk that makes fractional amounts travel as strings.
 */
export const walletResponseSchema = strictObject({
  walletId: Type.String(),
  userId: Type.String(),
  available: Type.Integer({ minimum: 0 }),
  reserved: Type.Integer({ minimum: 0 }),
  total: Type.Integer({ minimum: 0 }),
  status: Type.Union([Type.Literal('active'), Type.Literal('frozen'), Type.Literal('closed')]),
  updatedAt: isoDateTimeSchema,
});

export type WalletResponse = Static<typeof walletResponseSchema>;

// Sent by the client, so a retried request reuses the same billing operation.
export const idempotencyHeadersSchema = Type.Object({
  'idempotency-key': Type.String({ pattern: '^[A-Za-z0-9_-]{8,64}$' }),
});

// Whole minor units: 1 credit = 100 units.
const amountSchema = Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });

// A card the user saved with Stripe. Billing checks it belongs to the caller.
const paymentMethodIdSchema = Type.String({ pattern: '^pm_[A-Za-z0-9]{1,250}$' });

// With paymentMethodId the saved card is charged at once instead of opening Stripe Checkout.
export const createDepositBodySchema = strictObject({
  amount: amountSchema,
  paymentMethodId: Type.Optional(paymentMethodIdSchema),
});

export const depositParamsSchema = strictObject({
  depositId: Type.String({ format: 'uuid' }),
});

const depositStatusSchema = Type.Union([
  Type.Literal('pending'),
  Type.Literal('completed'),
  Type.Literal('failed'),
  Type.Literal('expired'),
  Type.Literal('refunded'),
  Type.Literal('disputed'),
]);

// chargeCurrency and chargeAmount are what Stripe charges, which billing decides, so the UI never
// assumes a currency.
export const depositResponseSchema = strictObject({
  depositId: Type.String(),
  status: depositStatusSchema,
  amount: Type.Integer({ minimum: 0 }),
  chargeCurrency: Type.String(),
  chargeAmount: Type.Integer({ minimum: 0 }),
  expiresAt: Type.Optional(isoDateTimeSchema),
  createdAt: isoDateTimeSchema,
  checkoutUrl: Type.Optional(Type.String()),
});

/*
 * Payout details for an admin to pay the user manually, to a Sri Lankan bank account. The web
 * app checks the same rules (frontend-web/src/features/wallet/schemas.ts) and sends the account
 * number as digits only. \p{M} allows the vowel signs Sinhala and Tamil names are written with.
 */
export const withdrawalDestinationSchema = strictObject({
  accountHolderName: Type.String({ pattern: "^\\p{L}[\\p{L}\\p{M} .'-]{1,99}$" }),
  bankName: Type.String({ pattern: "^[\\p{L}\\d][\\p{L}\\p{M}\\d &.'()-]{1,99}$" }),
  accountNumber: Type.String({ pattern: '^\\d{6,18}$' }),
});

export const requestWithdrawalBodySchema = strictObject({
  amount: amountSchema,
  destination: withdrawalDestinationSchema,
});

export const withdrawalParamsSchema = strictObject({
  withdrawalId: Type.String({ format: 'uuid' }),
});

export const listWithdrawalsQuerySchema = strictObject({
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 20 })),
});

const withdrawalStatusSchema = Type.Union([
  Type.Literal('pending'),
  Type.Literal('approved'),
  Type.Literal('paid'),
  Type.Literal('rejected'),
  Type.Literal('cancelled'),
  Type.Literal('failed'),
]);

// The bank details are never sent back.
export const withdrawalResponseSchema = strictObject({
  withdrawalId: Type.String(),
  amount: Type.Integer({ minimum: 0 }),
  status: withdrawalStatusSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const listWithdrawalsResponseSchema = strictObject({
  withdrawals: Type.Array(withdrawalResponseSchema),
});

export const transactionTypeSchema = Type.Union([
  Type.Literal('deposit'),
  Type.Literal('withdrawal'),
  Type.Literal('trade'),
  Type.Literal('adjustment'),
]);

export const listTransactionsQuerySchema = strictObject({
  ...paginationProperties,
  type: Type.Optional(transactionTypeSchema),
});

/*
 * One entry in the wallet's history. Pending deposits and withdrawals have not moved money
 * yet, so they have no balanceAfter. amount is signed: positive into the wallet.
 */
export const transactionResponseSchema = strictObject({
  id: Type.String(),
  type: transactionTypeSchema,
  status: Type.Union([Type.Literal('pending'), Type.Literal('completed')]),
  amount: Type.Integer(),
  balanceAfter: Type.Union([Type.Integer(), Type.Null()]),
  // The deposit, withdrawal or trade id.
  reference: Type.String(),
  createdAt: isoDateTimeSchema,
});

export const listTransactionsResponseSchema = pageResponseSchema(transactionResponseSchema);

// Card details stay with Stripe; only what the user needs to recognise a card is shown.
export const paymentMethodResponseSchema = strictObject({
  id: Type.String(),
  brand: Type.String(),
  last4: Type.String(),
  expMonth: Type.Integer({ minimum: 1, maximum: 12 }),
  expYear: Type.Integer(),
  isDefault: Type.Boolean(),
});

export const listPaymentMethodsResponseSchema = strictObject({
  paymentMethods: Type.Array(paymentMethodResponseSchema),
});

export const cardSetupSessionResponseSchema = strictObject({
  checkoutUrl: Type.String(),
});

export const paymentMethodParamsSchema = strictObject({
  paymentMethodId: paymentMethodIdSchema,
});

export const stripeWebhookHeadersSchema = Type.Object({
  'stripe-signature': Type.String({ minLength: 1 }),
});

export const stripeWebhookResponseSchema = strictObject({
  received: Type.Literal(true),
});

export type IdempotencyHeaders = Static<typeof idempotencyHeadersSchema>;
export type CreateDepositBody = Static<typeof createDepositBodySchema>;
export type DepositParams = Static<typeof depositParamsSchema>;
export type DepositResponse = Static<typeof depositResponseSchema>;
export type RequestWithdrawalBody = Static<typeof requestWithdrawalBodySchema>;
export type WithdrawalParams = Static<typeof withdrawalParamsSchema>;
export type TransactionType = Static<typeof transactionTypeSchema>;
// The validator fills in the default limit.
export type ListTransactionsQuery = Static<typeof listTransactionsQuerySchema> & { limit: number };
export type TransactionResponse = Static<typeof transactionResponseSchema>;
export type ListTransactionsResponse = Static<typeof listTransactionsResponseSchema>;
export type ListWithdrawalsQuery = Static<typeof listWithdrawalsQuerySchema>;
export type WithdrawalResponse = Static<typeof withdrawalResponseSchema>;
export type ListWithdrawalsResponse = Static<typeof listWithdrawalsResponseSchema>;
export type PaymentMethodResponse = Static<typeof paymentMethodResponseSchema>;
export type ListPaymentMethodsResponse = Static<typeof listPaymentMethodsResponseSchema>;
export type CardSetupSessionResponse = Static<typeof cardSetupSessionResponseSchema>;
export type PaymentMethodParams = Static<typeof paymentMethodParamsSchema>;
export type StripeWebhookHeaders = Static<typeof stripeWebhookHeadersSchema>;
