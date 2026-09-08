import type { GameVariants } from "./game_instance";
import { GameInstance } from "./game_instance";
import type { GameState, Player } from "../interfaces/player";
import { CardIdSchema } from "../card_tuple";
import { type CardId } from "../cards";
import type { PlayerAction } from "../game_data";
import { type NonEmptyArray, isNonEmptyArray } from "functional-utilities";
import { type BotConfig } from "../bot";
import { type GetProperties } from "../../utils/get_properties";
import { type PlayerState } from "@prisma/client";

export class SPPlayer implements Player {
    id: string;
    card1: CardId;
    card2: CardId;
    state: PlayerState;
    chip_amount: number;
    bet: number;
    total_bet: number;
    gameId: string;
    had_turn: boolean;
    name: string;
    bot: BotConfig | undefined;

    constructor(data: GetProperties<SPPlayer>) {
        this.id = data.id;
        this.card1 = data.card1;
        this.card2 = data.card2;
        this.state = data.state;
        this.chip_amount = data.chip_amount;
        this.bet = data.bet;
        this.total_bet = data.total_bet;
        this.gameId = data.gameId;
        this.had_turn = data.had_turn;
        this.name = data.name;
        this.bot = data.bot;
    }

    get_pid(): string {
        return this.id;
    }

    get_name(): string {
        return this.name;
    }

    get_state(): PlayerState {
        return this.state;
    }

    get_chip_amount(): number {
        return this.chip_amount;
    }

    get_current_bet(): number {
        return this.bet;
    }

    update_chip_amount(amount: number): void {
        this.chip_amount = amount;
    }

    update_current_bet(amount: number): void {
        this.bet = amount;
    }

    get_total_bet(): number {
        return this.total_bet;
    }

    update_total_bet(amount: number): void {
        this.total_bet = amount;
    }

    fold(): void {
        this.state = "folded";
    }

    set_all_in(): void {
        this.state = "allin";
    }

    get_cards(): [CardId, CardId] {
        return [CardIdSchema.parse(this.card1), CardIdSchema.parse(this.card2)];
    }

    get_had_turn(): boolean {
        return this.had_turn;
    }

    set_had_turn(had_turn: boolean): void {
        this.had_turn = had_turn;
    }
}

const events = {
    on_start: () => {},
    on_end: () => {},
} satisfies typeof GameInstance.prototype.events;

export class SPGameState implements GameState<SPPlayer> {
    instance: GameInstance<SPPlayer>;

    constructor(instance: GameInstance<SPPlayer>) {
        this.instance = instance;
    }

    action(action: PlayerAction, pid: string) {
        this.instance.action(action, pid);
    }

    static generate(
        game_id: string,
        users: NonEmptyArray<{
            id: string;
            name: string;
            chips: number;
            bot: BotConfig | undefined;
        }>,
        variant: GameVariants,
    ): SPGameState {
        const new_instance = GameInstance.generate_new(
            game_id,
            users,
            variant,
            (user, data) =>
                new SPPlayer({
                    id: user.id,
                    card1: data.card1,
                    card2: data.card2,
                    state: data.state,
                    chip_amount: user.chips,
                    bet: data.bet,
                    total_bet: data.total_bet,
                    gameId: game_id,
                    had_turn: data.had_turn,
                    name: user.name,
                    bot: user.bot,
                }),
            events,
        );
        return new SPGameState(new_instance);
    }

    /**
     * Starts the next hand. Returns false (and leaves the finished hand's
     * state untouched) if fewer than two players still have chips, since a
     * hand can't be played with less than that.
     */
    restart(): boolean {
        // Rotate players by one seat so blinds move each round, same as
        // multiplayer (see requestGameRestart), and drop anyone who busted
        // out (0 chips) - they can no longer post blinds or play a hand.
        const players = this.instance.current_game_state.players;
        const rotated = [...players.slice(1), players[0]].filter(
            (p) => p.get_chip_amount() > 0,
        );
        if (!isNonEmptyArray(rotated) || rotated.length < 2) {
            return false;
        }
        this.instance = this.instance.restart(
            rotated,
            (u, data) =>
                new SPPlayer({
                    id: u.id,
                    card1: data.card1,
                    card2: data.card2,
                    state: data.state,
                    chip_amount: u.chip_amount,
                    bet: data.bet,
                    total_bet: data.total_bet,
                    gameId: this.instance.id,
                    had_turn: data.had_turn,
                    name: u.name,
                    bot: u.bot,
                }),
        );
        return true;
    }
}
