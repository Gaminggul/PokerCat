import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { prisma } from "../../../db";
import { v4 } from "uuid";
import { panic } from "functional-utilities";
import { default as dayjs } from "dayjs";
import { z } from "zod";
import { MPGameState } from "../../../../code/classes/mp_game_state";
import { MPLobby } from "../../../../code/classes/mp_lobby";
import { lobbyAction } from "./action";
import { lobby_ready } from "./ready";
import { bot_avatar, pick_bot_name, run_bot_turns } from "../../../../code/bots";

export const lobbyRouter = createTRPCRouter({
    pong: protectedProcedure.mutation(async ({ ctx }) => {
        const user = ctx.session.user;
        await prisma.user.update({
            where: {
                id: user.id,
            },
            data: {
                timeout: null,
            },
        });
        console.log("Got Pong");
    }),
    lobbyAction: lobbyAction,
    getLobby: protectedProcedure.query(async ({ ctx }) => {
        const user = ctx.session.user;
        const lobby = (
            await prisma.user.findUnique({
                where: {
                    id: user.id,
                },
                select: {
                    lobby: {
                        include: {
                            users: true,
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
                    },
                },
            })
        )?.lobby;
        if (!lobby) {
            throw new Error("Not in a lobby");
        }
        const mp_lobby = new MPLobby(lobby);
        return mp_lobby.visualize();
    }),

    updateLobbyName: protectedProcedure
        .input(z.object({ name: z.string().min(1).max(40) }))
        .mutation(async ({ ctx, input }) => {
            const userId = ctx.session.user.id;
            const lobby = await prisma.lobby.findFirst({
                where: { ownerId: userId },
            });
            if (!lobby) {
                throw new Error("No owned lobby found");
            }
            const updated = await prisma.lobby.update({
                where: { id: lobby.id },
                data: { name: input.name },
                include: { users: true },
            });
            // Broadcast so everyone in the lobby sees the new name immediately.
            await new MPLobby({ ...updated, game: undefined }).distribute();
        }),

    globalRoundReset: protectedProcedure.mutation(async () => {
        // This is a global reset and only temporary
        await prisma.lobby.deleteMany({});
        // Bot users only make sense inside a lobby; with every lobby gone,
        // clean them up too (their Player rows went with the cascaded games).
        await prisma.user.deleteMany({ where: { bot: true } });
    }),

    addBot: protectedProcedure.mutation(async ({ ctx }) => {
        const userId = ctx.session.user.id;
        const lobby = await prisma.lobby.findFirst({
            where: { ownerId: userId },
            include: { users: true, game: { select: { id: true } } },
        });
        if (!lobby) {
            throw new Error("You don't own a lobby");
        }
        if (lobby.access !== "private") {
            throw new Error("Bots can only be added to private tables");
        }
        if (lobby.game) {
            throw new Error("Can't add bots after the game has started");
        }
        if (lobby.users.length >= lobby.size) {
            throw new Error("The table is full");
        }

        const name = pick_bot_name(lobby.users.map((u) => u.name));
        await prisma.user.create({
            data: {
                name,
                bot: true,
                image: bot_avatar(name),
                lobby: { connect: { id: lobby.id } },
            },
        });

        const updated = await prisma.lobby.findUniqueOrThrow({
            where: { id: lobby.id },
            include: { users: true },
        });
        await new MPLobby({ ...updated, game: undefined }).distribute();
    }),

    removeBot: protectedProcedure
        .input(z.object({ botId: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const userId = ctx.session.user.id;
            const lobby = await prisma.lobby.findFirst({
                where: { ownerId: userId },
                include: { users: true, game: { select: { id: true } } },
            });
            if (!lobby) {
                throw new Error("You don't own a lobby");
            }
            if (lobby.game) {
                throw new Error("Can't remove bots after the game has started");
            }
            const bot = lobby.users.find(
                (u) => u.id === input.botId && u.bot,
            );
            if (!bot) {
                throw new Error("Bot not found in your lobby");
            }
            await prisma.user.delete({ where: { id: bot.id } });

            const updated = await prisma.lobby.findUniqueOrThrow({
                where: { id: lobby.id },
                include: { users: true },
            });
            await new MPLobby({ ...updated, game: undefined }).distribute();
        }),
    requestGameStart: protectedProcedure.mutation(async ({ ctx }) => {
        const userId = ctx.session.user.id;
        const user =
            (await prisma.user.findUnique({
                where: {
                    id: userId,
                },
                include: {
                    lobby: {
                        include: {
                            users: true,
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
                    },
                },
            })) ?? panic("User not found");

        const lobby = new MPLobby(user.lobby ?? panic("Not in a lobby"));
        if (!lobby) {
            throw new Error("Not in a lobby");
        }
        const isPrivateOwner =
            lobby.access === "private" && lobby.ownerId === userId;
        if (!lobby.startAt && !isPrivateOwner) {
            throw new Error("Lobby not ready to start (start not scheduled)");
        }
        if (lobby.startAt && !isPrivateOwner) {
            const time_offset = dayjs(lobby.startAt).diff(dayjs(), "milliseconds");
            console.log(time_offset);
            if (time_offset > 1000) {
                throw new Error("Lobby not ready to start (too early)");
            }
        }
        if (lobby.game?.instance.id) {
            throw new Error("Lobby already has a game");
        }
        if (!lobby_ready(lobby)) {
            throw new Error("Lobby not ready to start (not enough players)");
        }
        const generated_game = MPGameState.generate(
            v4(),
            lobby.users,
            "texas_holdem",
        );
        const game_data = await prisma.game.create({
            data: {
                lobby: {
                    connect: {
                        id: lobby.id,
                    },
                },
                players: {
                    createMany: {
                        data: generated_game.instance.current_game_state.players.map(
                            (p) => ({
                                bet: p.bet,
                                total_bet: p.total_bet,
                                card1: p.card1,
                                card2: p.card2,
                                chip_amount: p.chip_amount,
                                id: p.id,
                                state: p.state,
                                had_turn: p.had_turn,
                            }),
                        ),
                    },
                },
                centerCards:
                    generated_game.instance.current_game_state.centerCards,
                centerRevealAmount:
                    generated_game.instance.current_game_state
                        .centerRevealAmount,
                pot: generated_game.instance.current_game_state.pot,
                variant: generated_game.instance.current_game_state.variant,
                id: v4(),
            },
            include: {
                players: {
                    include: {
                        user: true,
                    },
                },
            },
        });
        const game = MPGameState.from_prisma_data(game_data);
        lobby.game = game;
        await lobby.distribute();
        // If a bot is first to act, play out its turn(s) right away.
        await run_bot_turns(game);
    }),
});
