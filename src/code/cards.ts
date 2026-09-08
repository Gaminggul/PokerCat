import { isNonEmptyArray, panic, typed_entries } from "functional-utilities";
import { max, maxBy, sortBy, uniq } from "lodash-es";
import { CardIdsSchema } from "./card_tuple";

const suits = ["clubs", "diamonds", "hearts", "spades"] as const;
type SuitId = (typeof suits)[number];

const ranks = [
    ["2", 2],
    ["3", 3],
    ["4", 4],
    ["5", 5],
    ["6", 6],
    ["7", 7],
    ["8", 8],
    ["9", 9],
    ["10", 10],
    ["jack", 11],
    ["queen", 12],
    ["king", 13],
    ["ace", 14],
] as const;

export const cards = suits.flatMap((suit) =>
    ranks.map(([rank]) => `${suit}_${rank}` as const),
);

export type CardId = (typeof cards)[number];

type RankId = (typeof ranks)[number][0];

const score_map = new Map(ranks.map(([rank, score]) => [rank, score]));

export type CombinationId =
    | "royal_flush"
    | "straight_flush"
    | "four_of_a_kind"
    | "full_house"
    | "flush"
    | "straight"
    | "three_of_a_kind"
    | "two_pair"
    | "pair"
    | "high_card";

function parse_card(card: CardId): [SuitId, RankId] {
    const [suit, rank] = card.split("_");
    return [suit, rank] as [SuitId, RankId];
}

function split_into_suits(cards: CardId[]): Record<SuitId, CardId[]> {
    return cards.reduce(
        (acc, card) => {
            const [suit] = parse_card(card);
            acc[suit] = [...(acc[suit] || []), card];
            return acc;
        },
        {} as Record<SuitId, CardId[]>,
    );
}

function split_into_ranks(cards: CardId[]): Record<RankId, CardId[]> {
    return cards.reduce(
        (acc, card) => {
            const [, rank] = parse_card(card);
            acc[rank] = [...(acc[rank] || []), card];
            return acc;
        },
        {} as Record<RankId, CardId[]>,
    );
}

function get_card_score(card: CardId): number {
    const [, rank] = parse_card(card);
    return get_rank_score(rank);
}

function get_rank_score(rank: RankId): number {
    return score_map.get(rank) ?? panic(`Invalid card rank: ${rank}`);
}

function sort_cards_by_rank(cards: CardId[]): CardId[] {
    return sortBy(cards, (card) => get_card_score(card));
}

// Encodes an ordered list of tie-break ranks (most significant first, each
// 2-14) into a single comparable integer, base 15 so a single rank (max 14)
// never carries into the next "digit". Scores are only ever compared
// between hands of the same combination, so this doesn't need to be
// comparable across combination types.
function pack_score(ranks: number[]): number {
    return ranks.reduce((acc, r) => acc * 15 + r, 0);
}

function top_n_scores(cards: CardId[], n: number): number[] {
    return sort_cards_by_rank(cards)
        .reverse()
        .slice(0, n)
        .map(get_card_score);
}

function longest_consecutive_sequence(arr: number[]): number[] {
    // return the longest consecutive sequence in the array
    // e.g. [1, 2, 3, 5, 6, 7, 9, 10, 11] -> [9, 10, 11]
    let longest: number[] = [];
    let current: number[] = [];
    for (const num of arr) {
        if (
            current.length === 0 ||
            num === (current.at(-1) ?? panic("out of bounds")) + 1
        ) {
            current.push(num);
        } else {
            if (current.length > longest.length) {
                longest = current;
            }
            current = [num];
        }
    }
    if (current.length > longest.length) {
        longest = current;
    }
    return longest;
}

type CombinationEvaluator = (cards: CardId[]) =>
    | {
          type: "some";
          score: number; // This is used for tie-breaking
      }
    | {
          type: "none";
      };

interface Combination {
    id: CombinationId;
    evaluate: CombinationEvaluator;
    base_score: number;
}

function rank_evaluate(rank_amounts: number[]): CombinationEvaluator {
    // pair is [2]
    // two_pair is [2, 2]
    // three_of_a_kind is [3]
    // full_house is [3, 2] and so on

    // Largest group requirement first. A group of 3 also satisfies a
    // requirement of 2, so a full house ([3, 2]) must claim its
    // three-of-a-kind before its pair - otherwise a hand like KKK55 would
    // greedily claim the Kings as the "pair" (highest-ranked group with at
    // least 2 cards) and then fail to find a three-of-a-kind among what's
    // left, missing the full house entirely.
    const sorted_rank_amounts = sortBy(rank_amounts, (n) => -n);
    return (cards: CardId[]) => {
        let remaining_ranks = typed_entries(split_into_ranks(cards));
        const claimed_ranks: number[] = [];

        for (const rank_amount of sorted_rank_amounts) {
            const valid_ranks = remaining_ranks.filter(
                ([, group]) => group.length >= rank_amount,
            );
            if (!isNonEmptyArray(valid_ranks)) {
                return {
                    type: "none",
                };
            }
            const best =
                maxBy(valid_ranks, ([rank]) => get_rank_score(rank)) ??
                panic("No best rank");
            claimed_ranks.push(get_rank_score(best[0]));
            remaining_ranks = remaining_ranks.filter(
                ([rank]) => rank !== best[0],
            );
        }

        // Kickers: the highest remaining single cards, enough to round the
        // hand out to 5 cards total, so hands with the same primary
        // group(s) are still ranked correctly against each other.
        const used_card_count = sorted_rank_amounts.reduce((a, b) => a + b, 0);
        const kicker_count = Math.max(0, 5 - used_card_count);
        const kickers = sortBy(
            remaining_ranks.map(([rank]) => get_rank_score(rank)),
        )
            .reverse()
            .slice(0, kicker_count);

        return {
            type: "some",
            score: pack_score([...claimed_ranks, ...kickers]),
        };
    };
}

function calculateSuitSequences(cards: CardId[]): [SuitId, number[]][] {
    const suits = split_into_suits(cards);
    return typed_entries(suits).map(([suit, cards]) => {
        const sorted_cards = sort_cards_by_rank(cards);
        let ranks = sorted_cards.map(get_card_score);
        if (ranks.includes(14)) {
            ranks = [1, ...ranks];
        }
        const longest = longest_consecutive_sequence(ranks);
        return [suit, longest] as [SuitId, number[]];
    });
}

export const combinations = [
    {
        id: "high_card",
        evaluate: (cards: CardId[]) => {
            if (cards.length === 0) {
                return {
                    type: "none",
                };
            }
            return {
                type: "some",
                score: pack_score(top_n_scores(cards, 5)),
            };
        },
        base_score: 1,
    },
    {
        id: "pair",
        evaluate: rank_evaluate([2]),
        base_score: 2,
    },
    {
        id: "two_pair",
        evaluate: rank_evaluate([2, 2]),
        base_score: 3,
    },
    {
        id: "three_of_a_kind",
        evaluate: rank_evaluate([3]),
        base_score: 4,
    },
    {
        id: "straight",
        evaluate: (cards: CardId[]) => {
            const sorted_cards = sort_cards_by_rank(cards);
            let ranks = uniq(sorted_cards.map(get_card_score));
            if (ranks.includes(14)) {
                // consider Ace as 1 and check for straight
                ranks = [1, ...ranks];
            }
            const longest = longest_consecutive_sequence(ranks);
            if (longest.length < 5) {
                return {
                    type: "none",
                };
            }
            return {
                type: "some",
                score: max(longest) ?? panic("No cards"),
            };
        },
        base_score: 5,
    },
    {
        id: "flush",
        evaluate: (cards: CardId[]) => {
            const suits = split_into_suits(cards);
            const valid_suits = Object.values(suits).filter(
                (cards) => cards.length >= 5,
            );
            if (!isNonEmptyArray(valid_suits)) {
                return {
                    type: "none",
                };
            }
            // Can't actually happen with a 7-card hand (2 hole + 5 board),
            // but pick the best-ranked suit if it somehow could.
            const best_suit =
                maxBy(valid_suits, (suit_cards) =>
                    pack_score(top_n_scores(suit_cards, 5)),
                ) ?? panic("No cards");
            return {
                type: "some",
                score: pack_score(top_n_scores(best_suit, 5)),
            };
        },
        base_score: 6,
    },
    {
        id: "full_house",
        evaluate: rank_evaluate([3, 2]),
        base_score: 7,
    },
    {
        id: "four_of_a_kind",
        evaluate: rank_evaluate([4]),
        base_score: 8,
    },
    {
        id: "straight_flush",
        evaluate: (cards: CardId[]) => {
            const suit_sequences = calculateSuitSequences(cards);
            const valid_suit_sequences = suit_sequences.filter(
                ([, sequence]) => sequence.length >= 5,
            );
            if (valid_suit_sequences.length === 0) {
                return {
                    type: "none",
                };
            }
            return {
                type: "some",
                score:
                    max(
                        valid_suit_sequences.map(
                            ([, sequence]) =>
                                max(sequence) ?? panic("No cards"),
                        ),
                    ) ?? panic("No cards"),
                suit: (valid_suit_sequences[0] ?? panic())[0], // add the suit to the returned value
            };
        },
        base_score: 9,
    },
    {
        id: "royal_flush",
        evaluate: (cards: CardId[]) => {
            const suit_sequences = calculateSuitSequences(cards);
            const royal_sequences = suit_sequences.filter(
                ([, sequence]) => sequence.includes(14) && sequence.length >= 5,
            );
            if (royal_sequences.length === 0) {
                return {
                    type: "none",
                };
            }
            return {
                type: "some",
                score:
                    max(
                        royal_sequences.map(
                            ([, sequence]) =>
                                max(sequence) ?? panic("No cards"),
                        ),
                    ) ?? panic("No cards"),
                suit: (royal_sequences[0] ?? panic())[0], // add the suit to the returned value
            };
        },
        base_score: 10,
    },
] satisfies Combination[];

export type CombinationResult =
    | {
          type: "some";
          combination: CombinationId;
          cards: CardId[];
          base_score: number;
          score: number;
      }
    | {
          type: "none";
      };

export function get_combination(cards: CardId[]): CombinationResult {
    if (cards.length === 0) {
        return {
            type: "none",
        };
    }
    const parsed = CardIdsSchema.parse(cards);
    const combinations_with_cards = combinations
        .map((combination) => {
            const combination_cards = combination.evaluate(parsed);
            if (combination_cards.type === "none") {
                return undefined;
            }
            return {
                combination: combination.id,
                base_score: combination.base_score,
                score: combination_cards.score,
            };
        })
        .filter((v) => v !== undefined) as {
        combination: CombinationId;
        score: number;
        base_score: number;
    }[];
    if (combinations_with_cards.length === 0) {
        return {
            type: "none",
        };
    }
    const best_combination =
        maxBy(
            combinations_with_cards,
            (combination) => combination.base_score,
        ) ?? panic("No combinations");
    return {
        type: "some",
        combination: best_combination.combination,
        cards: CardIdsSchema.parse(cards),
        score: best_combination.score,
        base_score: best_combination.base_score,
    };
}

export function filter_cards(cards: (CardId | "hidden")[]): CardId[] {
    return cards.filter((card): card is CardId => card !== "hidden");
}
