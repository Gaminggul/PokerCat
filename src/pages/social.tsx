import { Layout } from "../components/layout";
import { api } from "../utils/api";
import { Avatar, Button, Chip, Input, Spinner } from "@nextui-org/react";
import { useState } from "react";
import { useRouter } from "next/router";

function Social() {
    return (
        <Layout>
            <div className="mx-auto w-full max-w-2xl p-6 sm:p-12">
                <h2 className="mb-8 text-3xl font-bold">Friends</h2>
                <div className="flex flex-col gap-10">
                    <FriendSearch />
                    <IncomingRequests />
                    <OutgoingRequests />
                    <FriendList />
                </div>
            </div>
        </Layout>
    );
}

function Row({
    image,
    name,
    right,
    subtitle,
}: {
    image: string | null;
    name: string | null;
    subtitle?: React.ReactNode;
    right: React.ReactNode;
}) {
    return (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
            <div className="flex min-w-0 items-center gap-3">
                <Avatar src={image ?? undefined} name={name ?? "?"} size="sm" />
                <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{name}</p>
                    {subtitle && (
                        <div className="text-xs text-white/50">{subtitle}</div>
                    )}
                </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">{right}</div>
        </div>
    );
}

function FriendSearch() {
    const [query, setQuery] = useState("");
    const utils = api.useContext();

    const searchQuery = api.user.searchUsers.useQuery(
        { query },
        { enabled: query.trim().length >= 2 },
    );
    const friendsQuery = api.user.getFriends.useQuery();
    const outgoingQuery = api.user.getOutgoingRequests.useQuery();

    const sendRequest = api.user.sendFriendRequest.useMutation({
        onSuccess: () => {
            void utils.user.getOutgoingRequests.invalidate();
            void utils.user.getIncomingRequests.invalidate();
            void utils.user.getFriends.invalidate();
        },
    });

    const friendIds = new Set(friendsQuery.data?.map((f) => f.id) ?? []);
    const requestedIds = new Set(
        outgoingQuery.data?.map((r) => r.to.id) ?? [],
    );

    return (
        <section>
            <h3 className="mb-3 text-lg font-semibold">Add a friend</h3>
            <Input
                placeholder="Search by name…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="mb-3 max-w-sm"
                isClearable
                onClear={() => setQuery("")}
            />
            {sendRequest.error && (
                <p className="mb-2 text-sm text-danger">
                    {sendRequest.error.message}
                </p>
            )}
            {searchQuery.isFetching && query.trim().length >= 2 && (
                <Spinner size="sm" />
            )}
            <div className="flex flex-col gap-2">
                {searchQuery.data?.length === 0 &&
                    query.trim().length >= 2 &&
                    !searchQuery.isFetching && (
                        <p className="text-sm text-white/50">No users found.</p>
                    )}
                {searchQuery.data?.map((user) => (
                    <Row
                        key={user.id}
                        image={user.image}
                        name={user.name}
                        right={
                            friendIds.has(user.id) ? (
                                <span className="text-xs text-white/40">
                                    Friends
                                </span>
                            ) : requestedIds.has(user.id) ? (
                                <span className="text-xs text-white/40">
                                    Requested
                                </span>
                            ) : (
                                <Button
                                    size="sm"
                                    color="primary"
                                    isLoading={
                                        sendRequest.isLoading &&
                                        sendRequest.variables?.userId ===
                                            user.id
                                    }
                                    onPress={() =>
                                        sendRequest.mutate({ userId: user.id })
                                    }
                                >
                                    Add
                                </Button>
                            )
                        }
                    />
                ))}
            </div>
        </section>
    );
}

function IncomingRequests() {
    const utils = api.useContext();
    const incomingQuery = api.user.getIncomingRequests.useQuery();
    const respond = api.user.respondToFriendRequest.useMutation({
        onSettled: () => {
            void utils.user.getIncomingRequests.invalidate();
            void utils.user.getFriends.invalidate();
        },
    });

    if (!incomingQuery.data || incomingQuery.data.length === 0) return null;

    return (
        <section>
            <h3 className="mb-3 text-lg font-semibold">
                Friend requests
                <Chip size="sm" className="ml-2" color="danger">
                    {incomingQuery.data.length}
                </Chip>
            </h3>
            <div className="flex flex-col gap-2">
                {incomingQuery.data.map((req) => (
                    <Row
                        key={req.id}
                        image={req.from.image}
                        name={req.from.name}
                        right={
                            <>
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
                            </>
                        }
                    />
                ))}
            </div>
        </section>
    );
}

function OutgoingRequests() {
    const utils = api.useContext();
    const outgoingQuery = api.user.getOutgoingRequests.useQuery();
    const cancel = api.user.cancelFriendRequest.useMutation({
        onSettled: () => void utils.user.getOutgoingRequests.invalidate(),
    });

    if (!outgoingQuery.data || outgoingQuery.data.length === 0) return null;

    return (
        <section>
            <h3 className="mb-3 text-lg font-semibold">Pending</h3>
            <div className="flex flex-col gap-2">
                {outgoingQuery.data.map((req) => (
                    <Row
                        key={req.id}
                        image={req.to.image}
                        name={req.to.name}
                        subtitle="Request sent"
                        right={
                            <Button
                                size="sm"
                                variant="light"
                                isDisabled={cancel.isLoading}
                                onPress={() =>
                                    cancel.mutate({ requestId: req.id })
                                }
                            >
                                Cancel
                            </Button>
                        }
                    />
                ))}
            </div>
        </section>
    );
}

function FriendList() {
    const router = useRouter();
    const utils = api.useContext();
    const friendsQuery = api.user.getFriends.useQuery();
    const invitesQuery = api.user.getPendingInvites.useQuery();

    const removeFriend = api.user.removeFriend.useMutation({
        onSettled: () => void utils.user.getFriends.invalidate(),
    });
    const invite = api.user.inviteFriendToTable.useMutation();

    const invitableLobby = invitesQuery.data?.invitableLobby ?? null;

    return (
        <section>
            <h3 className="mb-3 text-lg font-semibold">
                Your friends
                {friendsQuery.data && friendsQuery.data.length > 0 && (
                    <span className="ml-2 text-sm text-white/40">
                        {friendsQuery.data.filter((f) => f.online).length} online
                    </span>
                )}
            </h3>
            {friendsQuery.isLoading && <Spinner size="sm" />}
            {friendsQuery.data?.length === 0 && (
                <p className="text-sm text-white/50">
                    No friends yet — search above to add some.
                </p>
            )}
            {invite.error && (
                <p className="mb-2 text-sm text-danger">
                    {invite.error.message}
                </p>
            )}
            <div className="flex flex-col gap-2">
                {friendsQuery.data?.map((friend) => (
                    <Row
                        key={friend.id}
                        image={friend.image}
                        name={friend.name}
                        subtitle={
                            <span className="flex items-center gap-1.5">
                                <span
                                    className={`inline-block h-2 w-2 rounded-full ${
                                        friend.online
                                            ? "bg-green-400"
                                            : "bg-white/25"
                                    }`}
                                />
                                {friend.table
                                    ? friend.table.inGame
                                        ? "In a game"
                                        : "In a lobby"
                                    : friend.online
                                      ? "Online"
                                      : "Offline"}
                            </span>
                        }
                        right={
                            <>
                                {friend.table && !friend.table.inGame && (
                                    <Button
                                        size="sm"
                                        color="primary"
                                        variant="flat"
                                        onPress={() =>
                                            void router.push(
                                                `/lobby/${friend.table!.id}`,
                                            )
                                        }
                                    >
                                        Join
                                    </Button>
                                )}
                                {invitableLobby && !friend.table && (
                                    <Button
                                        size="sm"
                                        variant="flat"
                                        isDisabled={
                                            invitableLobby.full ||
                                            invite.isLoading
                                        }
                                        onPress={() =>
                                            invite.mutate({
                                                friendId: friend.id,
                                            })
                                        }
                                    >
                                        {invite.isSuccess &&
                                        invite.variables?.friendId === friend.id
                                            ? "Invited"
                                            : "Invite"}
                                    </Button>
                                )}
                                <Button
                                    size="sm"
                                    color="danger"
                                    variant="light"
                                    isDisabled={removeFriend.isLoading}
                                    onPress={() =>
                                        removeFriend.mutate({
                                            friendId: friend.id,
                                        })
                                    }
                                >
                                    Remove
                                </Button>
                            </>
                        }
                    />
                ))}
            </div>
        </section>
    );
}

export default Social;
