import { Card, parseCard, getRankValue } from './deck.js';

export enum HandRank {
  HIGH_CARD = 1,
  ONE_PAIR = 2,
  TWO_PAIR = 3,
  THREE_OF_A_KIND = 4,
  STRAIGHT = 5,
  FLUSH = 6,
  FULL_HOUSE = 7,
  FOUR_OF_A_KIND = 8,
  STRAIGHT_FLUSH = 9,
  ROYAL_FLUSH = 10,
}

export interface EvaluatedHand {
  rank: HandRank;
  rankName: string;
  cards: Card[];
  kickers: number[];
}

function getCombinations<T>(arr: T[], size: number): T[][] {
  if (size > arr.length) return [];
  if (size === arr.length) return [arr];
  if (size === 1) return arr.map((item) => [item]);

  const combinations: T[][] = [];

  for (let i = 0; i <= arr.length - size; i++) {
    const head = arr[i];
    const tailCombinations = getCombinations(arr.slice(i + 1), size - 1);
    for (const tail of tailCombinations) {
      combinations.push([head, ...tail]);
    }
  }

  return combinations;
}

function evaluateFiveCards(cards: Card[]): EvaluatedHand {
  const parsed = cards.map((c) => parseCard(c));
  const ranks = parsed.map((p) => getRankValue(p.rank)).sort((a, b) => b - a);
  const suits = parsed.map((p) => p.suit);

  const isFlush = suits.every((s) => s === suits[0]);

  const uniqueRanks = [...new Set(ranks)].sort((a, b) => b - a);
  const isStraight =
    uniqueRanks.length === 5 &&
    (uniqueRanks[0] - uniqueRanks[4] === 4 ||
      (uniqueRanks[0] === 14 &&
        uniqueRanks[1] === 5 &&
        uniqueRanks[2] === 4 &&
        uniqueRanks[3] === 3 &&
        uniqueRanks[4] === 2));

  const isWheel = isStraight && uniqueRanks[0] === 14 && uniqueRanks[1] === 5;

  const rankCounts = new Map<number, number>();
  for (const rank of ranks) {
    rankCounts.set(rank, (rankCounts.get(rank) || 0) + 1);
  }

  const counts = [...rankCounts.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  if (isFlush && isStraight) {
    if (uniqueRanks[0] === 14 && uniqueRanks[1] === 13) {
      return {
        rank: HandRank.ROYAL_FLUSH,
        rankName: 'Royal Flush',
        cards,
        kickers: uniqueRanks,
      };
    }
    return {
      rank: HandRank.STRAIGHT_FLUSH,
      rankName: 'Straight Flush',
      cards,
      kickers: isWheel ? [5, 4, 3, 2, 1] : uniqueRanks,
    };
  }

  if (counts[0][1] === 4) {
    return {
      rank: HandRank.FOUR_OF_A_KIND,
      rankName: 'Four of a Kind',
      cards,
      kickers: [counts[0][0], counts[1][0]],
    };
  }

  if (counts[0][1] === 3 && counts[1][1] === 2) {
    return {
      rank: HandRank.FULL_HOUSE,
      rankName: 'Full House',
      cards,
      kickers: [counts[0][0], counts[1][0]],
    };
  }

  if (isFlush) {
    return {
      rank: HandRank.FLUSH,
      rankName: 'Flush',
      cards,
      kickers: ranks,
    };
  }

  if (isStraight) {
    return {
      rank: HandRank.STRAIGHT,
      rankName: 'Straight',
      cards,
      kickers: isWheel ? [5, 4, 3, 2, 1] : uniqueRanks,
    };
  }

  if (counts[0][1] === 3) {
    return {
      rank: HandRank.THREE_OF_A_KIND,
      rankName: 'Three of a Kind',
      cards,
      kickers: [counts[0][0], counts[1][0], counts[2][0]],
    };
  }

  if (counts[0][1] === 2 && counts[1][1] === 2) {
    return {
      rank: HandRank.TWO_PAIR,
      rankName: 'Two Pair',
      cards,
      kickers: [
        Math.max(counts[0][0], counts[1][0]),
        Math.min(counts[0][0], counts[1][0]),
        counts[2][0],
      ],
    };
  }

  if (counts[0][1] === 2) {
    return {
      rank: HandRank.ONE_PAIR,
      rankName: 'One Pair',
      cards,
      kickers: [counts[0][0], counts[1][0], counts[2][0], counts[3][0]],
    };
  }

  return {
    rank: HandRank.HIGH_CARD,
    rankName: 'High Card',
    cards,
    kickers: ranks,
  };
}

export function evaluateHand(holeCards: Card[], board: Card[]): EvaluatedHand {
  const allCards = [...holeCards, ...board];
  const combinations = getCombinations(allCards, 5);

  let bestHand: EvaluatedHand | null = null;

  for (const combo of combinations) {
    const evaluated = evaluateFiveCards(combo);

    if (!bestHand || compareHands(evaluated, bestHand) > 0) {
      bestHand = evaluated;
    }
  }

  return bestHand!;
}

export function compareHands(
  hand1: EvaluatedHand,
  hand2: EvaluatedHand,
): number {
  if (hand1.rank !== hand2.rank) {
    return hand1.rank - hand2.rank;
  }

  for (let i = 0; i < hand1.kickers.length; i++) {
    if (hand1.kickers[i] !== hand2.kickers[i]) {
      return hand1.kickers[i] - hand2.kickers[i];
    }
  }

  return 0;
}

export function getHandDescription(holeCards: Card[], board: Card[]): string {
  const evaluated = evaluateHand(holeCards, board);

  const rankNames: Record<number, string> = {
    14: 'Ace',
    13: 'King',
    12: 'Queen',
    11: 'Jack',
    10: 'Ten',
    9: 'Nine',
    8: 'Eight',
    7: 'Seven',
    6: 'Six',
    5: 'Five',
    4: 'Four',
    3: 'Three',
    2: 'Two',
  };

  const pluralize = (rank: number) => {
    if (rank === 6) return 'Sixes';
    return rankNames[rank] + 's';
  };

  switch (evaluated.rank) {
    case HandRank.ROYAL_FLUSH:
      return 'Royal Flush';
    case HandRank.STRAIGHT_FLUSH:
      return `Straight Flush, ${rankNames[evaluated.kickers[0]]} high`;
    case HandRank.FOUR_OF_A_KIND:
      return `Four of a Kind, ${pluralize(evaluated.kickers[0])}`;
    case HandRank.FULL_HOUSE:
      return `Full House, ${pluralize(evaluated.kickers[0])} full of ${pluralize(evaluated.kickers[1])}`;
    case HandRank.FLUSH:
      return `Flush, ${rankNames[evaluated.kickers[0]]} high`;
    case HandRank.STRAIGHT:
      return `Straight, ${rankNames[evaluated.kickers[0]]} high`;
    case HandRank.THREE_OF_A_KIND:
      return `Three of a Kind, ${pluralize(evaluated.kickers[0])}`;
    case HandRank.TWO_PAIR:
      return `Two Pair, ${pluralize(evaluated.kickers[0])} and ${pluralize(evaluated.kickers[1])}`;
    case HandRank.ONE_PAIR:
      return `Pair of ${pluralize(evaluated.kickers[0])}`;
    case HandRank.HIGH_CARD:
      return `High Card, ${rankNames[evaluated.kickers[0]]}`;
    default:
      return 'Unknown';
  }
}

