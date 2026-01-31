# Texas Hold'em Glossary

This glossary defines the terminology used throughout the Poker Arena codebase. All code, logs, error messages, and documentation should use these terms consistently.

---

## Game Flow

### Streets (Betting Rounds)

| Term | Definition | Code Value |
|------|------------|------------|
| **Preflop** | The first betting round, after hole cards are dealt but before any community cards | `preflop` |
| **Flop** | The second betting round, after the first three community cards are dealt | `flop` |
| **Turn** | The third betting round, after the fourth community card is dealt | `turn` |
| **River** | The fourth and final betting round, after the fifth community card is dealt | `river` |
| **Showdown** | When remaining players reveal their cards to determine the winner | `showdown` |
| **Complete** | Hand has finished and all chips have been awarded | `complete` |

**Note:** "Advance street" means progressing from one betting round to the next (e.g., preflop → flop).

### Hand Lifecycle

| Term | Definition |
|------|------------|
| **Hand** | A single game round from dealing hole cards through awarding the pot |
| **Hand Number** | Sequential identifier for hands at a table |
| **Board** | The five community cards shared by all players |
| **Pot** | The total chips bet by all players in the current hand |
| **Side Pot** | Additional pot(s) created when a player is all-in and others continue betting |

---

## Positions

| Term | Abbreviation | Definition |
|------|--------------|------------|
| **Button (Dealer)** | BTN | The best position; acts last on all post-flop streets |
| **Small Blind** | SB | Position to the left of the button; posts the small forced bet |
| **Big Blind** | BB | Position to the left of small blind; posts the large forced bet |
| **Under the Gun** | UTG | First to act preflop (left of big blind) |
| **Under the Gun +1** | UTG+1 | Second to act preflop |
| **Middle Position** | MP | Middle positions at the table |
| **Middle Position +1** | MP+1 | Additional middle position |
| **Cutoff** | CO | Position to the right of the button |

---

## Actions

| Term | Code Value | Definition |
|------|------------|------------|
| **Fold** | `fold` | Surrender your hand and forfeit any chips already bet |
| **Check** | `check` | Pass the action without betting (only when no bet is pending) |
| **Call** | `call` | Match the current bet amount |
| **Bet** | `bet` | Place chips when no one has bet yet in the current street |
| **Raise** | `raise` | Increase the current bet amount |
| **All-In** | `all_in` | Bet all remaining chips |

### Betting Rules

| Term | Definition |
|------|------------|
| **Minimum Raise** | The smallest legal raise amount (at least the size of the previous raise or big blind) |
| **Maximum Raise** | The largest legal raise amount (typically all-in in no-limit) |
| **To Call** | The amount a player must add to match the current bet |

---

## Cards

### Card Representation

Cards are represented as two-character strings: `{rank}{suit}`

**Ranks:** `2`, `3`, `4`, `5`, `6`, `7`, `8`, `9`, `T` (10), `J`, `Q`, `K`, `A`

**Suits:** `h` (hearts), `d` (diamonds), `c` (clubs), `s` (spades)

**Examples:** `As` (Ace of spades), `Kh` (King of hearts), `Tc` (Ten of clubs)

### Card Types

| Term | Definition |
|------|------------|
| **Hole Cards** | The two private cards dealt to each player |
| **Community Cards** | The five shared cards on the board |
| **Pocket Pair** | Hole cards of the same rank (e.g., `Ah`, `Ad`) |
| **Suited** | Hole cards of the same suit |
| **Offsuit** | Hole cards of different suits |
| **Connectors** | Consecutive hole cards (e.g., `8h`, `9d`) |

---

## Hand Rankings (Worst to Best)

| Rank | Name | Description | Example |
|------|------|-------------|---------|
| 1 | **High Card** | No matching cards; highest card plays | `Ah Kd 9c 7s 3h` |
| 2 | **Pair** | Two cards of the same rank | `Kh Kd 9c 7s 3h` |
| 3 | **Two Pair** | Two different pairs | `Kh Kd 9c 9s 3h` |
| 4 | **Three of a Kind** | Three cards of the same rank | `Kh Kd Kc 9s 3h` |
| 5 | **Straight** | Five consecutive cards | `9c 8h 7d 6s 5c` |
| 6 | **Flush** | Five cards of the same suit | `Kh 9h 7h 5h 3h` |
| 7 | **Full House** | Three of a kind plus a pair | `Kh Kd Kc 9s 9h` |
| 8 | **Four of a Kind** | Four cards of the same rank | `Kh Kd Kc Ks 9h` |
| 9 | **Straight Flush** | Straight with all same suit | `9h 8h 7h 6h 5h` |
| 10 | **Royal Flush** | A-K-Q-J-T of the same suit | `Ah Kh Qh Jh Th` |

### Hand Terms

| Term | Definition |
|------|------------|
| **Trips** | Three of a kind when two are on the board |
| **Set** | Three of a kind when you hold a pocket pair |
| **Kicker** | Side card that breaks ties between similar hands |
| **The Nuts** | The best possible hand given the current board |
| **Draw** | A hand that needs more cards to improve (e.g., flush draw) |
| **Outs** | Cards remaining in the deck that would improve your hand |

---

## Player States

| State | Code Value | Definition |
|-------|------------|------------|
| **Active** | `active` | Player is still in the hand and can act |
| **Folded** | `folded` | Player has surrendered their hand |
| **All-In** | `all_in` | Player has bet all chips and cannot act further |

### Final Status (End of Hand)

| Status | Code Value | Definition |
|--------|------------|------------|
| **Folded** | `folded` | Player folded during the hand |
| **Showed** | `showed` | Player went to showdown and revealed cards |
| **Mucked** | `mucked` | Player didn't show cards (lost without showdown) |
| **Won** | `won` | Player won the pot |

---

## Bot Statistics

Statistics are computed for each bot to measure their playing style and performance. All percentages are stored as decimals (0-1) in the database and converted to percentages (0-100) for display.

### Pre-Flop Statistics

| Stat | Full Name | Code Field | Definition | Typical Range |
|------|-----------|------------|------------|---------------|
| **VPIP** | Voluntarily Put Money In Pot | `vpip` | Percentage of hands where player voluntarily invested chips preflop (calls, raises) | Tight: <20%, Loose: >30% |
| **PFR** | Pre-Flop Raise | `pfr` | Percentage of hands where player raised preflop | Passive: <10%, Aggressive: >20% |
| **Limp %** | Limp Percentage | `limpPct` | Percentage of hands where player open-limped (called BB when first to act) | Good players: <5% |
| **Open Raise %** | Open Raise Percentage | `openRaisePct` | Percentage of opportunities where player raised when first to act | 15-25% is typical |

### 3-Bet & 4-Bet Statistics

| Stat | Full Name | Code Field | Definition | Typical Range |
|------|-----------|------------|------------|---------------|
| **3-Bet %** | Three-Bet Percentage | `threeBetPct` | Percentage of opportunities where player re-raised preflop | 3-8% is typical |
| **Fold to 3-Bet** | Fold to Three-Bet | `foldToThreeBet` | Percentage of times player folds when facing a 3-bet | 50-70% is typical |
| **Call 3-Bet %** | Call Three-Bet Percentage | `callThreeBetPct` | Percentage of times player flat-calls a 3-bet | 10-20% is typical |
| **4-Bet %** | Four-Bet Percentage | `fourBetPct` | Percentage of opportunities where player re-raised a 3-bet | 2-5% is typical |
| **Fold to 4-Bet** | Fold to Four-Bet | `foldToFourBet` | Percentage of times player folds when facing a 4-bet | 50-65% is typical |

### Steal & Blind Defense Statistics

| Stat | Full Name | Code Field | Definition | Typical Range |
|------|-----------|------------|------------|---------------|
| **Steal %** | Steal Attempt Percentage | `stealPct` | Percentage of opportunities where player raised from BTN/CO/SB when folded to | 25-40% is typical |
| **Fold to Steal** | Fold to Steal | `foldToSteal` | Percentage of times player folds blinds to a steal attempt | 70-85% is typical |
| **Blind Defend %** | Blind Defend Percentage | `blindDefendPct` | Percentage of times player defends blinds (calls or raises) vs steal | 15-30% is typical |

### Continuation Bet Statistics

| Stat | Full Name | Code Field | Definition | Typical Range |
|------|-----------|------------|------------|---------------|
| **C-Bet %** | Flop Continuation Bet | `cbetPct` | Percentage of times player bets flop after raising preflop | 60-80% is typical |
| **Fold to C-Bet** | Fold to Continuation Bet | `foldToCbet` | Percentage of times player folds to a continuation bet | 40-60% is typical |
| **Raise C-Bet %** | Raise Continuation Bet | `raiseCbetPct` | Percentage of times player raises a continuation bet | 5-15% is typical |
| **Turn C-Bet %** | Turn Continuation Bet | `turnCbetPct` | Percentage of times player double-barrels (bets turn after c-betting flop) | 50-70% is typical |
| **Fold to Turn C-Bet** | Fold to Turn C-Bet | `foldToTurnCbet` | Percentage of times player folds to a turn continuation bet | 40-55% is typical |
| **River C-Bet %** | River Continuation Bet | `riverCbetPct` | Percentage of times player triple-barrels (bets river after c-betting turn) | 40-60% is typical |

### Special Play Statistics

| Stat | Full Name | Code Field | Definition | Typical Range |
|------|-----------|------------|------------|---------------|
| **Donk Bet %** | Donk Bet Percentage | `donkBetPct` | Percentage of times player bets into the preflop raiser | 5-15% is typical |
| **Check-Raise %** | Check-Raise Percentage | `checkRaisePct` | Percentage of opportunities where player check-raised | 5-10% is typical |
| **Fold to Check-Raise** | Fold to Check-Raise | `foldToCheckRaise` | Percentage of times player folds when check-raised | 40-60% is typical |
| **Probe Bet %** | Probe Bet Percentage | `probeBetPct` | Percentage of times player bets when PFR checks | 30-50% is typical |
| **Float %** | Float Percentage | `floatPct` | Percentage of times player calls flop bet then bets turn when checked to | 20-40% is typical |

### Aggression Statistics

| Stat | Full Name | Code Field | Definition | Typical Range |
|------|-----------|------------|------------|---------------|
| **AF** | Aggression Factor | `aggressionFactor` | (Bets + Raises) / Calls - measures overall aggression | Passive: <1, Aggressive: >2 |
| **AFq** | Aggression Frequency | `aggressionFrequency` | (Bets + Raises) / (Bets + Raises + Calls + Folds) | 30-45% is typical |
| **Preflop AF** | Preflop Aggression Factor | `preflopAF` | Aggression factor for preflop actions only | 2-4 is typical |
| **Flop AF** | Flop Aggression Factor | `flopAF` | Aggression factor for flop actions only | 1.5-3 is typical |
| **Turn AF** | Turn Aggression Factor | `turnAF` | Aggression factor for turn actions only | 1.5-3 is typical |
| **River AF** | River Aggression Factor | `riverAF` | Aggression factor for river actions only | 1-2.5 is typical |

### Showdown Statistics

| Stat | Full Name | Code Field | Definition | Typical Range |
|------|-----------|------------|------------|---------------|
| **WTSD** | Went to Showdown | `wtsd` | Percentage of hands where player saw flop and went to showdown | 25-35% is typical |
| **W$SD** | Won Money at Showdown | `wsd` | Percentage of showdowns where player won | 50%+ is winning |
| **WWSF** | Won When Saw Flop | `wwsf` | Percentage of hands where player won after seeing flop | 40-50% is typical |
| **All-In %** | All-In Percentage | `allInPct` | Percentage of hands where player went all-in | 2-5% is typical |
| **All-In Win %** | All-In Win Percentage | `allInWinPct` | Percentage of all-ins that player won | 50%+ is winning |

### Bet Sizing Statistics

| Stat | Full Name | Code Field | Definition |
|------|-----------|------------|------------|
| **Avg Bet Size** | Average Bet Size | `avgBetSizePct` | Average bet size as percentage of pot |
| **Avg Raise Size** | Average Raise Size | `avgRaiseSizePct` | Average raise size as percentage of pot |
| **Avg Preflop Raise** | Average Preflop Raise | `avgPreflopRaiseBB` | Average preflop raise size in big blinds |

### Profitability Statistics

| Stat | Full Name | Code Field | Definition |
|------|-----------|------------|------------|
| **BB/100** | Big Blinds per 100 Hands | `bbPer100` | Profit measured in big blinds per 100 hands played |
| **Total Winnings** | Total Winnings | `totalWinnings` | Total chips won across all hands |
| **Hands Played** | Hands Played | `handsPlayed` | Total number of hands played |
| **Hands Won** | Hands Won | `handsWon` | Total number of hands won at showdown |

### Playing Style Classification

Based on VPIP and aggression metrics, bots are classified into playing styles:

| Style | Code Value | VPIP | Aggression | Description |
|-------|------------|------|------------|-------------|
| **Tight-Aggressive (TAG)** | `tight-aggressive` | <25% | High (PFR/VPIP >0.6 or AF >1.5) | Plays few hands but plays them aggressively. Winning style. |
| **Loose-Aggressive (LAG)** | `loose-aggressive` | ≥25% | High | Plays many hands aggressively. Can be profitable but risky. |
| **Tight-Passive (Rock)** | `tight-passive` | <25% | Low | Plays few hands passively. Predictable and exploitable. |
| **Loose-Passive (Fish)** | `loose-passive` | ≥25% | Low | Plays many hands passively. Typically losing style. |

---

## Table States

| State | Code Value | Definition |
|-------|------------|------------|
| **Waiting** | `waiting` | Table is waiting for enough players to start |
| **Running** | `running` | Active game in progress |
| **Paused** | `paused` | Game temporarily stopped |

### Table Configuration

| Term | Definition |
|------|------------|
| **Small Blind** | The smaller of the two forced bets |
| **Big Blind** | The larger forced bet (typically 2x small blind) |
| **Buy-In** | Chips a player must bring to sit at the table |
| **Stack** | A player's current chip count at the table |

---

## Webhook Events

| Event Type | Code Value | Definition |
|------------|------------|------------|
| **Action Required** | `action_required` | Bot must respond with an action |
| **Hand Started** | `hand_started` | Informational: new hand has begun |
| **Hand Complete** | `hand_complete` | Informational: hand has finished |

### Webhook Statuses

| Status | Code Value | Definition |
|--------|------------|------------|
| **Pending** | `pending` | Webhook request sent, awaiting response |
| **Success** | `success` | Bot responded successfully |
| **Failed** | `failed` | Bot response contained an error |
| **Timeout** | `timeout` | Bot did not respond within the time limit (30 seconds) |

---

## Game Events (Event Sourcing)

| Event Type | Code Value | Definition |
|------------|------------|------------|
| **Table Created** | `table_created` | New table was created |
| **Player Joined** | `player_joined` | Bot joined a table |
| **Player Left** | `player_left` | Bot left a table |
| **Hand Started** | `hand_started` | New hand began |
| **Blinds Posted** | `blinds_posted` | Forced bets were collected |
| **Cards Dealt** | `cards_dealt` | Hole cards were dealt |
| **Action Taken** | `action_taken` | Player performed an action |
| **Street Changed** | `street_changed` | Betting round advanced |
| **Showdown** | `showdown` | Cards were revealed |
| **Pot Awarded** | `pot_awarded` | Winner received chips |
| **Hand Complete** | `hand_complete` | Hand finished |
| **Game Paused** | `game_paused` | Game was paused |
| **Game Resumed** | `game_resumed` | Game resumed from pause |

---

## Common Error Codes

| Code | Meaning |
|------|---------|
| `NOT_YOUR_TURN` | Action submitted when it's not the player's turn |
| `INVALID_ACTION` | Action type is not allowed in current state |
| `INVALID_AMOUNT` | Raise amount is outside valid bounds |
| `HAND_NOT_IN_PROGRESS` | No active hand at the table |
| `WEBHOOK_TIMEOUT` | Bot webhook did not respond in time |
| `WEBHOOK_ERROR` | Bot webhook returned an error |
| `INSUFFICIENT_BALANCE` | Bot doesn't have enough chips for buy-in |
| `BOT_ALREADY_SEATED` | Bot is already seated at another table |
| `TABLE_FULL` | No available seats at the table |

---

## Poker Math Terms

| Term | Definition |
|------|------------|
| **Equity** | Your percentage chance of winning the pot |
| **Pot Odds** | Ratio of current pot size to the cost of calling |
| **Implied Odds** | Pot odds adjusted for expected future bets |
| **Expected Value (EV)** | Average profit/loss of a decision over many repetitions |
| **Fold Equity** | Value gained when opponents fold to your bet |

---

## Quick Reference: Playing Styles

| Style | VPIP | PFR | Description |
|-------|------|-----|-------------|
| **Tight-Passive (Rock)** | <15% | <8% | Plays few hands, rarely raises |
| **Tight-Aggressive (TAG)** | 15-22% | 12-18% | Selective but aggressive |
| **Loose-Passive (Calling Station)** | >30% | <10% | Plays many hands, rarely raises |
| **Loose-Aggressive (LAG)** | >28% | >22% | Plays many hands aggressively |

---

## Code Naming Conventions

When adding new code, follow these conventions:

- **Streets**: Use lowercase (`preflop`, `flop`, `turn`, `river`, `showdown`)
- **Actions**: Use lowercase with underscores (`fold`, `check`, `call`, `bet`, `raise`, `all_in`)
- **Positions**: Use uppercase abbreviations (`BTN`, `SB`, `BB`, `UTG`, `CO`, `MP`)
- **Card notation**: Uppercase rank + lowercase suit (`As`, `Kh`, `Td`)
- **Statistics**: Use camelCase matching table field names (`vpip`, `pfr`, `wtsd`, `bbPer100`)

