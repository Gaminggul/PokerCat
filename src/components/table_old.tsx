import { type CardId, get_combination, filter_cards } from "../code/cards";
import type {
    VisualPlayerState,
    VisualGameState,
    PlayerAction,
} from "../code/game_data";
import { useEffect, useMemo, useState } from "react";
import { max } from "lodash-es";
import { isFirefox } from "react-device-detect";
import { Button, Slider } from "@nextui-org/react";
import { Timer } from "./timer";

type TableComponent = (props: {
    state: VisualGameState;
    submit_action: (action: PlayerAction) => void;
    restart_action: () => void;
}) => JSX.Element;

function format_combination(combination: string): string {
    return combination
        .split("_")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
}

/**
 * Seat positions around an ellipse, in percent of the table container.
 * The local player is always seated at the bottom centre.
 */
function seatPosition(relIndex: number, total: number) {
    const angle = Math.PI / 2 + (relIndex / total) * 2 * Math.PI;
    return {
        left: `${50 + 44 * Math.cos(angle)}%`,
        top: `${50 + 40 * Math.sin(angle)}%`,
    };
}

export const TableOld: TableComponent = ({
    state,
    submit_action,
    restart_action,
}) => {
    const min_bet = max(state.players.map((p) => p.bet)) ?? 0;
    const you_index = state.players.findIndex((player) => player.you);
    const you = state.players[you_index];
    const isYourTurn = !!you?.turn && !state.restartAt;

    const toCall = Math.max(0, min_bet - (you?.bet ?? 0));
    const chips = you?.remainingChips ?? 0;

    const hand = useMemo(() => {
        if (!you || you.state === "folded") return null;
        if (you.card1 === "hidden" || you.card2 === "hidden") return null;
        const combo = get_combination(
            filter_cards([you.card1, you.card2, ...state.centerCards]),
        );
        return combo.type === "some"
            ? format_combination(combo.combination)
            : null;
    }, [you, state.centerCards]);

    return (
        <div className="relative flex h-full w-full flex-col overflow-hidden">
            {/* Table */}
            <div className="relative flex flex-1 items-center justify-center px-6 py-14 sm:px-10 sm:py-16">
                <div className="relative aspect-[16/10] w-full max-w-5xl">
                    <div className="absolute inset-0 rounded-[48%] border-[12px] border-[#5c3a1e] bg-felt-dark shadow-table sm:border-[18px]">
                        <div className="absolute inset-3 rounded-[48%] border border-white/10 sm:inset-5" />
                    </div>

                    {/* Community cards + pot */}
                    <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-3">
                        <div className="flex gap-1.5 sm:gap-2">
                            {state.centerCards.length === 0 ? (
                                <span className="font-display text-sm uppercase tracking-[0.3em] text-white/25">
                                    PokerCat
                                </span>
                            ) : (
                                state.centerCards.map((card, i) => (
                                    <PlayingCard key={i} card={card} size="md" />
                                ))
                            )}
                        </div>
                        <div className="rounded-full bg-black/40 px-4 py-1 text-sm font-semibold text-secondary ring-1 ring-white/10">
                            Pot {state.pot}
                        </div>
                    </div>

                    {/* Seats */}
                    {state.players.map((player, i) => {
                        const rel = (i - you_index + state.players.length) %
                            state.players.length;
                        const pos = seatPosition(rel, state.players.length);
                        return (
                            <div
                                key={player.id}
                                className="absolute -translate-x-1/2 -translate-y-1/2"
                                style={pos}
                            >
                                <Seat player={player} />
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Action bar */}
            <div className="border-t border-white/10 bg-black/40 px-4 py-4 backdrop-blur-md">
                <div className="mx-auto flex max-w-3xl flex-col items-center gap-3">
                    {hand && (
                        <p className="text-xs uppercase tracking-wide text-white/50">
                            Your hand:{" "}
                            <span className="font-semibold text-secondary">
                                {hand}
                            </span>
                        </p>
                    )}
                    {state.restartAt ? (
                        <p className="text-sm text-white/50">
                            Hand over — next one starting…
                        </p>
                    ) : isYourTurn ? (
                        <ActionControls
                            chips={chips}
                            minBet={min_bet}
                            toCall={toCall}
                            yourBet={you?.bet ?? 0}
                            submit_action={submit_action}
                        />
                    ) : (
                        <p className="text-sm text-white/40">
                            {you?.state === "folded"
                                ? "You folded this hand"
                                : "Waiting for other players…"}
                        </p>
                    )}
                </div>
            </div>

            {/* Winner overlay */}
            {state.restartAt ? (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-6 bg-black/60 backdrop-blur-sm">
                    {state.lastWinners && state.lastWinners.length > 0 ? (
                        <div className="rounded-2xl border border-secondary/30 bg-black/70 px-8 py-6 text-center">
                            <p className="mb-2 font-display text-sm uppercase tracking-[0.3em] text-secondary">
                                Winner
                            </p>
                            {state.lastWinners.map((winner) => (
                                <p
                                    key={winner.id}
                                    className="font-display text-2xl font-bold text-white"
                                >
                                    {winner.name}{" "}
                                    <span className="text-secondary">
                                        +{winner.amount}
                                    </span>
                                    {winner.combination ? (
                                        <span className="block text-sm font-normal text-white/50">
                                            with{" "}
                                            {format_combination(
                                                winner.combination,
                                            )}
                                        </span>
                                    ) : null}
                                </p>
                            ))}
                        </div>
                    ) : null}
                    <div className="flex items-center gap-3 text-white/60">
                        <span className="text-sm uppercase tracking-widest">
                            Next hand in
                        </span>
                        <span className="font-display text-4xl font-bold text-white">
                            <Timer
                                end_time={new Date(state.restartAt)}
                                on_end={restart_action}
                            />
                        </span>
                    </div>
                </div>
            ) : null}
        </div>
    );
};

function ActionControls({
    chips,
    minBet,
    toCall,
    yourBet,
    submit_action,
}: {
    chips: number;
    minBet: number;
    toCall: number;
    yourBet: number;
    submit_action: (action: PlayerAction) => void;
}) {
    // `bet` in a PlayerAction is the absolute amount committed this betting
    // round; it must land in [minBet, chips] (chips = your full stack), or be
    // exactly `chips` to go all-in below the minimum.
    const canCall = toCall > 0 && chips >= minBet;
    const canRaise = chips > minBet + 1;
    const raiseFloor = minBet + 1;

    const [raise, setRaise] = useState(raiseFloor);
    useEffect(() => {
        setRaise((r) => Math.min(chips, Math.max(raiseFloor, r)));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [minBet, chips]);

    return (
        <div className="flex w-full flex-col gap-3">
            <div className="flex flex-wrap items-center justify-center gap-3">
                <Button
                    color="danger"
                    variant="flat"
                    className="min-w-[96px] font-semibold"
                    onPress={() => submit_action({ type: "fold" })}
                >
                    Fold
                </Button>

                {toCall === 0 ? (
                    <Button
                        color="default"
                        variant="flat"
                        className="min-w-[96px] font-semibold"
                        onPress={() =>
                            submit_action({ type: "bet", bet: yourBet })
                        }
                    >
                        Check
                    </Button>
                ) : canCall ? (
                    <Button
                        color="primary"
                        variant="flat"
                        className="min-w-[96px] font-semibold"
                        onPress={() =>
                            submit_action({ type: "bet", bet: minBet })
                        }
                    >
                        Call {toCall}
                    </Button>
                ) : null}

                <Button
                    color="secondary"
                    variant="shadow"
                    className="min-w-[120px] font-bold"
                    onPress={() => submit_action({ type: "bet", bet: chips })}
                >
                    All in ({chips})
                </Button>
            </div>

            {canRaise && (
                <div className="flex items-center gap-4 rounded-xl bg-white/5 px-4 py-3">
                    <Slider
                        aria-label="Raise to"
                        size="sm"
                        minValue={raiseFloor}
                        maxValue={chips}
                        step={1}
                        value={raise}
                        onChange={(v) =>
                            setRaise(Array.isArray(v) ? v[0]! : v)
                        }
                        className="flex-1"
                        color="secondary"
                    />
                    <span className="w-16 text-right font-mono text-sm text-white/80">
                        {raise}
                    </span>
                    <Button
                        color="secondary"
                        className="font-bold"
                        isDisabled={raise <= minBet || raise > chips}
                        onPress={() =>
                            submit_action({ type: "bet", bet: raise })
                        }
                    >
                        Raise to {raise}
                    </Button>
                </div>
            )}
        </div>
    );
}

function Seat({ player }: { player: VisualPlayerState }) {
    const folded = player.state === "folded";
    return (
        <div
            className={`flex w-[120px] flex-col items-center gap-1 transition ${
                folded ? "opacity-40 grayscale" : ""
            }`}
        >
            <div className="flex gap-1">
                {[player.card1, player.card2].map((card, i) => (
                    <PlayingCard key={i} card={card} size="sm" />
                ))}
            </div>
            <div
                className={`w-full rounded-xl border px-2 py-1.5 text-center shadow-seat ${
                    player.turn
                        ? "animate-pulse-ring border-secondary bg-felt-light/90"
                        : "border-white/10 bg-black/50"
                }`}
            >
                <p className="truncate text-xs font-semibold text-white">
                    {player.name}
                    {player.you ? " (you)" : ""}
                </p>
                <p className="text-[11px] text-secondary">
                    {player.remainingChips} chips
                </p>
                {player.state === "allin" && (
                    <p className="text-[10px] font-bold uppercase text-gold">
                        All in
                    </p>
                )}
            </div>
            {player.bet > 0 && (
                <div className="animate-chip-in rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white ring-1 ring-secondary/40">
                    bet {player.bet}
                </div>
            )}
        </div>
    );
}

const CARD_SIZES = {
    sm: "w-9 sm:w-11",
    md: "w-12 sm:w-16",
} as const;

function PlayingCard({
    card,
    size,
}: {
    card: CardId | "hidden";
    size: keyof typeof CARD_SIZES;
}) {
    const [currentCard, setCurrentCard] = useState(card);
    const [flip, setFlip] = useState(0);
    const time = 350;

    useEffect(() => {
        if (isFirefox) {
            setCurrentCard(card);
            return;
        }
        if (card !== currentCard) {
            setFlip(1);
            const t = setTimeout(() => {
                setCurrentCard(card);
                setFlip(0);
            }, time);
            return () => clearTimeout(t);
        }
    }, [card, currentCard]);

    return (
        <div
            style={{
                transform: `rotateY(${flip * 90}deg)`,
                transitionDuration: `${time}ms`,
            }}
            className={`playing-card transition-transform ${CARD_SIZES[size]} ${
                currentCard === "hidden" ? "bg-transparent shadow-none" : ""
            }`}
        >
            <img
                src={`/cards/${currentCard}.svg`}
                alt={typeof card === "string" ? card : "card"}
                className="h-auto w-full rounded-[7px]"
                draggable={false}
            />
        </div>
    );
}
