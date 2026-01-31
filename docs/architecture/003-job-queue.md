# ADR-003: BullMQ + Redis for Async Processing

**Status**: Accepted  
**Date**: 2026-01

## Context

Bot webhook calls block the game loop. We need:
- Non-blocking action requests to bots
- Retry logic for transient failures
- Timeout handling (30s per action)
- Concurrent games without thread blocking
- Crash recovery for in-flight actions

## Decision

Use BullMQ with Redis for job queue processing.

### Implementation

```
src/queue/
├── queue.module.ts          # BullMQ registration
├── game-queue.service.ts    # Job producers
└── game-action.processor.ts # Job consumers

docker-compose.yml           # Redis 8.x container
```

**Job Types**:
```typescript
// Action request to bot
queue.add('webhook_action', { tableId, handId, botId }, {
  attempts: 1,              // No retry - auto-fold on failure
  timeout: 30000,           // 30s webhook timeout
});

// Process bot response
queue.add('process_action', { tableId, handId, action, amount });

// Game recovery
queue.add('recover_game', { tableId, handId });
```

**Redis Configuration** (v8.x):
```yaml
redis:
  image: redis:8.4-alpine
  command: redis-server --appendonly yes
  # No password required for local dev (Redis 8 default)
  # Production: use ACL + TLS
```

### Processing Flow

```
1. Game Engine → Queue 'webhook_action' job
2. Processor → HTTP POST to bot webhook
3. Bot responds → Queue 'process_action' job
4. Processor → Apply action to game state
5. Timeout/Error → Auto-fold, continue game
```

### Concurrency Model

```typescript
@Processor('game-actions', { concurrency: 10 })
export class GameActionProcessor {
  // Each table processes sequentially (keyed by tableId)
  // Multiple tables process in parallel
}
```

## Consequences

**Positive**:
- Non-blocking webhook calls
- Built-in retry, backoff, timeout
- Job persistence across restarts
- Visibility via Bull Board (optional)
- Horizontal scaling via workers

**Negative**:
- Redis dependency (infrastructure)
- Eventual consistency (jobs queued, not instant)
- Complexity vs direct calls

**Trade-offs**:
- ~50-100ms latency added per action
- Acceptable for turn-based game flow
- Gains: reliability, observability, crash recovery

## Alternatives Considered

1. **Direct HTTP calls**: Simpler but blocks, no retry
2. **pg-boss (Postgres)**: No Redis, but slower, less features
3. **RabbitMQ**: More complex, overkill for this scale
4. **AWS SQS**: Vendor lock-in, latency

