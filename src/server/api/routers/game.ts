import { TableStateActionSchema } from "../../../code/game_data";
import { prisma } from "../../db";

import { createTRPCRouter, protectedProcedure } from "../trpc";
import { isNonEmptyArray, panic } from "functional-utilities";

import { MPGameState } from "../../../code/classes/mp_game_state";
import { MPUser } from "../../../code/classes/mp_user";

export const gameRouter = createTRPCRouter({
    getChannelId: protectedProcedure.query(async ({ ctx }) => {
        const user = ctx.session.user;
        const channel =
            (
                await prisma.player.findUnique({
                    where: {
                        id: user.id,
                    },
                    select: { user: { select: { channel: true } } },
                })
            )?.user.channel ?? null;
        return channel;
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

        // Rotate players so blinds move each round
        const rotated = [
            ...playerRecord.game.players.slice(blindIndex % playerCount),
            ...playerRecord.game.players.slice(0, blindIndex % playerCount),
        ];

        if (!isNonEmptyArray(rotated)) {
            throw new Error("No players after rotation");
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

        await generated_game.distribute();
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
            await game.distribute();
        }),
});
