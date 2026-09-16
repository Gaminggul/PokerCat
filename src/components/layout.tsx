import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/router";
import { type ReactNode, useEffect } from "react";
import { noop } from "functional-utilities";
import { api } from "../utils/api";
import { NotificationCenter } from "./notification_center";
import {
    Avatar,
    Dropdown,
    DropdownItem,
    DropdownMenu,
    DropdownTrigger,
    Navbar,
    NavbarBrand,
    NavbarContent,
    NavbarItem,
} from "@nextui-org/react";
import DarkModeToggle from "./dark_mode_toggle";

const NAV_LINKS = [
    { href: "/", label: "Play" },
    { href: "/social", label: "Friends" },
    { href: "/settings", label: "Settings" },
];

export function Layout(props: { children: ReactNode; bare?: boolean }) {
    return (
        <div className="felt-bg flex min-h-screen flex-col">
            <Heartbeat />
            {!props.bare && <Navigation />}
            <main className="flex-1 overflow-auto">{props.children}</main>
        </div>
    );
}

/**
 * Keeps this user's `lastSeen` fresh while the app is open on any page, so
 * friends get an accurate online indicator. Also clears a pending disconnect
 * timeout if one was started while we were briefly away.
 */
function Heartbeat() {
    const { status } = useSession();
    const heartbeat = api.user.heartbeat.useMutation();

    useEffect(() => {
        if (status !== "authenticated") return;
        heartbeat.mutate();
        const interval = setInterval(() => heartbeat.mutate(), 30_000);
        return () => clearInterval(interval);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status]);

    return null;
}

export function Brand({ className = "" }: { className?: string }) {
    return (
        <Link href="/" className={`flex items-center gap-2 ${className}`}>
            <span className="text-2xl">🐱</span>
            <span className="font-display text-xl font-extrabold tracking-tight">
                Poker<span className="text-gradient-gold">Cat</span>
            </span>
        </Link>
    );
}

function Navigation() {
    const router = useRouter();
    const { data: session } = useSession();

    return (
        <Navbar
            maxWidth="xl"
            className="border-b border-white/10 bg-black/20 backdrop-blur-md"
            classNames={{ wrapper: "px-4 sm:px-6" }}
        >
            <NavbarBrand>
                <Brand />
            </NavbarBrand>

            <NavbarContent className="hidden gap-1 sm:flex" justify="center">
                {NAV_LINKS.map((link) => {
                    const active =
                        link.href === "/"
                            ? router.pathname === "/"
                            : router.pathname.startsWith(link.href);
                    return (
                        <NavbarItem key={link.href} isActive={active}>
                            <Link
                                href={link.href}
                                className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                                    active
                                        ? "bg-white/10 text-white"
                                        : "text-white/70 hover:bg-white/5 hover:text-white"
                                }`}
                            >
                                {link.label}
                            </Link>
                        </NavbarItem>
                    );
                })}
            </NavbarContent>

            <NavbarContent justify="end">
                {session && (
                    <NavbarItem>
                        <NotificationCenter />
                    </NavbarItem>
                )}
                <NavbarItem className="hidden sm:flex">
                    <DarkModeToggle />
                </NavbarItem>
                <NavbarItem>
                    <Dropdown placement="bottom-end">
                        <DropdownTrigger>
                            <button className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-3 transition hover:bg-white/10">
                                <Avatar
                                    size="sm"
                                    radius="full"
                                    src={session?.user.image ?? undefined}
                                    name={session?.user.name ?? "?"}
                                    className="h-7 w-7 text-tiny"
                                />
                                <span className="hidden max-w-[10rem] truncate text-sm text-white/90 sm:block">
                                    {session?.user.name ?? "Guest"}
                                </span>
                            </button>
                        </DropdownTrigger>
                        <DropdownMenu aria-label="Account menu">
                            <DropdownItem
                                key="friends"
                                className="sm:hidden"
                                onPress={() => void router.push("/social")}
                            >
                                Friends
                            </DropdownItem>
                            <DropdownItem
                                key="settings"
                                className="sm:hidden"
                                onPress={() => void router.push("/settings")}
                            >
                                Settings
                            </DropdownItem>
                            <DropdownItem
                                key="logout"
                                color="danger"
                                className="text-danger"
                                onPress={() => {
                                    signOut().catch(noop);
                                }}
                            >
                                Log out
                            </DropdownItem>
                        </DropdownMenu>
                    </Dropdown>
                </NavbarItem>
            </NavbarContent>
        </Navbar>
    );
}
