import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import {
    Avatar,
    Button,
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@nextui-org/react";
import { IoNotificationsOutline } from "react-icons/io5";
import { api } from "../utils/api";
import { subscribe, unsubscribe } from "../code/pusher";

type PusherUser = { id: string; name: string | null; image: string | null };

type TableInvite = {
    key: string;
    lobbyId: string;
    lobbyName: string;
    from: PusherUser;
};

export function NotificationCenter() {
    const { status } = useSession();
    const router = useRouter();
    const utils = api.useContext();

    const channelIdQuery = api.game.getChannelId.useQuery(undefined, {
        enabled: status === "authenticated",
    });
    const incomingQuery = api.user.getIncomingRequests.useQuery(undefined, {
        enabled: status === "authenticated",
        refetchInterval: 20_000,
    });

    const [invites, setInvites] = useState<TableInvite[]>([]);

    const respond = api.user.respondToFriendRequest.useMutation({
        onSettled: () => {
            void utils.user.getIncomingRequests.invalidate();
            void utils.user.getFriends.invalidate();
        },
    });

    useEffect(() => {
        const channelId = channelIdQuery.data;
        if (!channelId) return;
        const channel = subscribe(channelId);

        channel.bind("friend_request", () => {
            void utils.user.getIncomingRequests.invalidate();
        });
        channel.bind("friend_accepted", () => {
            void utils.user.getFriends.invalidate();
            void utils.user.getOutgoingRequests.invalidate();
        });
        channel.bind("table_invite", (data: unknown) => {
            const d = data as Omit<TableInvite, "key">;
            setInvites((prev) => {
                const key = `${d.lobbyId}:${d.from.id}`;
                if (prev.some((i) => i.key === key)) return prev;
                return [{ ...d, key }, ...prev];
            });
        });

        return () => {
            channel.unbind("friend_request");
            channel.unbind("friend_accepted");
            channel.unbind("table_invite");
            unsubscribe(channelId);
        };
    }, [channelIdQuery.data, utils]);

    if (status !== "authenticated") return null;

    const requests = incomingQuery.data ?? [];
    const count = requests.length + invites.length;

    return (
        <Popover placement="bottom-end" offset={12}>
            <PopoverTrigger>
                <button
                    aria-label="Notifications"
                    className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-lg text-white/80 transition hover:bg-white/10"
                >
                    <IoNotificationsOutline />
                    {count > 0 && (
                        <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white">
                            {count > 9 ? "9+" : count}
                        </span>
                    )}
                </button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0">
                <div className="w-full">
                    <div className="border-b border-default-200 px-4 py-2.5 text-sm font-semibold">
                        Notifications
                    </div>
                    <div className="max-h-[60vh] overflow-auto">
                        {count === 0 && (
                            <p className="px-4 py-6 text-center text-sm text-default-500">
                                You&apos;re all caught up.
                            </p>
                        )}

                        {invites.map((invite) => (
                            <div
                                key={invite.key}
                                className="flex items-center gap-3 border-b border-default-100 px-4 py-3"
                            >
                                <Avatar
                                    src={invite.from.image ?? undefined}
                                    name={invite.from.name ?? "?"}
                                    size="sm"
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm">
                                        <span className="font-medium">
                                            {invite.from.name ?? "A friend"}
                                        </span>{" "}
                                        invited you to{" "}
                                        <span className="font-medium">
                                            {invite.lobbyName}
                                        </span>
                                    </p>
                                    <div className="mt-1.5 flex gap-2">
                                        <Button
                                            size="sm"
                                            color="primary"
                                            onPress={() => {
                                                setInvites((p) =>
                                                    p.filter(
                                                        (i) =>
                                                            i.key !== invite.key,
                                                    ),
                                                );
                                                void router.push(
                                                    `/lobby/${invite.lobbyId}`,
                                                );
                                            }}
                                        >
                                            Join
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="light"
                                            onPress={() =>
                                                setInvites((p) =>
                                                    p.filter(
                                                        (i) =>
                                                            i.key !== invite.key,
                                                    ),
                                                )
                                            }
                                        >
                                            Dismiss
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        ))}

                        {requests.map((req) => (
                            <div
                                key={req.id}
                                className="flex items-center gap-3 border-b border-default-100 px-4 py-3"
                            >
                                <Avatar
                                    src={req.from.image ?? undefined}
                                    name={req.from.name ?? "?"}
                                    size="sm"
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm">
                                        <span className="font-medium">
                                            {req.from.name}
                                        </span>{" "}
                                        sent you a friend request
                                    </p>
                                    <div className="mt-1.5 flex gap-2">
                                        <Button
                                            size="sm"
                                            color="primary"
                                            isDisabled={respond.isLoading}
                                            onPress={() =>
                                                respond.mutate({
                                                    requestId: req.id,
                                                    accept: true,
                                                })
                                            }
                                        >
                                            Accept
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="light"
                                            isDisabled={respond.isLoading}
                                            onPress={() =>
                                                respond.mutate({
                                                    requestId: req.id,
                                                    accept: false,
                                                })
                                            }
                                        >
                                            Decline
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </PopoverContent>
        </Popover>
    );
}
