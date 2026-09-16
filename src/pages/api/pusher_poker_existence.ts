import dayjs from "dayjs";
import type { NextApiHandler } from "next";
import { prisma } from "../../server/db";
import { z } from "zod";
import { panic } from "functional-utilities";
import { disconnect_user } from "../../code/disconnect";

const pusher_existence_schema = z.object({
    time_ms: z.number(),
    events: z.array(
        z.object({
            channel: z.string(),
            name: z.union([
                z.literal("channel_vacated"),
                z.literal("channel_occupied"),
            ]),
        }),
    ),
});

type PusherExistence = z.infer<typeof pusher_existence_schema>;

const DISCONNECT_DELAY_MS = 5000;

async function handle_event(event: PusherExistence["events"][number]) {
    if (event.name === "channel_occupied") {
        return;
    }

    console.log("Channel vacated:", event.channel);

    if (event.channel.startsWith("lobby")) {
        console.log("Deleting lobby for channel", event.channel);
        // Grab the lobby's bot users before deleting it - once the lobby is
        // gone their `lobbyId` is nulled and we can no longer find them.
        const lobby = await prisma.lobby
            .findUnique({
                where: { channel: event.channel },
                select: {
                    id: true,
                    users: { where: { bot: true }, select: { id: true } },
                },
            })
            .catch(() => null);
        try {
            await prisma.lobby.delete({
                where: { channel: event.channel },
            });
        } catch (e) {
            // Can race with a player-channel event for the same departure
            // (e.g. the last person leaving) already having removed it -
            // that's fine, the end state (no lobby) is the same either way.
            console.error(
                "Failed to delete lobby (likely already gone):",
                e,
            );
        }
        if (lobby && lobby.users.length > 0) {
            await prisma.user
                .deleteMany({
                    where: { id: { in: lobby.users.map((u) => u.id) } },
                })
                .catch((e) =>
                    console.error("Failed to clean up bot users:", e),
                );
        }
        return;
    }

    if (!event.channel.startsWith("player")) {
        panic("Invalid channel name");
    }

    const timeout_time = dayjs().add(DISCONNECT_DELAY_MS, "millisecond").toDate();

    let user;
    try {
        user = await prisma.user.update({
            where: { channel: event.channel },
            data: { timeout: timeout_time },
            select: { id: true, player: true },
        });
    } catch (e) {
        // Can race with the lobby-channel event above deleting the lobby
        // this user's channel belonged to.
        console.error(
            "Failed to update user timeout (channel may be stale):",
            e,
        );
        return;
    }

    if (!user.player) {
        console.log("User has no active player, skipping disconnect");
        return;
    }

    // Schedule disconnect after delay. If the user reconnects in time,
    // the pong mutation sets timeout=null, and the check below will abort.
    setTimeout(() => {
        void (async () => {
            try {
                const fresh = await prisma.user.findUnique({
                    where: { id: user.id },
                    select: { timeout: true },
                });
                if (fresh?.timeout && dayjs().isAfter(dayjs(fresh.timeout))) {
                    console.log("Disconnecting user", user.id);
                    await disconnect_user(user.id);
                } else {
                    console.log("User", user.id, "reconnected in time, skipping disconnect");
                }
            } catch (e) {
                console.error("Error in disconnect timer for user", user.id, e);
            }
        })();
    }, DISCONNECT_DELAY_MS);
}

const handler: NextApiHandler = async (req, res) => {
    if (req.method !== "POST") {
        res.status(405).send({ message: "Only POST requests allowed" });
        return;
    }
    const parsed = pusher_existence_schema.safeParse(req.body);
    if (!parsed.success) {
        console.error("Invalid pusher existence payload", parsed.error.issues);
        res.status(400).send({ message: "Invalid payload" });
        return;
    }
    const body = parsed.data;
    console.log("Received pusher existence event");
    // One event failing (e.g. a benign race between two departures) must
    // not stop the others from being processed, and must not turn into an
    // unhandled rejection that fails this whole webhook delivery.
    await Promise.all(
        body.events.map((event) =>
            handle_event(event).catch((e) => {
                console.error("Failed to handle pusher event", event, e);
            }),
        ),
    );
    res.status(200).send("Success");
};

export default handler;
