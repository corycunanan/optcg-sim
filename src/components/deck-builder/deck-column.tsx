"use client";

import { memo, useMemo, useState } from "react";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";
import { Check, Download, LayoutGrid, List } from "lucide-react";
import { CardTile } from "@/components/cards/card-tile";
import { DEFAULT_DON_IMG } from "@/components/game/board-layout/constants";
import {
  DEFAULT_LEADER_BACK_IMG,
  DEFAULT_SLEEVE_IMG,
} from "@/components/game/card/card-back";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuTrigger,
  SegmentedControl,
  Tooltip,
} from "@/components/ui";
import { useStableCallback } from "@/hooks/use-stable-callback";
import type {
  DeckBuilderState,
  DeckCardEntry,
  DeckLeaderEntry,
} from "@/lib/deck-builder/state";
import { cn } from "@/lib/utils";
import type { DeckEditing } from "./card-finder";
import { CardStepper } from "./card-stepper";
import { poolTooltip } from "./pool-tooltip";

/** What the deck column shows, which decides what the left column offers. */
export interface DeckSide {
  deck: "main" | "don";
  face: "front" | "back";
}

type DeckView = "grid" | "list";

const VIEW_KEY = "optcg:deck-builder:view";
const DON_COPIES = 10;
const BROKEN = "breaks a deck rule";
const GRID = "grid grid-cols-4 gap-4";

const GROUPS = [
  { type: "Character", label: "Characters" },
  { type: "Event", label: "Events" },
  { type: "Stage", label: "Stages" },
];

function groupCards(cards: Iterable<DeckCardEntry>) {
  const sorted = [...cards].sort(
    (a, b) =>
      (a.card.cost ?? 0) - (b.card.cost ?? 0) ||
      a.card.name.localeCompare(b.card.name) ||
      a.cardId.localeCompare(b.cardId)
  );
  const groups = GROUPS.map(({ type, label }) => ({
    label,
    entries: sorted.filter(({ card }) => card.type === type),
  }));
  const known = new Set(GROUPS.map(({ type }) => type));
  // A Leader in the main deck breaks a rule, so it has to be there to remove.
  const others = sorted.filter(({ card }) => !known.has(card.type));
  return [...groups, { label: "Other cards", entries: others }].filter(
    ({ entries }) => entries.length > 0
  );
}

/** Scrolls to a card in the deck column and focuses it. */
export function focusDeckCard(cardId: string) {
  const card = document.querySelector<HTMLElement>(
    `[data-deck-card="${CSS.escape(cardId)}"]`
  );
  card?.scrollIntoView({ block: "center" });
  const target = card?.querySelector<HTMLElement>("[data-tile-art], button");
  target?.focus({ preventScroll: true });
}

/** The right column: the deck being built (spec §10.5 and §10.6). */
export function DeckColumn({
  leader,
  state,
  side,
  onSideChange,
  brokenCardIds,
  roomFor,
  onAdd,
  onRemove,
  onChangeLeader,
  onImport,
}: DeckEditing & {
  leader: DeckLeaderEntry;
  state: DeckBuilderState;
  side: DeckSide;
  onSideChange: (side: DeckSide) => void;
  brokenCardIds: ReadonlySet<string>;
  onChangeLeader: () => void;
  onImport: () => void;
}) {
  const [view, setView] = useDeckView();
  const { cards } = state;
  const groups = useMemo(() => groupCards(cards.values()), [cards]);
  const faceDown = side.face === "back";

  const add = useStableCallback((entry: DeckCardEntry) =>
    onAdd(entry.card, entry.selectedArtUrl)
  );
  const remove = useStableCallback((entry: DeckCardEntry) => {
    // The card leaves with its last copy; keyboard focus moves to the next.
    if (entry.quantity === 1) focusNeighbor(entry.cardId);
    onRemove(entry.cardId);
  });

  const cardProps = (entry: DeckCardEntry) => ({
    entry,
    canAdd: roomFor(entry.card) > 0,
    isBroken: brokenCardIds.has(entry.cardId),
    faceDown,
    sleeveUrl: state.sleeveUrl,
    onAdd: add,
    onRemove: remove,
  });

  return (
    <section
      aria-label="Your deck"
      className="border-border flex min-h-0 flex-1 flex-col border-t xl:w-[593px] xl:flex-none xl:border-t-0 xl:border-l"
    >
      <div className="border-border flex shrink-0 items-center gap-3 border-b px-6 py-5">
        <SegmentedControl
          aria-label="Deck to show"
          value={side.deck}
          onValueChange={(deck) => onSideChange({ ...side, deck })}
          options={[
            { value: "main", label: "Deck" },
            { value: "don", label: "DON!!" },
          ]}
          className="min-w-0 flex-1"
        />
        <SegmentedControl
          aria-label="Side of the cards"
          value={side.face}
          onValueChange={(face) => onSideChange({ ...side, face })}
          options={[
            { value: "front", label: "Front" },
            { value: "back", label: "Back" },
          ]}
          className="min-w-0 flex-1"
        />
        <Tooltip content="Import deck list">
          <Button
            size="icon-md"
            aria-label="Import deck list"
            onClick={onImport}
          >
            <Download aria-hidden />
          </Button>
        </Tooltip>
        <ViewMenu view={view} onChange={setView} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {side.deck === "don" ? (
          <DonDeck
            view={view}
            artUrl={state.donArtUrl ?? DEFAULT_DON_IMG}
            backUrl={state.donBackUrl}
            faceDown={faceDown}
          />
        ) : (
          <div className="flex flex-col gap-5">
            {view === "grid" ? (
              <div className={GRID}>
                <LeaderTile
                  leader={leader}
                  artUrl={state.leaderArtUrl}
                  sleeveUrl={state.sleeveUrl}
                  faceDown={faceDown}
                  onChangeLeader={onChangeLeader}
                />
              </div>
            ) : (
              <LeaderRow
                leader={leader}
                artUrl={state.leaderArtUrl}
                sleeveUrl={state.sleeveUrl}
                faceDown={faceDown}
                onChangeLeader={onChangeLeader}
              />
            )}
            {groups.map(({ label, entries }) => (
              <section
                key={label}
                aria-label={`${label}, ${entries.reduce((sum, entry) => sum + entry.quantity, 0)}`}
                className="border-border border-t pt-5"
              >
                {view === "grid" ? (
                  <div className={GRID}>
                    {entries.map((entry, index) => (
                      <DeckTile
                        key={entry.cardId}
                        {...cardProps(entry)}
                        tooltipSide={index % 4 >= 2 ? "left" : "right"}
                      />
                    ))}
                  </div>
                ) : (
                  <ul>
                    {entries.map((entry) => (
                      <DeckRow key={entry.cardId} {...cardProps(entry)} />
                    ))}
                  </ul>
                )}
              </section>
            ))}
            {groups.length === 0 && (
              <div className="border-border flex flex-col items-center gap-2 border-t py-16 text-center">
                <p className="text-base font-semibold">No cards yet.</p>
                <p className="text-content-secondary text-sm">
                  Click a card to add it.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

interface DeckCardProps {
  entry: DeckCardEntry;
  canAdd: boolean;
  isBroken: boolean;
  faceDown: boolean;
  sleeveUrl: string | null;
  onAdd: (entry: DeckCardEntry) => void;
  onRemove: (entry: DeckCardEntry) => void;
}

const DeckTile = memo(function DeckTile({
  entry,
  canAdd,
  isBroken,
  faceDown,
  sleeveUrl,
  tooltipSide,
  onAdd,
  onRemove,
}: DeckCardProps & { tooltipSide: "left" | "right" }) {
  const { card, quantity } = entry;
  const tooltip = useMemo(() => poolTooltip(card), [card]);

  return (
    <div data-deck-card={entry.cardId}>
      <CardTile
        name={card.name}
        cardId={card.id}
        imageUrl={entry.selectedArtUrl ?? card.imageUrl}
        tooltip={tooltip}
        tooltipSide={tooltipSide}
        onActivate={() => onAdd(entry)}
        copies={quantity}
        dimmedReason={isBroken ? BROKEN : undefined}
        back={{ imageUrl: sleeveUrl }}
        faceDown={faceDown}
        bottomControl={
          <CardStepper
            name={card.name}
            copies={quantity}
            canAdd={canAdd}
            onAdd={() => onAdd(entry)}
            onRemove={() => onRemove(entry)}
          />
        }
      />
    </div>
  );
});

const DeckRow = memo(function DeckRow({
  entry,
  canAdd,
  isBroken,
  faceDown,
  sleeveUrl,
  onAdd,
  onRemove,
}: DeckCardProps) {
  const { card, quantity } = entry;
  return (
    <li
      data-deck-card={entry.cardId}
      className="flex h-12 items-center gap-3 text-sm"
    >
      <Thumbnail
        imageUrl={
          faceDown
            ? (sleeveUrl ?? DEFAULT_SLEEVE_IMG)
            : (entry.selectedArtUrl ?? card.imageUrl)
        }
        isBroken={isBroken && !faceDown}
      />
      <span className="text-content-secondary w-6 shrink-0 text-center tabular-nums">
        {card.cost}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          isBroken && "text-content-tertiary"
        )}
      >
        {card.name}
        {isBroken && <span className="sr-only">, {BROKEN}</span>}
      </span>
      {!faceDown && (
        <CardStepper
          name={card.name}
          copies={quantity}
          canAdd={canAdd}
          onAdd={() => onAdd(entry)}
          onRemove={() => onRemove(entry)}
          className="w-28 shrink-0"
        />
      )}
    </li>
  );
});

function Thumbnail({
  imageUrl,
  isBroken = false,
}: {
  imageUrl: string;
  isBroken?: boolean;
}) {
  return (
    <span className="bg-muted rounded-card aspect-card relative w-7 shrink-0 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl}
        alt=""
        loading="lazy"
        className="size-full object-cover"
      />
      {isBroken && <span className="bg-overlay-light absolute inset-0" />}
    </span>
  );
}

interface LeaderProps {
  leader: DeckLeaderEntry;
  artUrl: string | null;
  sleeveUrl: string | null;
  faceDown: boolean;
  onChangeLeader: () => void;
}

function LeaderTile({
  leader,
  artUrl,
  sleeveUrl,
  faceDown,
  onChangeLeader,
}: LeaderProps) {
  const tooltip = useMemo(
    () =>
      poolTooltip({
        ...leader,
        cost: null,
        counter: null,
        triggerText: null,
      }),
    [leader]
  );
  return (
    <div data-deck-card={leader.id}>
      <CardTile
        name={`Change Leader, now ${leader.name}`}
        cardId={leader.id}
        imageUrl={artUrl ?? leader.imageUrl}
        tooltip={tooltip}
        onActivate={onChangeLeader}
        back={{ imageUrl: sleeveUrl ?? DEFAULT_LEADER_BACK_IMG }}
        faceDown={faceDown}
      />
    </div>
  );
}

function LeaderRow({
  leader,
  artUrl,
  sleeveUrl,
  faceDown,
  onChangeLeader,
}: LeaderProps) {
  return (
    <div data-deck-card={leader.id}>
      <button
        type="button"
        aria-label={`Change Leader, now ${leader.name}`}
        disabled={faceDown}
        onClick={onChangeLeader}
        className="hover:bg-secondary focus-visible:outline-border-focus flex h-14 w-full cursor-pointer items-center gap-3 rounded-md text-left text-sm font-semibold transition-colors focus-visible:outline-2 disabled:pointer-events-none"
      >
        <Thumbnail
          imageUrl={
            faceDown
              ? (sleeveUrl ?? DEFAULT_LEADER_BACK_IMG)
              : (artUrl ?? leader.imageUrl)
          }
        />
        <span className="min-w-0 flex-1 truncate">{leader.name}</span>
      </button>
    </div>
  );
}

function DonDeck({
  view,
  artUrl,
  backUrl,
  faceDown,
}: {
  view: DeckView;
  artUrl: string;
  backUrl: string | null;
  faceDown: boolean;
}) {
  if (view === "list") {
    return (
      <div className="flex h-12 items-center gap-3 text-sm">
        {faceDown && !backUrl ? (
          <span className="bg-gb-board-dark rounded-card aspect-card border-border w-7 shrink-0 border" />
        ) : (
          <Thumbnail imageUrl={faceDown && backUrl ? backUrl : artUrl} />
        )}
        <span className="font-medium">DON!! ×{DON_COPIES}</span>
      </div>
    );
  }
  return (
    // Not a grid, so that the short last row is centered.
    <div className="flex flex-wrap justify-center gap-4">
      {Array.from({ length: DON_COPIES }, (_, index) => (
        <CardTile
          key={index}
          name={`DON!! card ${index + 1} of ${DON_COPIES}`}
          imageUrl={artUrl}
          back={{ imageUrl: backUrl, don: true }}
          faceDown={faceDown}
          className="w-[calc((100%-3rem)/4)]"
        />
      ))}
    </div>
  );
}

function ViewMenu({
  view,
  onChange,
}: {
  view: DeckView;
  onChange: (view: DeckView) => void;
}) {
  const options = [
    { value: "grid", label: "Grid", Icon: LayoutGrid },
    { value: "list", label: "List", Icon: List },
  ] as const;
  const Current = view === "grid" ? LayoutGrid : List;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="icon-md" aria-label={`View: ${view}`}>
          <Current aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="border-border-strong w-42 p-0"
      >
        <DropdownMenuRadioGroup
          value={view}
          onValueChange={(next) => onChange(next as DeckView)}
        >
          {options.map(({ value, label, Icon }) => (
            <DropdownMenuPrimitive.RadioItem
              key={value}
              value={value}
              className="focus:bg-surface-2 flex h-9 cursor-pointer items-center gap-2 px-3 text-sm outline-none"
            >
              <Icon className="text-content-secondary size-4" aria-hidden />
              <span className="flex-1">{label}</span>
              <DropdownMenuPrimitive.ItemIndicator>
                <Check className="text-gold-500 size-4" aria-hidden />
              </DropdownMenuPrimitive.ItemIndicator>
            </DropdownMenuPrimitive.RadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Grid or List, remembered in this browser. */
function useDeckView() {
  const [view, setView] = useState<DeckView>(() => {
    try {
      return window.localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
    } catch {
      return "grid";
    }
  });
  const remember = (next: DeckView) => {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Storage can be unavailable in hardened/private browser contexts.
    }
  };
  return [view, remember] as const;
}

function focusNeighbor(cardId: string) {
  const cards = [...document.querySelectorAll<HTMLElement>("[data-deck-card]")];
  const at = cards.findIndex((card) => card.dataset.deckCard === cardId);
  if (!cards[at]?.contains(document.activeElement)) return;
  const neighbor = cards[at + 1] ?? cards[at - 1];
  neighbor
    ?.querySelector<HTMLElement>("[data-tile-art], button")
    ?.focus({ preventScroll: true });
}
