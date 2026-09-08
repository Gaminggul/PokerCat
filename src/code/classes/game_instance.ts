import {
    type NonEmptyArray,
    isNonEmptyArray,
    panic,
} from "functional-utilities";
import { get_combination, type CardId, type CombinationId } from "../cards";
import type { HandWinner, PlayerAction, VisualGameState } from "../game_data";
import { cloneDeep, max, uniq } from "lodash-es";
import type { Player } from "../interfaces/player";
import { create_deck } from "../create_deck";
import dayjs from "dayjs";
import { z } from "zod";
import type { GetProperties } from "../../utils/get_properties";
import { type PlayerState } from "@prisma/client";

export type NewPlayerData = {
    bet: number;
    total_bet: number;
    card1: CardId;
    card2: CardId;
    state: PlayerState;
    had_turn: boolean;
};

// One winning share of a hand: `player` receives `amount` chips. Split out
// from get_winners() so side pots (players who went all-in for different
// amounts) are paid out fairly instead of splitting the whole pot evenly
// among every winner regardless of how much each of them put in.
export type Payout<P extends Player> = {
    player: P;
    amount: number;
    // The best hand this player showed down, if this payout came from
    // winning a showdown (undefined if everyone else folded).
    combination?: CombinationId;
};

export const GameVariantsSchema = z.union([
    z.literal("texas_holdem"),
    z.literal("async_texas_holdem"),
]);

export type GameVariants = z.infer<typeof GameVariantsSchema>;

export class PureGameState<P extends Player> {
    centerCards: CardId[];
    centerRevealAmount: number;
    players: NonEmptyArray<P>;
    pot: number;
    variant: GameVariants;

    constructor(props: GetProperties<PureGameState<P>>) {
        this.centerCards = props.centerCards;
        this.centerRevealAmount = props.centerRevealAmount;
        this.players = props.players;
        this.variant = props.variant;
        this.pot = props.pot;
    }

    get_player(pid: string): P | undefined {
        return this.players.find((p) => p.get_pid() === pid);
    }

    static generate<U, P extends Player>(
        users: NonEmptyArray<U>,
        variant: GameVariants,
        init_player: (u: U, d: NewPlayerData) => P,
    ): PureGameState<P> {
        const deck = create_deck();
        const small_blind_value = 5;
        const players = users.map((user) =>
            init_player(user, {
                // Blinds are posted below, capped to what each player can
                // actually afford (short-stacked players go all-in for less).
                bet: 0,
                total_bet: 0,
                //hand: ["spades_10", "hearts_9"],
                card1: deck.pop() ?? panic("No more cards"),
                card2: deck.pop() ?? panic("No more cards"),
                state: "active",
                had_turn: false,
            } satisfies NewPlayerData),
        );

        players.forEach((p, i) => {
            const desired_bet =
                i === 0
                    ? small_blind_value
                    : i === 1
                    ? small_blind_value * 2
                    : 0;
            if (desired_bet === 0) {
                return;
            }
            const bet = Math.min(desired_bet, p.get_chip_amount());
            p.update_current_bet(bet);
            if (bet > 0 && bet === p.get_chip_amount()) {
                p.set_all_in();
            }
        });

        const centerCards: CardId[] = deck.splice(0, 5);
        // [
        //     "diamonds_queen",
        //     "clubs_king",
        //     "spades_jack",
        //     "spades_5",
        //     "clubs_queen",
        // ];

        return new PureGameState({
            centerCards,
            centerRevealAmount: 0,
            players,
            pot: 0,
            variant,
        });
    }

    get_player_index(pid: string): number | undefined {
        const index = this.players.findIndex((p) => p.get_pid() === pid);
        return index === -1 ? undefined : index;
    }

    is_active(pid: string): boolean {
        const p = this.get_player(pid) ?? panic(`Player ${pid} not found`);
        return (
            p.get_state() !== "folded" &&
            p.get_chip_amount() - p.get_current_bet() > 0
        );
    }

    active_players(): P[] {
        return this.players.filter((p) => this.is_active(p.get_pid()));
    }

    // Players still in contention for the pot: everyone who hasn't folded,
    // including players who are all-in (they can't act anymore, but they
    // can still win). Unlike active_players(), this must NOT be used to
    // decide whose turn it is.
    showdown_players(): P[] {
        return this.players.filter((p) => p.get_state() !== "folded");
    }

    min_bet(): number {
        return max(this.active_players().map((p) => p.get_current_bet())) ?? 0;
    }

    awaited_players(): P[] {
        const min_bet = this.min_bet();
        return this.active_players().filter(
            (p) => !p.get_had_turn() || p.get_current_bet() < min_bet,
        );
    }

    action(
        action: PlayerAction,
        pid: string,
        on_end: (payouts: NonEmptyArray<Payout<P>>) => void,
    ): PureGameState<P> {
        if (this.variant === "texas_holdem") {
            const current_player = this.awaited_players()[0];
            if (!current_player) {
                throw new Error("No more turns this round");
            }
            if (pid !== current_player.get_pid()) {
                throw new Error("Not your turn");
            }
        }
        return this.force_action(action, pid, on_end);
    }

    clone(): PureGameState<P> {
        return cloneDeep(this);
    }

    force_action(
        action: PlayerAction,
        pid: string,
        on_end: (payouts: NonEmptyArray<Payout<P>>) => void,
    ): PureGameState<P> {
        const new_state = this.clone();
        const p = new_state.get_player(pid) ?? panic("Invalid Player id");
        if (action.type === "bet") {
            if (!Number.isInteger(action.bet) || action.bet < 0) {
                throw new Error("Invalid bet amount");
            }
            if (action.bet > p.get_chip_amount()) {
                throw new Error("Bet exceeds available chips");
            }
            // A bet below the table minimum is only allowed if it puts the
            // player all-in (they don't have enough chips to match it).
            const is_all_in = action.bet === p.get_chip_amount();
            if (action.bet < new_state.min_bet() && !is_all_in) {
                throw new Error("Bet too low");
            }
            p.set_had_turn(true);
            p.update_current_bet(action.bet);
            if (is_all_in) {
                p.set_all_in();
            }
        } else if (action.type === "fold") {
            p.fold();
        }

        const awaited_players = new_state.awaited_players();

        if (awaited_players.length !== 0) {
            return new_state;
        }

        new_state.players.forEach((p) => {
            new_state.pot += p.get_current_bet();
            p.update_chip_amount(p.get_chip_amount() - p.get_current_bet());
            p.update_total_bet(p.get_total_bet() + p.get_current_bet());
            p.update_current_bet(0);
            p.set_had_turn(false);
        });

        if (new_state.centerRevealAmount === 0) {
            new_state.centerRevealAmount = 3;
        } else {
            new_state.centerRevealAmount++;
        }
        if (
            new_state.centerRevealAmount === 6 ||
            new_state.active_players().length <= 1
        ) {
            new_state.centerRevealAmount = 5;
            // Must use new_state here, not this: new_state has this action's
            // fold/bet applied and the pot/chip_amount updates from the loop
            // above, while `this` is the pre-action snapshot.
            on_end(new_state.get_payouts());
        }

        return new_state;
    }

    /**
     * Splits the pot into side pots and pays each one out to the best
     * hand(s) among the players eligible to win it, so a player who went
     * all-in for less than everyone else only competes for the chips they
     * actually matched.
     *
     * Standard side-pot algorithm: sort players by how much they've put in
     * this hand (total_bet); each distinct contribution level forms a
     * "layer" worth (level - previous level) * (number of players who
     * contributed at least that much). Only non-folded players who reached
     * that level can win that layer.
     */
    get_payouts(): NonEmptyArray<Payout<P>> {
        const strengths = new Map<
            string,
            { base_score: number; score: number; combination?: CombinationId }
        >();
        for (const p of this.showdown_players()) {
            const combination = get_combination(
                p.get_cards().concat(this.centerCards),
            );
            strengths.set(
                p.get_pid(),
                combination.type === "none"
                    ? { base_score: 0, score: 0 }
                    : combination,
            );
        }

        const contributors = this.players
            .filter((p) => p.get_total_bet() > 0)
            .map((p) => ({
                player: p,
                contributed: p.get_total_bet(),
                folded: p.get_state() === "folded",
            }));
        const levels = uniq(contributors.map((c) => c.contributed)).sort(
            (a, b) => a - b,
        );

        const payouts = new Map<string, Payout<P>>();
        const add_payout = (player: P, amount: number) => {
            if (amount <= 0) {
                return;
            }
            const existing = payouts.get(player.get_pid());
            if (existing) {
                existing.amount += amount;
            } else {
                payouts.set(player.get_pid(), {
                    player,
                    amount,
                    combination: strengths.get(player.get_pid())?.combination,
                });
            }
        };

        let previous_level = 0;
        for (const level of levels) {
            const layer_contributors = contributors.filter(
                (c) => c.contributed >= level,
            );
            const layer_amount =
                (level - previous_level) * layer_contributors.length;
            previous_level = level;
            if (layer_amount <= 0) {
                continue;
            }

            let eligible = layer_contributors.filter((c) => !c.folded);
            if (!isNonEmptyArray(eligible)) {
                // Nobody who could contest this layer is still in the hand
                // (shouldn't normally happen). Refund it to whoever put it
                // in rather than losing it.
                layer_contributors.forEach((c) =>
                    add_payout(c.player, level - previous_level),
                );
                continue;
            }

            const best_base =
                max(
                    eligible.map(
                        (c) => strengths.get(c.player.get_pid())?.base_score ?? 0,
                    ),
                ) ?? 0;
            eligible = eligible.filter(
                (c) =>
                    (strengths.get(c.player.get_pid())?.base_score ?? 0) ===
                    best_base,
            );
            const best_score =
                max(
                    eligible.map(
                        (c) => strengths.get(c.player.get_pid())?.score ?? 0,
                    ),
                ) ?? 0;
            const layer_winners = eligible.filter(
                (c) =>
                    (strengths.get(c.player.get_pid())?.score ?? 0) ===
                    best_score,
            );

            const base_share = Math.floor(layer_amount / layer_winners.length);
            let remainder = layer_amount - base_share * layer_winners.length;
            layer_winners.forEach((c) => {
                const share = remainder > 0 ? base_share + 1 : base_share;
                remainder = Math.max(0, remainder - 1);
                add_payout(c.player, share);
            });
        }

        const result = Array.from(payouts.values());
        if (!isNonEmptyArray(result)) {
            throw Error(
                "There are no winners, this means something likely went wrong, voiding the pot: " +
                    JSON.stringify(this, null, 2),
            );
        }
        return result;
    }

    is_spectating(pid: string): boolean {
        return !this.players.some((p) => p.get_pid() === pid);
    }
}

export class GameInstance<P extends Player> {
    id: string;
    current_game_state: PureGameState<P>;
    restartAt: Date | undefined;
    // Who won the hand that just ended and how much, for the "winner
    // announcement" shown while the table counts down to the next hand.
    // Cleared out whenever a new hand starts.
    last_payouts: Payout<P>[] | undefined;
    events: {
        on_start: () => void;
        on_end: (payouts: NonEmptyArray<Payout<P>>) => void;
    };

    constructor(props: GetProperties<GameInstance<P>>) {
        this.id = props.id;
        this.current_game_state = props.current_game_state;
        this.restartAt = props.restartAt;
        this.last_payouts = props.last_payouts;
        this.events = props.events;
    }

    static generate_new<U, P extends Player>(
        game_id: string,
        users: NonEmptyArray<U>,
        variant: GameVariants,
        init_player: (u: U, d: NewPlayerData) => P,
        events: typeof GameInstance.prototype.events,
    ): GameInstance<P> {
        return new GameInstance({
            id: game_id,
            restartAt: undefined,
            last_payouts: undefined,
            current_game_state: PureGameState.generate(
                users,
                variant,
                init_player,
            ),
            events,
        });
    }

    restart<U>(
        users: NonEmptyArray<U>,

        init_player: (u: U, d: NewPlayerData) => P,
    ): GameInstance<P> {
        return new GameInstance({
            id: this.id,
            restartAt: undefined,
            last_payouts: undefined,
            current_game_state: PureGameState.generate(
                users,
                this.current_game_state.variant,
                init_player,
            ),
            events: this.events,
        });
    }

    remove_player(pid: string) {
        const player = this.current_game_state.get_player(pid);
        if (!player) {
            return;
        }
        if (player.get_state() === "allin") {
            // They've already committed every chip they have and can't act
            // again either way - forcing a fold would just forfeit chips
            // they're still owed if they end up winning at showdown. Leave
            // them in; the hand resolves normally without any further input
            // from them.
            return;
        }
        this.current_game_state = this.current_game_state.force_action(
            { type: "fold" },
            pid,
            (payouts) => this.end_game(payouts),
        );
        this.current_game_state.players =
            this.current_game_state.players.filter(
                (p) => p.get_pid() !== pid,
            ) as NonEmptyArray<P>; // Safety: The game would have ended if there was only one player left
    }

    action(action: PlayerAction, pid: string) {
        this.current_game_state = this.current_game_state.action(
            action,
            pid,
            (payouts) => this.end_game(payouts),
        );
    }

    end_game(payouts: NonEmptyArray<Payout<P>>): void {
        payouts.forEach(({ player, amount }) => {
            player.update_chip_amount(player.get_chip_amount() + amount);
        });
        this.last_payouts = payouts;
        this.restartAt = dayjs().add(5, "second").toDate();
    }

    has_ended(): boolean {
        return !!this.restartAt;
    }

    visualize(pid: string): VisualGameState {
        const spectating = this.current_game_state.is_spectating(pid);
        const ended = this.has_ended();
        return {
            centerCards: this.current_game_state.centerCards.map((c, i) =>
                i < this.current_game_state.centerRevealAmount ? c : "hidden",
            ),
            players: this.current_game_state.players.map((p) => {
                const you = p.get_pid() === pid;
                const show = you || spectating || ended;
                const [card1, card2] = p.get_cards();
                return {
                    bet: p.get_current_bet(),
                    card1: show ? card1 : "hidden",
                    card2: show ? card2 : "hidden",
                    name: p.get_name(),
                    remainingChips: p.get_chip_amount(),
                    turn:
                        this.current_game_state.variant === "texas_holdem"
                            ? this.current_game_state
                                  .awaited_players()[0]
                                  ?.get_pid() === p.get_pid()
                            : this.current_game_state
                                  .awaited_players()
                                  .map((p) => p.get_pid())
                                  .includes(p.get_pid()),
                    you,
                    id: p.get_pid(),
                    state: p.get_state(),
                };
            }),
            pot: this.current_game_state.pot,
            id: this.id,
            restartAt: this.restartAt ? this.restartAt.getTime() : undefined,
            lastWinners: this.last_payouts?.map(
                ({ player, amount, combination }): HandWinner => ({
                    id: player.get_pid(),
                    name: player.get_name(),
                    amount,
                    combination,
                }),
            ),
        };
    }
}
