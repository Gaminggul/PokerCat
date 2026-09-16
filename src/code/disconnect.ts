import { prisma } from "../server/db";
import { MPLobby } from "./classes/mp_lobby";

export async function disconnect_user(user_id: string) {
    console.log("Disconnecting user", user_id);
    const user = await prisma.user.findUnique({
        where: {
            id: user_id,
        },
        include: {
            lobby: {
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
                    users: true,
                },
            },
        },
    });
    if (!user) {
        console.log("User not found");
        return;
    }
    const lobby = user.lobby;
    if (!lobby) {
        console.log("User not in a lobby");
        return;
    }

    // If the only members left after this user leaves are bots, there's no
    // one to play against - tear the whole lobby down (cascades the game and
    // its players) and delete the bot users.
    const humansLeft = lobby.users.filter(
        (u) => u.id !== user_id && !u.bot,
    );
    if (humansLeft.length === 0) {
        const botIds = lobby.users
            .filter((u) => u.id !== user_id)
            .map((u) => u.id);
        await prisma.lobby
            .delete({ where: { id: lobby.id } })
            .catch(() => undefined);
        if (botIds.length > 0) {
            await prisma.user
                .deleteMany({ where: { id: { in: botIds } } })
                .catch(() => undefined);
        }
        return;
    }

    const was_in_game = !!lobby.game?.players.some((p) => p.id === user_id);

    const mplobby = new MPLobby(lobby);
    mplobby.remove_user(user_id);

    // Persist the removal: MPLobby.distribute() only broadcasts the
    // in-memory state and syncs remaining players' game data, it never
    // touches the Lobby<->User relation or deletes the departing player's
    // row, so without this the user would reappear next time the lobby or
    // game is reloaded from the database.
    if (was_in_game) {
        await prisma.player.delete({ where: { id: user_id } }).catch(() => {
            // Row may already be gone (e.g. removed by a concurrent request).
        });
    }
    await prisma.lobby.update({
        where: { id: lobby.id },
        data: {
            users: { disconnect: { id: user_id } },
        },
    });

    await mplobby.distribute();
}
