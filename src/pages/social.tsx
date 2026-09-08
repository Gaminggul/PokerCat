import { Layout } from "../components/layout";
import { api } from "../utils/api";
import { Avatar, Button, Input, Spinner } from "@nextui-org/react";
import { useState } from "react";

function Social() {
    return (
        <Layout>
            <div className="p-12">
                <h2 className="mb-8 text-3xl font-bold">Social</h2>
                <div className="flex flex-col gap-10">
                    <FriendSearch />
                    <FriendList />
                </div>
            </div>
        </Layout>
    );
}

function FriendSearch() {
    const [query, setQuery] = useState("");
    const searchQuery = api.user.searchUsers.useQuery(
        { query },
        { enabled: query.length >= 2 },
    );
    const friendsQuery = api.user.getFriends.useQuery();
    const addFriend = api.user.addFriend.useMutation({
        onSuccess: () => {
            setQuery("");
            void friendsQuery.refetch();
        },
    });
    const friendIds = new Set(friendsQuery.data?.map((f) => f.id) ?? []);

    return (
        <div>
            <h3 className="mb-4 text-xl font-semibold">Add Friends</h3>
            <Input
                placeholder="Search by name..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="mb-4 max-w-sm"
            />
            {searchQuery.isLoading && query.length >= 2 && (
                <Spinner size="sm" />
            )}
            <div className="flex flex-col gap-2">
                {searchQuery.data?.map((user) => (
                    <div
                        key={user.id}
                        className="flex items-center justify-between rounded-md border border-gray-300 p-3 dark:border-slate-600"
                    >
                        <div className="flex items-center gap-3">
                            <Avatar src={user.image ?? "/favicon.ico"} size="sm" />
                            <span>{user.name}</span>
                        </div>
                        {friendIds.has(user.id) ? (
                            <span className="text-sm text-gray-400">
                                Already friends
                            </span>
                        ) : (
                            <Button
                                size="sm"
                                color="primary"
                                isLoading={addFriend.isLoading}
                                onClick={() =>
                                    addFriend.mutate({ friendId: user.id })
                                }
                            >
                                Add
                            </Button>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}

function FriendList() {
    const friendsQuery = api.user.getFriends.useQuery();
    const removeFriend = api.user.removeFriend.useMutation({
        onSuccess: () => friendsQuery.refetch(),
    });

    return (
        <div>
            <h3 className="mb-4 text-xl font-semibold">Friends</h3>
            {friendsQuery.isLoading && <Spinner size="sm" />}
            {friendsQuery.data?.length === 0 && (
                <p className="text-gray-500">No friends yet. Add some!</p>
            )}
            <div className="flex flex-col gap-2">
                {friendsQuery.data?.map((friend) => (
                    <div
                        key={friend.id}
                        className="flex items-center justify-between rounded-md border border-gray-300 p-3 dark:border-slate-600"
                    >
                        <div className="flex items-center gap-3">
                            <Avatar
                                src={friend.image ?? "/favicon.ico"}
                                size="sm"
                            />
                            <span>{friend.name}</span>
                        </div>
                        <Button
                            size="sm"
                            color="danger"
                            variant="light"
                            isLoading={removeFriend.isLoading}
                            onClick={() =>
                                removeFriend.mutate({ friendId: friend.id })
                            }
                        >
                            Remove
                        </Button>
                    </div>
                ))}
            </div>
        </div>
    );
}

export default Social;
