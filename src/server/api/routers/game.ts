import { TableStateActionSchema } from "../../../code/game_data";
import { prisma } from "../../db";

import { createTRPCRouter, protectedProcedure } from "../trpc";
import { isNonEmptyArray, panic } from "functional-utilities";

import { MPGameState } from "../../../code/classes/mp_game_state";
import { MPUser } from "../../../code/classes/mp_user";
import { ensure_user_channel } from "../../../code/channel";
import { run_bot_turns } from "../../../code/bots";

export const gameRouter = createTRPCRouter({
    // Not just game-related: this is the user's private/presence channel,
    // valid as soon as they're logged in (game or no game). Kept on the
    // game router since that's where existing clients already call it from.
    getChannelId: protectedProcedure.query(async ({ ctx }) => {
        return ensure_user_channel(ctx.session.user.id);
    }),

    getVisualGameState: protectedProcedure.query(async ({ ctx }) => {
        const user = ctx.session.user;
        const lobby = await prisma.lobby.findFirst({
            where: {
                users: {
                    some: {
                        id: user.id,
                    },
                },
            },
            include: {
                game: {
                    include: {
                        players: {
                            include: {
                                user: true,
                            },
                        },
                    },
                },
            },
        });
        if (lobby === null) {
            return "not_in_lobby";
        }
        if (lobby.game === null) {
            return "lobby_not_started";
        }
        const game = MPGameState.from_prisma_data(lobby.game);
        return game.instance.visualize(user.id);
    }),

    requestGameRestart: protectedProcedure.mutation(async ({ ctx }) => {
        const user = ctx.session.user;
        const playerRecord =
            (await prisma.player.findUnique({
                where: {
                    id: user.id,
                },
                include: {
                    game: {
                        include: {
                            players: {
                                include: {
                                    user: true,
                                },
                            },
                            lobby: true,
                        },
                    },
                },
            })) ?? panic("Player not found");
        if (!playerRecord.game.restartAt) {
            throw new Error("Restart not scheduled");
        }
        if (!isNonEmptyArray(playerRecord.game.players)) {
            throw new Error("No players in game");
        }

        const { lobby } = playerRecord.game;
        const blindIndex = lobby?.blindIndex ?? 0;
        const playerCount = playerRecord.game.players.length;

        // Rotate players so blinds move each round, and drop anyone who
        // busted out (0 chips) - they can no longer post blinds or play a
        // hand, and would otherwise be forced into a negative balance.
        const rotated = [
            ...playerRecord.game.players.slice(blindIndex % playerCount),
            ...playerRecord.game.players.slice(0, blindIndex % playerCount),
        ].filter((p) => p.chip_amount > 0);

        if (!isNonEmptyArray(rotated)) {
            throw new Error("No players after rotation");
        }
        if (rotated.length < 2) {
            throw new Error(
                "Not enough players with chips remaining to start another hand",
            );
        }

        console.log(playerRecord.id, playerRecord.game.id);

        const generated_game = MPGameState.generate(
            playerRecord.game.id,
            rotated.map((p) => {
                const mpUser = new MPUser(p.user);
                mpUser.chips = p.chip_amount;
                return mpUser;
            }),
            "texas_holdem",
        );

        // Increment blindIndex for next round
        if (lobby) {
            await prisma.lobby.update({
                where: { id: lobby.id },
                data: { blindIndex: blindIndex + 1 },
            });
        }

        await run_bot_turns(generated_game);
    }),

    submitGameAction: protectedProcedure
        .input(TableStateActionSchema)
        .mutation(async ({ input, ctx }) => {
            const user = ctx.session.user;
            const player =
                (await prisma.player.findUnique({
                    where: {
                        id: user.id,
                    },
                    include: {
                        game: {
                            include: {
                                players: {
                                    include: {
                                        user: true,
                                    },
                                },
                            },
                        },
                    },
                })) ?? panic("Player not found");
            const game = MPGameState.from_prisma_data(player.game);
            game.instance.action(input, player.id);
            await run_bot_turns(game);
        }),
});
