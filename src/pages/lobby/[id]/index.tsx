import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../utils/api";
import { Layout } from "../../../components/layout";
import { subscribe, unsubscribe, useChannel } from "../../../code/pusher";
import { Timer } from "../../../components/timer";
import {
    type VisualGameState,
    VisualGameStateSchema,
    type VisualLobbyState,
    VisualLobbyStateSchema,
} from "../../../code/game_data";
import { player_start_amount } from "../../../code/constants";
import { useSession } from "next-auth/react";
import { createJsonSchema } from "../../../utils/json_util";
import { maybe_global } from "functional-utilities";
import WarnClose from "../../../components/warnclose";
import { TableOld } from "../../../components/table_old";
import { Avatar, Button, Input, Spinner } from "@nextui-org/react";
import {
    IoAdd,
    IoCaretForward,
    IoCheckmark,
    IoClose,
    IoCopyOutline,
    IoPeople,
} from "react-icons/io5";
type Comparator<T> = (prev: T, next: T) => boolean;

function useConditionalMemo<T>(
    getValue: () => T,
    shouldUpdate: Comparator<T> = (prev, next) => prev !== next,
): T {
    const [value, setValue] = useState<T>(getValue());
    const prevValue = useRef<T>(value);

    useEffect(() => {
        const newValue = getValue();
        if (shouldUpdate(prevValue.current, newValue)) {
            setValue(newValue);
            prevValue.current = newValue;
        }
    }, [getValue, shouldUpdate]);

    return value;
}

function LoadingScreen({ label }: { label: string }) {
    return (
        <div className="flex min-h-[calc(100vh-4rem)] flex-col items-center justify-center gap-4">
            <Spinner size="lg" color="secondary" />
            <p className="font-display text-lg text-white/70">{label}</p>
        </div>
    );
}

function Lobby() {
    const router = useRouter();
    const id = router.query.id as string;

    const [lobby, setLobby] = useState<VisualLobbyState | null>(null);
    const joiningRef = useRef(false);
    const joinAction = api.lobby.lobbyAction.useMutation();
    const lobbyQuery = api.lobby.getLobby.useQuery(undefined);
    const pongMutation = api.lobby.pong.useMutation();

    const [warnOnNavigation, setWarnOnNavigation] = useState(false);

    const channel_name = useConditionalMemo(
        () => lobby?.channel,
        (prev, next) => {
            return prev !== next;
        },
    );

    useSession({ required: true });
    const channel = useChannel(channel_name);

    // The user's own private/presence channel. Subscribing to it as soon as
    // the lobby page is open (not just once a hand starts) lets the Pusher
    // "channel_vacated" webhook detect a disconnect even while still
    // waiting in the lobby, and keeps their presence alive during play too.
    const myChannelIdQuery = api.game.getChannelId.useQuery();
    const myChannel = useChannel(myChannelIdQuery.data ?? undefined);

    useEffect(() => {
        if (channel) {
            channel.unbind("update");
            channel.bind("update", (newData: unknown) => {
                setLobby(
                    createJsonSchema(VisualLobbyStateSchema).parse(newData),
                );
                console.log("Lobby updated", newData);
            });
        }
    }, [channel]);

    useEffect(() => {
        setWarnOnNavigation(!!lobby);
    }, [lobby]);

    useEffect(() => {
        // A live subscription to our own channel means we're connected -
        // clear any disconnect timeout the server may have started for us
        // (e.g. from a brief network blip or a page navigation that
        // resubscribed the channel), so it doesn't fire and remove us
        // anyway a few seconds later.
        if (myChannel) {
            pongMutation.mutate();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [myChannel]);

    useEffect(() => {
        let schedule_update = false;

        if (!joiningRef.current && id) {
            console.log("Joining lobby");
            joiningRef.current = true;
            schedule_update = true;

            joinAction.mutate(
                id === "join"
                    ? { action: "join_public", size: 10 }
                    : id === "create"
                    ? { action: "create_private" }
                    : { action: "join_id", id },
                {
                    onSettled: (data) => {
                        schedule_update = false;
                        if (!data) {
                            console.error("Failed to join lobby");
                            void router.push("/");
                            return;
                        } else if (data.id !== id) {
                            console.log("Joined lobby", data);
                            maybe_global("window")?.history.replaceState(
                                null,
                                "",
                                `/lobby/${data.id}`,
                            );
                            return;
                        }
                        console.log(`Joined lobby ${data.id}`, data);
                        setLobby(data);
                    },
                },
            );
        }
        return () => {
            if (schedule_update) {
                setTimeout(() => {
                    void lobbyQuery.refetch();
                }, 1000);
            }
        };
    }, [joinAction, lobbyQuery, router, id]);

    useEffect(() => {
        if (lobbyQuery.data) {
            setLobby(lobbyQuery.data);
        }
    }, [lobbyQuery.data]);

    return (
        <>
            <Layout>
                {lobby ? (
                    <LobbyPage lobby={lobby} />
                ) : (
                    <LoadingScreen label="Taking a seat…" />
                )}
            </Layout>
            {warnOnNavigation && (
                <WarnClose warning="This will disconnect you from the lobby."></WarnClose>
            )}
        </>
    );
}

function LobbyPage({ lobby }: { lobby: VisualLobbyState }) {
    return lobby.game_started ? (
        <MultiPlayer />
    ) : (
        <LobbyWaitPage lobby={lobby} />
    );
}

function InviteLink({ lobbyId }: { lobbyId: string }) {
    const [copied, setCopied] = useState(false);
    const url =
        typeof window !== "undefined"
            ? `${window.location.origin}/lobby/${lobbyId}`
            : "";

    return (
        <div className="flex w-full max-w-md flex-col gap-2">
            <label className="text-xs font-medium uppercase tracking-wide text-white/50">
                Invite link
            </label>
            <div className="flex gap-2">
                <Input
                    isReadOnly
                    value={url}
                    variant="bordered"
                    classNames={{ input: "text-white/80" }}
                    onClick={(e) => e.currentTarget.select()}
                />
                <Button
                    color={copied ? "success" : "secondary"}
                    variant="flat"
                    startContent={
                        copied ? <IoCheckmark /> : <IoCopyOutline />
                    }
                    onPress={() => {
                        navigator.clipboard
                            ?.writeText(url)
                            .then(() => {
                                setCopied(true);
                                setTimeout(() => setCopied(false), 1500);
                            })
                            .catch(() => undefined);
                    }}
                >
                    {copied ? "Copied" : "Copy"}
                </Button>
            </div>
        </div>
    );
}

function LobbyWaitPage({ lobby }: { lobby: VisualLobbyState }) {
    const utils = api.useContext();
    const requestGameStart = api.lobby.requestGameStart.useMutation();
    const removeBot = api.lobby.removeBot.useMutation({
        onSettled: () => void utils.lobby.getLobby.invalidate(),
    });
    const { data: session } = useSession();
    const isOwner = session?.user?.id === lobby.ownerId;
    const isPrivate = lobby.access === "private";
    const canStart =
        !!lobby.startAt ||
        (isPrivate && isOwner && lobby.users.length >= player_start_amount);
    const needed = Math.max(0, player_start_amount - lobby.users.length);
    const roomLeft = Math.max(0, lobby.size - lobby.users.length);
    const emptySeats = Math.min(roomLeft, Math.max(needed, 1));

    return (
        <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-2xl flex-col items-center justify-center gap-6 px-4 py-12">
            <div className="text-center">
                <p className="text-xs uppercase tracking-[0.3em] text-secondary/80">
                    {isPrivate ? "Private table" : "Public table"}
                </p>
                <h1 className="font-display text-3xl font-extrabold">
                    {lobby.name && lobby.name !== "Unnamed Lobby"
                        ? lobby.name
                        : "Lobby"}
                </h1>
            </div>

            <div className="w-full rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur-md">
                <div className="mb-4 flex items-center gap-2 text-white/70">
                    <IoPeople />
                    <span className="text-sm font-medium">
                        Players ({lobby.users.length}/{lobby.size})
                    </span>
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                    {lobby.users.map((user) => (
                        <div
                            key={user.id}
                            className="flex items-center gap-2 rounded-full border border-white/10 bg-black/20 py-1.5 pl-1.5 pr-3"
                        >
                            <Avatar
                                size="sm"
                                src={user.image ?? undefined}
                                name={user.name}
                                className="h-7 w-7 text-tiny"
                            />
                            <span className="text-sm text-white/90">
                                {user.name}
                            </span>
                            {user.id === lobby.ownerId && (
                                <span className="rounded-full bg-secondary/20 px-2 py-0.5 text-[10px] font-bold uppercase text-secondary">
                                    Host
                                </span>
                            )}
                            {user.bot && (
                                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-white/50">
                                    Bot
                                </span>
                            )}
                            {isOwner && user.bot && (
                                <button
                                    aria-label="Remove bot"
                                    className="ml-0.5 rounded-full p-0.5 text-white/40 transition hover:bg-white/10 hover:text-danger"
                                    onClick={() =>
                                        removeBot.mutate({ botId: user.id })
                                    }
                                >
                                    <IoClose size={14} />
                                </button>
                            )}
                        </div>
                    ))}
                    {Array.from({ length: emptySeats }).map((_, i) => (
                        <div
                            key={`empty-${i}`}
                            className="flex items-center gap-2 rounded-full border border-dashed border-white/15 py-1.5 pl-1.5 pr-4 text-white/30"
                        >
                            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-white/20 text-xs">
                                ?
                            </span>
                            <span className="text-sm">Open</span>
                        </div>
                    ))}
                </div>
            </div>

            {isOwner && isPrivate && <HostControls lobby={lobby} />}

            {isPrivate && <InviteLink lobbyId={lobby.id} />}

            <div className="flex flex-col items-center gap-3 pt-2">
                {isOwner && isPrivate ? (
                    <Button
                        size="lg"
                        color="secondary"
                        variant="shadow"
                        className="px-16 py-7 text-lg font-black"
                        isDisabled={!canStart}
                        isLoading={requestGameStart.isLoading}
                        endContent={<IoCaretForward size={22} />}
                        onClick={() => requestGameStart.mutate()}
                    >
                        Start game
                    </Button>
                ) : null}

                <div className="flex items-center gap-2 text-white/60">
                    <Spinner size="sm" color="secondary" />
                    {lobby.startAt ? (
                        <span>
                            Starting in{" "}
                            <span className="font-bold text-white">
                                <Timer
                                    end_time={lobby.startAt}
                                    on_end={requestGameStart.mutate}
                                />
                            </span>
                            s
                        </span>
                    ) : needed > 0 ? (
                        <span>
                            {isOwner && isPrivate ? (
                                <>Add {needed} more player{needed === 1 ? "" : "s"} or a bot to start</>
                            ) : (
                                <>Waiting for {needed} more player{needed === 1 ? "" : "s"}…</>
                            )}
                        </span>
                    ) : isOwner && isPrivate ? (
                        <span>Ready when you are.</span>
                    ) : (
                        <span>Waiting for the host to start…</span>
                    )}
                </div>
            </div>
        </div>
    );
}

function HostControls({ lobby }: { lobby: VisualLobbyState }) {
    const utils = api.useContext();
    const [name, setName] = useState(lobby.name ?? "");
    const currentName =
        lobby.name && lobby.name !== "Unnamed Lobby" ? lobby.name : "";

    const updateName = api.lobby.updateLobbyName.useMutation({
        onSettled: () => void utils.lobby.getLobby.invalidate(),
    });
    const addBot = api.lobby.addBot.useMutation({
        onSettled: () => void utils.lobby.getLobby.invalidate(),
    });

    const botCount = lobby.users.filter((u) => u.bot).length;
    const full = lobby.users.length >= lobby.size;

    return (
        <div className="flex w-full flex-col gap-4 rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur-md">
            <p className="text-xs font-semibold uppercase tracking-wide text-white/50">
                Host controls
            </p>

            <div className="flex items-end gap-2">
                <Input
                    label="Table name"
                    labelPlacement="outside"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Name your table…"
                    variant="bordered"
                    maxLength={40}
                />
                <Button
                    color="primary"
                    variant="flat"
                    isLoading={updateName.isLoading}
                    onClick={() => updateName.mutate({ name: name.trim() })}
                    isDisabled={!name.trim() || name.trim() === currentName}
                >
                    Save
                </Button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-black/20 px-4 py-3">
                <div>
                    <p className="text-sm font-medium text-white/90">
                        Bots
                    </p>
                    <p className="text-xs text-white/40">
                        {botCount === 0
                            ? "Fill empty seats with computer players"
                            : `${botCount} bot${botCount === 1 ? "" : "s"} at the table`}
                    </p>
                </div>
                <Button
                    size="sm"
                    color="secondary"
                    variant="flat"
                    startContent={<IoAdd size={18} />}
                    isLoading={addBot.isLoading}
                    isDisabled={full}
                    onClick={() => addBot.mutate()}
                >
                    Add bot
                </Button>
            </div>
        </div>
    );
}

function MultiPlayer() {
    const router = useRouter();
    const [visualGameState, setVisualGameState] = useState<
        VisualGameState | undefined
    >(undefined);
    const channelIdQuery = api.game.getChannelId.useQuery();
    const visualGameStateQuery = api.game.getVisualGameState.useQuery();
    const submitActionQuery = api.game.submitGameAction.useMutation();
    const requestGameRestart = api.game.requestGameRestart.useMutation();

    useEffect(() => {
        if (!channelIdQuery.data) {
            return;
        }
        const channelId = channelIdQuery.data;
        const channel = subscribe(channelId);

        channel.bind("update", (newData: unknown) => {
            const newVisualTableState =
                VisualGameStateSchema.safeParse(newData);
            if (newVisualTableState.success) {
                setVisualGameState(newVisualTableState.data);
            } else {
                console.error("Invalid data received from server");
                console.error(newVisualTableState.error);
            }
        });

        return () => {
            channel.unbind_all();
            unsubscribe(channelId);
        };
    }, [channelIdQuery.data]);

    useEffect(() => {
        const data = visualGameStateQuery.data;
        if (!data) {
            return;
        } else if (data === "lobby_not_started") {
            console.warn("Lobby not started, might just be desync");
        } else if (data === "not_in_lobby") {
            console.log("Not in lobby, redirecting");
            void router.push("/");
        } else {
            setVisualGameState(data);
        }
    }, [visualGameStateQuery.data, router]);

    return (
        <div className="h-[calc(100vh)]">
            {visualGameState ? (
                <TableOld
                    state={visualGameState}
                    submit_action={submitActionQuery.mutate}
                    restart_action={requestGameRestart.mutate}
                />
            ) : (
                <LoadingScreen label="Dealing you in…" />
            )}
        </div>
    );
}

export default Lobby;
