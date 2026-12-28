import { createClient } from 'redis';
import type { FastifyBaseLogger } from 'fastify';

import type { TopicProvider } from '../../websocket/topics.js';
import type { MarketInterval } from './schemas.js';
import {
  MARKET_TOPIC_PREFIX,
  marketIntervalForTopic,
  marketRedisChannels,
  parseCandleUpdate,
  isMarketRefresh,
} from './realtime.js';

function createMarketSubscriber(url: string, connectTimeoutMs: number) {
  return createClient({
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: connectTimeoutMs,
      reconnectStrategy: false,
    },
  });
}

interface Watch {
  interval: MarketInterval;
  interrupted: boolean;
}

interface Session {
  client: ReturnType<typeof createMarketSubscriber>;
  subscribed: Map<string, Watch>;
}

interface MarketLiveFeedOptions {
  redisUrl: string;
  connectTimeoutMs: number;
  publish: (key: string, event: string, payload: unknown) => number;
  log: FastifyBaseLogger;
}

export class MarketLiveFeed implements TopicProvider {
  private readonly active = new Map<string, Watch>();
  private session: Session | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private dirty = false;
  private closed = false;

  constructor(private readonly options: MarketLiveFeedOptions) {}

  matches(topic: string): boolean {
    return topic.startsWith(MARKET_TOPIC_PREFIX);
  }

  authorize(topic: string): Promise<string | null> {
    return Promise.resolve(marketIntervalForTopic(topic) ? topic : null);
  }

  onActive(key: string): void {
    const interval = marketIntervalForTopic(key);

    if (!interval || this.closed || this.active.has(key)) {
      return;
    }

    this.active.set(key, { interval, interrupted: false });
    this.schedule();
  }

  onIdle(key: string): void {
    this.active.delete(key);

    if (this.active.size === 0) {
      this.cancelRetry();
      this.disconnect();
    }

    this.schedule();
  }

  close(): void {
    this.closed = true;
    this.active.clear();
    this.cancelRetry();
    this.disconnect();
  }

  private cancelRetry(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  private disconnect(): void {
    const session = this.session;
    this.session = undefined;

    if (session?.client.isOpen) {
      session.client.destroy();
    }
  }

  private openSession(): Session {
    const client = createMarketSubscriber(this.options.redisUrl, this.options.connectTimeoutMs);

    const session: Session = {
      client,
      subscribed: new Map(),
    };

    this.session = session;

    client.on('error', (err) => this.fail(session, err));
    client.on('end', () => {
      this.fail(session, new Error('Redis subscriber disconnected'));
    });

    return session;
  }

  private fail(session: Session, error: unknown): void {
    if (this.session !== session) {
      return;
    }

    this.options.log.warn({ err: error }, 'Market live feed interrupted');
    this.disconnect();

    for (const [key, watch] of this.active) {
      if (!watch.interrupted) {
        watch.interrupted = true;
        this.options.publish(key, 'stream-state', { state: 'interrupted' });
      }
    }

    this.dirty = true;

    if (!this.closed && this.active.size > 0 && !this.retryTimer) {
      this.retryTimer = setTimeout(() => {
        this.retryTimer = undefined;
        this.schedule();
      }, 1000);

      this.retryTimer.unref();
    }
  }

  private schedule(): void {
    this.dirty = true;

    if (this.closed || this.running || this.retryTimer) {
      return;
    }

    this.running = true;

    void this.reconcile().finally(() => {
      this.running = false;

      if (this.dirty && !this.closed && !this.retryTimer) {
        this.schedule();
      }
    });
  }

  private async reconcile(): Promise<void> {
    while (this.dirty && !this.closed && !this.retryTimer) {
      this.dirty = false;

      if (this.active.size === 0) {
        this.disconnect();
        continue;
      }

      const session = this.session ?? this.openSession();

      try {
        if (!session.client.isOpen) {
          await session.client.connect();
        }

        if (this.session !== session) {
          continue;
        }

        for (const [key, watch] of session.subscribed) {
          if (this.active.get(key) === watch) {
            continue;
          }

          const channels = marketRedisChannels(watch.interval);

          await session.client.unsubscribe([channels.updates, channels.refresh]);

          session.subscribed.delete(key);
        }

        for (const [key, watch] of this.active) {
          if (this.session !== session) {
            break;
          }

          if (session.subscribed.has(key)) {
            continue;
          }

          const channels = marketRedisChannels(watch.interval);

          await session.client.subscribe(
            [channels.updates, channels.refresh],
            (message, channel) => {
              if (this.session !== session || this.active.get(key) !== watch) {
                return;
              }

              if (channel === channels.updates) {
                const candle = parseCandleUpdate(message, watch.interval);

                if (candle) {
                  this.options.publish(key, 'candle', candle);
                } else {
                  this.options.log.warn({ channel }, 'Invalid market candle');
                }
              } else if (channel === channels.refresh && isMarketRefresh(message)) {
                this.options.publish(key, 'stream-state', { state: 'live' });
              }
            },
          );

          if (this.session !== session) {
            break;
          }

          session.subscribed.set(key, watch);

          if (this.active.get(key) === watch) {
            watch.interrupted = false;
            this.options.publish(key, 'stream-state', { state: 'live' });
          }
        }
      } catch (error) {
        this.fail(session, error);
      }
    }
  }
}
