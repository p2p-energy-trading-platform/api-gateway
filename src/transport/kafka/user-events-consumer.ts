import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

import type { KafkaJS } from '@confluentinc/kafka-javascript';
import type { FastifyBaseLogger } from 'fastify';

import type { AppConfig } from '../../config/types.js';

const MIN_RETRY_MS = 1_000;
const MAX_RETRY_MS = 30_000;
// The Kafka client can block for 30 s while no broker answers; shutdown does not wait for that.
const STOP_TIMEOUT_MS = 2_000;

export interface UserEventsConsumerOptions {
  config: AppConfig['kafka'];
  log: FastifyBaseLogger;
  onMessage: (value: Buffer | null) => void;
}


export class UserEventsConsumer {
  private consumer: KafkaJS.Consumer | undefined;
  private stopped = false;
  private readonly stop$ = new AbortController();
  private loop: Promise<void> | undefined;

  constructor(private readonly options: UserEventsConsumerOptions) {}

  start(): void {
    this.loop = this.connectWithRetry();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.stop$.abort();

    const stopped = (async () => {
      await this.loop;
      await this.consumer?.disconnect().catch(() => {});
    })();

    await Promise.race([stopped, delay(STOP_TIMEOUT_MS)]);
  }

  private async connectWithRetry(): Promise<void> {
    const { config, log } = this.options;
    let retryMs = MIN_RETRY_MS;

    while (!this.stopped) {
      try {
        await this.connect();
        log.info({ topic: config.userEventsTopic }, 'Listening for realtime user events');
        return;
      } catch (error) {
        await this.consumer?.disconnect().catch(() => {});
        this.consumer = undefined;

        if (this.stopped) {
          return;
        }

        log.warn({ err: error, retryMs }, 'Could not connect to Kafka for user events');
        await delay(retryMs, undefined, { signal: this.stop$.signal }).catch(() => {});
        retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
      }
    }
  }

  private async connect(): Promise<void> {
    const { config, onMessage } = this.options;

    const { KafkaJS } = await import('@confluentinc/kafka-javascript');

    const kafka = new KafkaJS.Kafka({
      kafkaJS: { clientId: config.clientId, brokers: config.brokers },
    });

    this.consumer = kafka.consumer({
      kafkaJS: {
        groupId: `${config.groupId}-${randomUUID()}`,
        fromBeginning: false,
        autoCommit: false,
      },
      'allow.auto.create.topics': true,
    });

    await this.consumer.connect();
    await this.consumer.subscribe({ topics: [config.userEventsTopic] });
    await this.consumer.run({
      eachMessage: async ({ message }) => onMessage(message.value),
    });
  }
}
