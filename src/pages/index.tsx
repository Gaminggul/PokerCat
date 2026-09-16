import { useSession } from "next-auth/react";
import { useRouter } from "next/router";
import { type ReactNode } from "react";
import {
    Button,
    Card,
    CardBody,
    Modal,
    ModalBody,
    ModalContent,
    ModalFooter,
    ModalHeader,
    useDisclosure,
} from "@nextui-org/react";
import { IoAdd, IoDice, IoWarningOutline } from "react-icons/io5";
import { Layout } from "../components/layout";
import { api } from "../utils/api";

function ActionCard(props: {
    title: string;
    description: string;
    icon: ReactNode;
    cta: string;
    accent: "primary" | "secondary";
    onClick: () => void;
}) {
    return (
        <Card
            isPressable
            onPress={props.onClick}
            className="group w-full max-w-sm border border-white/10 bg-white/5 backdrop-blur-md transition hover:-translate-y-1 hover:border-white/25 hover:bg-white/10"
            shadow="lg"
        >
            <CardBody className="flex flex-col items-center gap-4 p-8 text-center">
                <div
                    className={`flex h-16 w-16 items-center justify-center rounded-2xl text-3xl ${
                        props.accent === "primary"
                            ? "bg-primary/20 text-primary-foreground"
                            : "bg-secondary/20 text-secondary"
                    }`}
                >
                    {props.icon}
                </div>
                <div>
                    <h2 className="font-display text-2xl font-bold">
                        {props.title}
                    </h2>
                    <p className="mt-1 text-sm text-white/60">
                        {props.description}
                    </p>
                </div>
                <Button
                    color={props.accent}
                    variant="shadow"
                    className="mt-2 w-full font-semibold"
                    onPress={props.onClick}
                >
                    {props.cta}
                </Button>
            </CardBody>
        </Card>
    );
}

function Home() {
    const { data: session } = useSession();
    const router = useRouter();
    const globalRoundReset = api.lobby.globalRoundReset.useMutation();
    const { isOpen, onOpen, onOpenChange } = useDisclosure();

    const firstName = session?.user?.name?.split(/\s+/)[0];

    return (
        <Layout>
            <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-4xl flex-col items-center justify-center gap-10 px-4 py-12">
                <div className="text-center">
                    <p className="text-sm uppercase tracking-[0.3em] text-secondary/80">
                        Texas Hold&apos;em
                    </p>
                    <h1 className="font-display text-4xl font-extrabold sm:text-5xl">
                        {firstName ? (
                            <>
                                Welcome back,{" "}
                                <span className="text-gradient-gold">
                                    {firstName}
                                </span>
                            </>
                        ) : (
                            <>
                                Poker
                                <span className="text-gradient-gold">Cat</span>
                            </>
                        )}
                    </h1>
                    <p className="mx-auto mt-3 max-w-md text-white/60">
                        Grab a seat, call your friends, and go all in.
                    </p>
                </div>

                <div className="flex w-full flex-col items-stretch justify-center gap-6 sm:flex-row">
                    <ActionCard
                        title="Join a table"
                        description="Drop into a public game. Starts automatically once two players are seated."
                        icon={<IoDice />}
                        cta="Quick join"
                        accent="primary"
                        onClick={() => void router.push("/lobby/join")}
                    />
                    <ActionCard
                        title="Create a table"
                        description="Open a private room and invite your friends with a share link."
                        icon={<IoAdd />}
                        cta="Create private"
                        accent="secondary"
                        onClick={() => void router.push("/lobby/create")}
                    />
                </div>

                <button
                    onClick={onOpen}
                    className="flex items-center gap-1.5 text-xs text-white/35 transition hover:text-white/70"
                >
                    <IoWarningOutline /> Something stuck? Reset all games
                </button>
            </div>

            <Modal isOpen={isOpen} onOpenChange={onOpenChange} placement="center">
                <ModalContent>
                    {(onClose) => (
                        <>
                            <ModalHeader>Reset all games?</ModalHeader>
                            <ModalBody>
                                <p className="text-sm text-foreground/70">
                                    This force-ends every running hand for
                                    everyone on the server. Only use it if a
                                    table is stuck.
                                </p>
                            </ModalBody>
                            <ModalFooter>
                                <Button variant="light" onPress={onClose}>
                                    Cancel
                                </Button>
                                <Button
                                    color="danger"
                                    isLoading={globalRoundReset.isLoading}
                                    onPress={() => {
                                        globalRoundReset.mutate();
                                        onClose();
                                    }}
                                >
                                    Reset everything
                                </Button>
                            </ModalFooter>
                        </>
                    )}
                </ModalContent>
            </Modal>
        </Layout>
    );
}

export default Home;
