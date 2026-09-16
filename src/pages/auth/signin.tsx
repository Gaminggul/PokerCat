import { type GetServerSidePropsContext } from "next";
import { getProviders, signIn } from "next-auth/react";
import { getServerSession } from "next-auth";
import { authOptions } from "../../server/auth";
import { Button, Card, CardBody } from "@nextui-org/react";
import { FaDiscord, FaGithub, FaGoogle } from "react-icons/fa";
import { type IconType } from "react-icons";
import { Brand } from "../../components/layout";

const PROVIDER_META: Record<
    string,
    { icon: IconType; className: string }
> = {
    discord: { icon: FaDiscord, className: "bg-[#5865F2] text-white" },
    google: { icon: FaGoogle, className: "bg-white text-black" },
    github: { icon: FaGithub, className: "bg-[#24292f] text-white" },
};

type ProviderInfo = { id: string; name: string };

export default function SignIn({
    providers,
    error,
}: {
    providers: ProviderInfo[];
    error: string | null;
}) {
    return (
        <div className="felt-bg flex min-h-screen flex-col items-center justify-center px-4 py-12">
            <Brand className="mb-8 scale-125" />
            <Card className="w-full max-w-sm border border-white/10 bg-white/5 backdrop-blur-md">
                <CardBody className="flex flex-col gap-5 p-8">
                    <div className="text-center">
                        <h1 className="font-display text-2xl font-bold">
                            Sign in to play
                        </h1>
                        <p className="mt-1 text-sm text-white/60">
                            Texas Hold&apos;em with your friends.
                        </p>
                    </div>

                    {error && (
                        <p className="rounded-lg bg-danger/20 px-3 py-2 text-center text-sm text-danger-foreground">
                            {error === "OAuthAccountNotLinked"
                                ? "That email is already linked to a different sign-in method."
                                : "Something went wrong signing in. Please try again."}
                        </p>
                    )}

                    <div className="flex flex-col gap-3">
                        {providers.map((provider) => {
                            const meta =
                                PROVIDER_META[provider.id] ?? PROVIDER_META.discord!;
                            const Icon = meta.icon;
                            return (
                                <Button
                                    key={provider.id}
                                    size="lg"
                                    className={`w-full font-semibold ${meta.className}`}
                                    startContent={<Icon className="text-xl" />}
                                    onPress={() =>
                                        void signIn(provider.id, {
                                            callbackUrl: "/",
                                        })
                                    }
                                >
                                    Continue with {provider.name}
                                </Button>
                            );
                        })}
                    </div>
                </CardBody>
            </Card>
            <p className="mt-6 max-w-xs text-center text-xs text-white/35">
                Play money only. We just use your profile name and picture.
            </p>
        </div>
    );
}

export async function getServerSideProps(ctx: GetServerSidePropsContext) {
    const session = await getServerSession(ctx.req, ctx.res, authOptions);
    if (session) {
        return { redirect: { destination: "/", permanent: false } };
    }
    const providers = await getProviders();
    return {
        props: {
            providers: providers
                ? Object.values(providers).map((p) => ({
                      id: p.id,
                      name: p.name,
                  }))
                : [],
            error: (ctx.query.error as string | undefined) ?? null,
        },
    };
}
