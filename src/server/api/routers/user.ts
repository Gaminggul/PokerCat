import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { prisma } from "../../db";
import { ensure_user_channel } from "../../../code/channel";
import { create_pusher_server } from "../../pusher";
import { TRPCError } from "@trpc/server";

// A friend counts as "online" if we've heard from their client within this
// window (heartbeat runs every ~30s from the app shell).
const ONLINE_WINDOW_MS = 75_000;

const publicUserSelect = {
    id: true,
    name: true,
    image: true,
} as const;

async function notify_user(
    userId: string,
    event: string,
    data: Record<string, unknown>,
) {
    try {
        const channel = await ensure_user_channel(userId);
        await create_pusher_server().trigger(channel, event, data);
    } catch (e) {
        // A missed realtime nudge is not fatal - the receiving client also
        // polls for pending requests as a fallback.
        console.error("Failed to notify user", userId, event, e);
    }
}

export const userRouter = createTRPCRouter({
    // Called periodically by the app shell so friends can see who's around.
    heartbeat: protectedProcedure.mutation(async ({ ctx }) => {
        await prisma.user.update({
            where: { id: ctx.session.user.id },
            data: { lastSeen: new Date(), timeout: null },
        });
    }),

    getFriends: protectedProcedure.query(async ({ ctx }) => {
        const user = await prisma.user.findUnique({
            where: { id: ctx.session.user.id },
            select: {
                friends: {
                    select: {
                        ...publicUserSelect,
                        lastSeen: true,
                        lobby: {
                            select: {
                                id: true,
                                name: true,
                                access: true,
                                game: { select: { id: true } },
                            },
                        },
                    },
                    orderBy: { name: "asc" },
                },
            },
        });
        const now = Date.now();
        return (user?.friends ?? []).map((f) => ({
            id: f.id,
            name: f.name,
            image: f.image,
            online:
                !!f.lastSeen &&
                now - f.lastSeen.getTime() < ONLINE_WINDOW_MS,
            table: f.lobby
                ? {
                      id: f.lobby.id,
                      name: f.lobby.name,
                      access: f.lobby.access,
                      inGame: !!f.lobby.game,
                  }
                : null,
        }));
    }),

    searchUsers: protectedProcedure
        .input(z.object({ query: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            return prisma.user.findMany({
                where: {
                    name: { contains: input.query, mode: "insensitive" },
                    bot: false,
                    NOT: { id: ctx.session.user.id },
                },
                select: publicUserSelect,
                take: 10,
            });
        }),

    getIncomingRequests: protectedProcedure.query(async ({ ctx }) => {
        const requests = await prisma.friendRequest.findMany({
            where: { toId: ctx.session.user.id },
            select: {
                id: true,
                createdAt: true,
                from: { select: publicUserSelect },
            },
            orderBy: { createdAt: "desc" },
        });
        return requests;
    }),

    getOutgoingRequests: protectedProcedure.query(async ({ ctx }) => {
        return prisma.friendRequest.findMany({
            where: { fromId: ctx.session.user.id },
            select: {
                id: true,
                createdAt: true,
                to: { select: publicUserSelect },
            },
            orderBy: { createdAt: "desc" },
        });
    }),

    sendFriendRequest: protectedProcedure
        .input(z.object({ userId: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const meId = ctx.session.user.id;
            if (input.userId === meId) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "You can't add yourself.",
                });
            }

            const target = await prisma.user.findUnique({
                where: { id: input.userId },
                select: { id: true, bot: true },
            });
            if (!target || target.bot) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "User not found.",
                });
            }

            const alreadyFriends = await prisma.user.findFirst({
                where: { id: meId, friends: { some: { id: input.userId } } },
                select: { id: true },
            });
            if (alreadyFriends) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "You're already friends.",
                });
            }

            // If they already asked us, treat this as an accept.
            const reverse = await prisma.friendRequest.findUnique({
                where: {
                    fromId_toId: { fromId: input.userId, toId: meId },
                },
            });
            if (reverse) {
                await accept_request(reverse.id, meId);
                return { status: "accepted" as const };
            }

            await prisma.friendRequest.upsert({
                where: { fromId_toId: { fromId: meId, toId: input.userId } },
                create: { fromId: meId, toId: input.userId },
                update: {},
            });

            await notify_user(input.userId, "friend_request", {
                from: {
                    id: meId,
                    name: ctx.session.user.name,
                    image: ctx.session.user.image ?? null,
                },
            });
            return { status: "requested" as const };
        }),

    respondToFriendRequest: protectedProcedure
        .input(z.object({ requestId: z.string(), accept: z.boolean() }))
        .mutation(async ({ ctx, input }) => {
            const meId = ctx.session.user.id;
            const request = await prisma.friendRequest.findUnique({
                where: { id: input.requestId },
            });
            if (!request || request.toId !== meId) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Request not found.",
                });
            }

            if (!input.accept) {
                await prisma.friendRequest.delete({
                    where: { id: request.id },
                });
                return { status: "rejected" as const };
            }

            await accept_request(request.id, meId);
            await notify_user(request.fromId, "friend_accepted", {
                by: {
                    id: meId,
                    name: ctx.session.user.name,
                    image: ctx.session.user.image ?? null,
                },
            });
            return { status: "accepted" as const };
        }),

    cancelFriendRequest: protectedProcedure
        .input(z.object({ requestId: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const meId = ctx.session.user.id;
            const request = await prisma.friendRequest.findUnique({
                where: { id: input.requestId },
            });
            if (!request || request.fromId !== meId) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Request not found.",
                });
            }
            await prisma.friendRequest.delete({ where: { id: request.id } });
        }),

    removeFriend: protectedProcedure
        .input(z.object({ friendId: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const meId = ctx.session.user.id;
            // Break the link in both directions so neither side keeps a
            // dangling friend.
            await prisma.$transaction([
                prisma.user.update({
                    where: { id: meId },
                    data: { friends: { disconnect: { id: input.friendId } } },
                }),
                prisma.user.update({
                    where: { id: input.friendId },
                    data: { friends: { disconnect: { id: meId } } },
                }),
            ]);
        }),

    getPendingInvites: protectedProcedure.query(async ({ ctx }) => {
        // Table invites aren't persisted; this only reports whether the
        // caller currently owns a table they could invite friends to.
        const lobby = await prisma.lobby.findFirst({
            where: { ownerId: ctx.session.user.id, access: "private" },
            select: {
                id: true,
                name: true,
                size: true,
                game: { select: { id: true } },
                _count: { select: { users: true } },
            },
        });
        if (!lobby || lobby.game) return { invitableLobby: null };
        return {
            invitableLobby: {
                id: lobby.id,
                name: lobby.name,
                full: lobby._count.users >= lobby.size,
            },
        };
    }),

    inviteFriendToTable: protectedProcedure
        .input(z.object({ friendId: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const meId = ctx.session.user.id;

            const isFriend = await prisma.user.findFirst({
                where: { id: meId, friends: { some: { id: input.friendId } } },
                select: { id: true },
            });
            if (!isFriend) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "You can only invite friends.",
                });
            }

            const lobby = await prisma.lobby.findFirst({
                where: { ownerId: meId, access: "private" },
                include: {
                    game: { select: { id: true } },
                    _count: { select: { users: true } },
                },
            });
            if (!lobby) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "You don't own a private table.",
                });
            }
            if (lobby.game) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "The game has already started.",
                });
            }
            if (lobby._count.users >= lobby.size) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "Your table is full.",
                });
            }

            await notify_user(input.friendId, "table_invite", {
                lobbyId: lobby.id,
                lobbyName: lobby.name ?? "a private table",
                from: {
                    id: meId,
                    name: ctx.session.user.name,
                    image: ctx.session.user.image ?? null,
                },
            });
        }),
});

async function accept_request(requestId: string, accepterId: string) {
    const request = await prisma.friendRequest.findUnique({
        where: { id: requestId },
    });
    if (!request) return;
    const otherId =
        request.fromId === accepterId ? request.toId : request.fromId;
    await prisma.$transaction([
        prisma.user.update({
            where: { id: accepterId },
            data: { friends: { connect: { id: otherId } } },
        }),
        prisma.user.update({
            where: { id: otherId },
            data: { friends: { connect: { id: accepterId } } },
        }),
        // Clear any requests either way now that they're friends.
        prisma.friendRequest.deleteMany({
            where: {
                OR: [
                    { fromId: accepterId, toId: otherId },
                    { fromId: otherId, toId: accepterId },
                ],
            },
        }),
    ]);
}
