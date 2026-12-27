# Market WebSocket Performance Baseline

Test date: 2026-12-27

## Workload

- Two gateway replicas
- Eight authenticated WebSocket clients
- Six candle subscriptions per client
- Disposable Redis 7 instance
- 100 publication rounds per workload
- 4,800 verified deliveries per workload
- Mixed workload includes 120 history requests and 10 reconnects

## Results

| Metric | Fanout only | Mixed workload |
|---|---:|---:|
| Deliveries/s | 5338.26 | 2453.70 |
| Elapsed | 899.17 ms | 1956.23 ms |
| Sampled peak RSS | 257.95 MiB | 286.32 MiB |
| Average CPU | 84.53% | 87.01% |

### Redis-to-WebSocket latency

| Interval | Baseline p50 | p95 | p99 | Mixed p50 | p95 | p99 |
|---|---:|---:|---:|---:|---:|---:|
| 1m | 3.561 ms | 5.746 ms | 8.335 ms | 2.812 ms | 10.580 ms | 13.314 ms |
| 5m | 3.427 ms | 5.594 ms | 8.153 ms | 2.732 ms | 10.515 ms | 13.244 ms |
| 15m | 3.395 ms | 5.544 ms | 8.106 ms | 2.717 ms | 10.498 ms | 13.232 ms |
| 1h | 3.377 ms | 5.497 ms | 8.073 ms | 2.712 ms | 10.487 ms | 13.226 ms |
| 4h | 3.357 ms | 5.477 ms | 8.040 ms | 2.708 ms | 10.482 ms | 13.216 ms |
| 1d | 3.337 ms | 5.420 ms | 8.005 ms | 2.694 ms | 10.479 ms | 13.211 ms |

### History and reconnect

| Operation | Samples | p50 | p95 | p99 |
|---|---:|---:|---:|---:|
| Gateway history | 120 | 46.220 ms | 122.508 ms | 145.035 ms |
| Reconnect and subscribe | 10 | 57.261 ms | 62.250 ms | 62.250 ms |

## Preliminary development targets

- Mixed workload: at least 2,000 deliveries per second.
- Redis-to-WebSocket p95: below 25 ms.
- Gateway history p95: below 200 ms with the simulated upstream.
- Reconnect and resubscribe: below 200 ms in this workload.

These targets are provisional and are not production SLAs.

## Reproduction

Set MARKET_PERF_REDIS_URL to a disposable Redis instance, then run:

    npm test -- tests/integration/market-performance.test.ts

Never run this test against shared development or production Redis.

## Limitations

The gateway uses a simulated gRPC market service. The test measures
Redis-to-WebSocket delivery, not complete trade-to-browser latency.

Reconnects occur between publication rounds. Recovery percentiles
are based on only ten samples.

Resource measurements include both gateway instances, the test
clients, simulated services and the test process. They are not
per-replica production resource requirements.

Maximum sustainable production capacity has not been established.
