export interface PlayerContribution {
  seatNumber: number;
  botId: string;
  amount: number;
  folded: boolean;
}

export interface Pot {
  amount: number;
  eligiblePlayers: string[];
}

export function calculatePots(contributions: PlayerContribution[]): Pot[] {
  const activePlayers = contributions.filter((c) => !c.folded);

  if (activePlayers.length === 0) {
    return [];
  }

  const pots: Pot[] = [];
  const sortedContributions = [...contributions].sort(
    (a, b) => a.amount - b.amount,
  );

  let previousLevel = 0;

  for (const contribution of sortedContributions) {
    if (contribution.amount > previousLevel) {
      const increment = contribution.amount - previousLevel;

      const eligiblePlayers = contributions
        .filter((c) => c.amount >= contribution.amount && !c.folded)
        .map((c) => c.botId);

      const potAmount =
        increment *
        contributions.filter((c) => c.amount >= contribution.amount).length;

      if (potAmount > 0 && eligiblePlayers.length > 0) {
        pots.push({
          amount: potAmount,
          eligiblePlayers,
        });
      }

      previousLevel = contribution.amount;
    }
  }

  const consolidatedPots: Pot[] = [];
  for (const pot of pots) {
    const existingPot = consolidatedPots.find(
      (p) =>
        p.eligiblePlayers.length === pot.eligiblePlayers.length &&
        p.eligiblePlayers.every((ep) => pot.eligiblePlayers.includes(ep)),
    );

    if (existingPot) {
      existingPot.amount += pot.amount;
    } else {
      consolidatedPots.push({ ...pot });
    }
  }

  return consolidatedPots;
}

export function calculateTotalPot(contributions: PlayerContribution[]): number {
  return contributions.reduce((sum, c) => sum + c.amount, 0);
}

