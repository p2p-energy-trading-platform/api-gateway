import { createClient, type Client, type Transport } from '@connectrpc/connect';
import { WalletService } from '@p2p-energy-trading-platform/typescript-sdk/gen/gridx/billing/v1/wallet_pb';
import type { FastifyBaseLogger } from 'fastify';

import { DEFAULT_GRPC_TIMEOUT_MS } from '../deadlines.js';
import { toAppError } from '../errors.js';

type WalletClient = Client<typeof WalletService>;

/*
 * billing-wallet-service reads the caller from the x-gridx-user-id metadata, which the header
 * propagation interceptor sets from the verified access token.
 */
export class WalletGrpcClient {
  private readonly client: WalletClient;
  private readonly log: FastifyBaseLogger;
  private readonly defaultTimeoutMs: number;

  constructor(
    transport: Transport,
    log: FastifyBaseLogger,
    defaultTimeoutMs = DEFAULT_GRPC_TIMEOUT_MS,
  ) {
    this.client = createClient(WalletService, transport);
    this.log = log;
    this.defaultTimeoutMs = defaultTimeoutMs;
  }

  async getWallet(timeoutMs = this.defaultTimeoutMs) {
    try {
      return await this.client.getWallet({}, { timeoutMs });
    } catch (err) {
      this.log.error({ err }, 'Failed to get wallet');
      throw toAppError(err);
    }
  }

  async createDepositIntent(
    params: Parameters<WalletClient['createDepositIntent']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.createDepositIntent(params, { timeoutMs });
    } catch (err) {
      this.log.error({ err }, 'Failed to create deposit');
      throw toAppError(err);
    }
  }

  async getDeposit(
    params: Parameters<WalletClient['getDeposit']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.getDeposit(params, { timeoutMs });
    } catch (err) {
      throw toAppError(err);
    }
  }

  async requestWithdrawal(
    params: Parameters<WalletClient['requestWithdrawal']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.requestWithdrawal(params, { timeoutMs });
    } catch (err) {
      this.log.error({ err }, 'Failed to request withdrawal');
      throw toAppError(err);
    }
  }

  async listWithdrawals(
    params: Parameters<WalletClient['listWithdrawals']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.listWithdrawals(params, { timeoutMs });
    } catch (err) {
      throw toAppError(err);
    }
  }

  async listTransactions(
    params: Parameters<WalletClient['listTransactions']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.listTransactions(params, { timeoutMs });
    } catch (err) {
      throw toAppError(err);
    }
  }

  async cancelWithdrawal(
    params: Parameters<WalletClient['cancelWithdrawal']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.cancelWithdrawal(params, { timeoutMs });
    } catch (err) {
      throw toAppError(err);
    }
  }

  async listPaymentMethods(timeoutMs = this.defaultTimeoutMs) {
    try {
      return await this.client.listPaymentMethods({}, { timeoutMs });
    } catch (err) {
      throw toAppError(err);
    }
  }

  async createCardSetupSession(
    params: Parameters<WalletClient['createCardSetupSession']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.createCardSetupSession(params, { timeoutMs });
    } catch (err) {
      this.log.error({ err }, 'Failed to create card setup session');
      throw toAppError(err);
    }
  }

  async removePaymentMethod(
    params: Parameters<WalletClient['removePaymentMethod']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.removePaymentMethod(params, { timeoutMs });
    } catch (err) {
      throw toAppError(err);
    }
  }

  async setDefaultPaymentMethod(
    params: Parameters<WalletClient['setDefaultPaymentMethod']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.setDefaultPaymentMethod(params, { timeoutMs });
    } catch (err) {
      throw toAppError(err);
    }
  }

  // Stripe webhooks carry no user, so no x-gridx-user-id is sent with this call.
  async confirmDeposit(
    params: Parameters<WalletClient['confirmDeposit']>[0],
    timeoutMs = this.defaultTimeoutMs,
  ) {
    try {
      return await this.client.confirmDeposit(params, { timeoutMs });
    } catch (err) {
      this.log.error({ err }, 'Failed to confirm deposit from Stripe webhook');
      throw toAppError(err);
    }
  }
}
