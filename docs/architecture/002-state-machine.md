# ADR-002: XState for Hand State Management

**Status**: Accepted  
**Date**: 2026-01

## Context

Poker hands follow strict state transitions:
```
WAITING → BLINDS → PREFLOP → FLOP → TURN → RIVER → SHOWDOWN → COMPLETE
```

Invalid transitions (e.g., flop before preflop) must be impossible. Implicit state machines (if/else chains) are error-prone and hard to test.

## Decision

Use XState 5.x as an explicit state machine for hand lifecycle management.

### Implementation

```
src/game/hand-state-machine.ts
```

**State Definition**:
```typescript
const handMachine = setup({
  types: {} as {
    context: HandContext;
    events: HandEvent;
  },
}).createMachine({
  id: 'poker-hand',
  initial: 'waiting',
  states: {
    waiting: { on: { START_HAND: 'posting_blinds' } },
    posting_blinds: { on: { BLINDS_POSTED: 'dealing' } },
    dealing: { on: { CARDS_DEALT: 'preflop' } },
    preflop: { on: { 
      BETTING_COMPLETE: 'flop',
      ALL_FOLDED: 'complete'
    }},
    flop: { /* ... */ },
    turn: { /* ... */ },
    river: { /* ... */ },
    showdown: { on: { WINNERS_DETERMINED: 'complete' } },
    complete: { type: 'final' }
  }
});
```

**Context Carries**:
- Player stacks, positions, hole cards
- Board cards, pot(s), current bet
- Action history, active player index

### Integration

```typescript
// Transition validation
const canAdvance = actor.can({ type: 'BETTING_COMPLETE' });

// Apply event
actor.send({ type: 'ACTION', action: 'raise', amount: 100 });

// Read current state
const { street, pot, players } = actor.getSnapshot().context;
```

## Consequences

**Positive**:
- Impossible invalid state transitions (compile-time guarantees)
- Visual state diagram for documentation
- Built-in `can()` for action validation
- Deterministic state from event replay
- Guards for conditional transitions

**Negative**:
- Learning curve for XState concepts
- Serialization needed for persistence (JSON snapshot)
- Version 5 migration from v4 patterns

**Trade-offs**:
- Type safety requires verbose setup
- Worth it for correctness guarantees in financial system

## Alternatives Considered

1. **Implicit state (enums + switches)**: Simpler but error-prone
2. **Robot3**: Lighter but less ecosystem/tooling
3. **Custom FSM**: Control but no tooling/visualization

