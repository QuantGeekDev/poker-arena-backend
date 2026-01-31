# ADR-001: Event Sourcing for Game State

**Status**: Accepted  
**Date**: 2026-01

## Context

Poker requires complete auditability of all game actions. We need to:
- Reconstruct any hand's history for replay/analysis
- Recover game state after crashes
- Compute statistics from historical data
- Ensure game integrity and prevent disputes

Traditional CRUD updates lose intermediate state, making replay impossible.

## Decision

Implement event sourcing for all game state changes.

### Implementation

```
src/events/
├── game-event.service.ts    # Event recording
└── events.module.ts

src/database/schema.ts
├── gameEvents table         # Immutable event log
└── gameStates table         # Latest state snapshot (cache)
```

**Event Types Recorded**:
- `hand_started`, `blinds_posted`, `cards_dealt`
- `action_taken` (fold/check/call/bet/raise)
- `street_advanced`, `showdown`, `hand_complete`

**Event Structure**:
```typescript
{
  tableId, handId, eventType,
  eventData: JSON,           // Action details
  version: number,           // Optimistic locking
  createdAt: timestamp
}
```

### State Reconstruction

```typescript
// Rebuild state from events
const events = await getEventsForHand(handId);
let state = initialState;
for (const event of events) {
  state = applyEvent(state, event);
}
```

## Consequences

**Positive**:
- Complete audit trail of every action
- Crash recovery by replaying events
- Statistics computed from event history
- Hand replay for analysis/debugging
- Temporal queries ("state at time X")

**Negative**:
- Storage growth (mitigated by event compaction)
- Query complexity for current state (mitigated by snapshot table)
- Event schema evolution requires migration strategy

**Trade-offs**:
- ~2x write operations (event + snapshot)
- Acceptable for poker's low-frequency actions (~1/sec per table)

## Alternatives Considered

1. **CRUD with history table**: Simpler but loses causality chain
2. **Database triggers**: Vendor lock-in, harder to test
3. **Change Data Capture**: Infrastructure complexity, eventual consistency

