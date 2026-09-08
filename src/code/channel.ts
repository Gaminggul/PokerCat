import { prisma } from "../server/db";
import { v4 } from "uuid";

/**
 * Returns this user's private Pusher channel name, creating and persisting
 * one if they don't have one yet. This channel doubles as their online
 * presence signal: as soon as the client subscribes to it (which happens
 * the moment they open a lobby, not just once a hand starts), Pusher's
 * "channel_vacated" webhook (see pages/api/pusher_poker_existence.ts) can
 * detect when they disconnect and remove them automatically.
 */
export async function ensure_user_channel(user_id: string): Promise<string> {
    const user = await prisma.user.findUnique({
        where: { id: user_id },
        select: { channel: true },
    });
    if (user?.channel) {
        return user.channel;
    }
    const channel = `player-${v4()}`;
    await prisma.user.update({
        where: { id: user_id },
        data: { channel },
    });
    return channel;
}
