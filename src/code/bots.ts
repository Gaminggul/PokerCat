import { prisma } from "../server/db";
import type { MPGameState } from "./classes/mp_game_state";
import type { PlayerAction } from "./game_data";
import { getBotAction, type BotConfig } from "./bot";

const BOT_NAMES = [
    "Ada",
    "Boris",
    "Cleo",
    "Diego",
    "Enzo",
    "Fritz",
    "Greta",
    "Hugo",
    "Ivy",
    "Jasper",
    "Kira",
    "Lars",
];

const BOT_PREFIX = "🤖 ";

const DEFAULT_BOT_CONFIG: BotConfig = {
    riskiness: 0.35,
    randomness: 0.18,
};

/** Pick a bot display name that isn't already used in the lobby. */
export function pick_bot_name(taken: Iterable<string>): string {
    const takenSet = new Set(taken);
    for (const name of BOT_NAMES) {
        const candidate = `${BOT_PREFIX}${name}`;
        if (!takenSet.has(candidate)) return candidate;
    }
    let i = 2;
    while (takenSet.has(`${BOT_PREFIX}Bot ${i}`)) i++;
    return `${BOT_PREFIX}Bot ${i}`;
}

export function bot_avatar(name: string): string {
    const seed = encodeURIComponent(name.replace(BOT_PREFIX, "").trim());
    return `https://api.dicebear.com/7.x/bottts/svg?seed=${seed}`;
}

/**
 * Advance the game while it's a bot's turn to act, then broadcast the result.
 * Safe to call after any human action, game start or restart - if the current
 * player is human (or there's no game) it just distributes once.
 */
export async function run_bot_turns(game: MPGameState): Promise<void> {
    const playerIds = game.instance.current_game_state.players.map((p) =>
        p.get_pid(),
    );

    const botIds = new Set(
        (
            await prisma.user.findMany({
                where: { bot: true, id: { in: playerIds } },
                select: { id: true },
            })
        ).map((u) => u.id),
    );

    if (botIds.size > 0) {
        let guard = 0;
        while (!game.instance.has_ended() && guard++ < 300) {
            const current =
                game.instance.current_game_state.awaited_players()[0];
            if (!current || !botIds.has(current.get_pid())) break;

            const pid = current.get_pid();
            let action: PlayerAction;
            try {
                action = getBotAction(
                    game.instance.visualize(pid),
                    DEFAULT_BOT_CONFIG,
                );
            } catch {
                action = { type: "fold" };
            }

            try {
                game.instance.action(action, pid);
            } catch {
                // The bot produced an illegal action for the current state -
                // fold instead so the hand can never get stuck on it.
                try {
                    game.instance.action({ type: "fold" }, pid);
                } catch {
                    break;
                }
            }
        }
    }

    await game.distribute();
}
