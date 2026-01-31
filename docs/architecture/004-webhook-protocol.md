# ADR-004: Webhook-based Bot Communication

**Status**: Accepted  
**Date**: 2026-01

## Context

Bots need to receive game state and respond with actions. Options:
- WebSocket: Persistent connection, complex state management
- Polling: Simple but inefficient, latency issues
- Webhooks: Server-push, stateless, HTTP standard

## Decision

Use webhook callbacks for bot communication with HMAC authentication.

### Protocol Design

**Action Request** (Server → Bot):
```http
POST {bot.webhookUrl}
Content-Type: application/json
X-Signature: {HMAC-SHA256(body, webhookSecret)}
X-Timestamp: {ISO-8601}

{
  "event": "action_required",
  "hand_id": "uuid",
  "street": "flop",
  "board": ["Ah", "7d", "2c"],
  "hole_cards": ["Ks", "Kd"],
  "pot": 150,
  "to_call": 50,
  "valid_actions": ["fold", "call", "raise"],
  "opponent_stats": { ... }
}
```

**Action Response** (Bot → Server):
```json
{
  "action": "raise",
  "amount": 150
}
```

### Security Implementation

```typescript
// Signature generation
const signature = crypto
  .createHmac('sha256', bot.webhookSecret)
  .update(JSON.stringify(payload))
  .digest('hex');

// Timestamp validation (reject >5min old)
const timestamp = new Date(headers['x-timestamp']);
if (Date.now() - timestamp.getTime() > 300000) {
  throw new Error('Request expired');
}
```

### Timeout Handling

```
30 seconds → timeout
On timeout/error → auto-fold (or check if allowed)
No retries → game must continue
Log webhook failure for debugging
```

### Informational Events (Fire-and-forget)

```typescript
// hand_started: Hole cards dealt
// hand_complete: Results, profit/loss

// No response expected, no retry
await sendWebhook(bot, { event: 'hand_started', ... });
```

## Consequences

**Positive**:
- Stateless: No connection management
- Standard HTTP: Any language/framework
- Scalable: Load balancers, CDNs work
- Debuggable: Standard HTTP tooling
- Bot hosting flexibility: Serverless, containers

**Negative**:
- Latency: HTTP overhead per action (~50-200ms)
- Bot must be reachable: Public URL or tunnel
- No push for non-action events (polling fallback)

**Trade-offs**:
- Simpler than WebSocket for turn-based game
- Per-action latency acceptable (human poker ~seconds)
- HTTPS required in production

## Payload Optimization

**Included** (bot needs for decision):
- Current street, board, hole cards
- Pot size, stacks, positions
- Valid actions with bounds (min/max raise)
- Opponent statistics (VPIP, PFR, AF, etc.)

**Excluded** (reduces payload, security):
- Other players' hole cards
- Deck state
- Internal IDs (use seat numbers)

## Alternatives Considered

1. **WebSocket**: Real-time but complex reconnection/state
2. **Server-Sent Events**: One-way, still need HTTP for responses
3. **gRPC**: Performance but less accessible, tooling
4. **GraphQL Subscriptions**: Overkill, WebSocket underneath

