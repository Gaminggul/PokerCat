import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { prisma } from "../../db";

export const userRouter = createTRPCRouter({
    getFriends: protectedProcedure.query(async ({ ctx }) => {
        const user = await prisma.user.findUnique({
            where: { id: ctx.session.user.id },
            include: { friends: true },
        });
        return user?.friends ?? [];
    }),

    searchUsers: protectedProcedure
        .input(z.object({ query: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            return prisma.user.findMany({
                where: {
                    name: { contains: input.query, mode: "insensitive" },
                    NOT: { id: ctx.session.user.id },
                },
                select: { id: true, name: true, image: true },
                take: 10,
            });
        }),

    addFriend: protectedProcedure
        .input(z.object({ friendId: z.string() }))
        .mutation(async ({ ctx, input }) => {
            await prisma.user.update({
                where: { id: ctx.session.user.id },
                data: { friends: { connect: { id: input.friendId } } },
            });
        }),

    removeFriend: protectedProcedure
        .input(z.object({ friendId: z.string() }))
        .mutation(async ({ ctx, input }) => {
            await prisma.user.update({
                where: { id: ctx.session.user.id },
                data: { friends: { disconnect: { id: input.friendId } } },
            });
        }),
});
