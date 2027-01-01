"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OPTION_SEARCH_CLASS } from "@/components/ui/option-list";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TooltipContent,
  TooltipRoot,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ApiError, apiPost } from "@/lib/api-client";
import { usePickedArt } from "@/lib/cards/picked-art";
import {
  newDeckAddress,
  openDeckBuilder,
} from "@/lib/deck-builder/builder-address";
import {
  canAddCopy,
  cardDecksStore as store,
  describeNoRoom,
  type DeckOption,
  type HoldingDeck,
} from "@/lib/decks/card-decks-store";
import {
  SaveDeckResponseSchema,
  type CardSearchResult,
} from "@/lib/validators/cards";

/** What the menu needs to know about its card. */
export type DeckMenuCard = Pick<
  CardSearchResult,
  "id" | "name" | "type" | "artVariants"
>;

const NOT_HELD: readonly HoldingDeck[] = [];

/** What a card's deck button says: the deck it is in, or how many. */
export function useDeckLabel(cardId: string): string {
  const decks = useSyncExternalStore(
    store.subscribe,
    () => store.getHoldings(cardId),
    () => NOT_HELD
  );
  if (decks.length === 0) return "Add to deck";
  return decks.length === 1 ? decks[0].name : `In ${decks.length} decks`;
}

/**
 * "Add to deck" (docs/design/CARDS-AND-DECKS-SPEC.md §6.4 and §6.5). The child
 * is the button that opens it.
 */
export function DeckMenu({
  card,
  open,
  onOpenChange,
  side = "bottom",
  align = "start",
  children,
}: {
  card: DeckMenuCard;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  side?: "top" | "bottom";
  align?: "start" | "end";
  children: ReactNode;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger ref={triggerRef} asChild>
        {children}
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align={align}
        collisionPadding={8}
        aria-label={`Add ${card.name} to a deck`}
        className="border-border-strong w-74 gap-0 p-0"
        // The card dialog blocks scrolling outside itself, where this renders.
        onWheel={(event) => event.stopPropagation()}
        onTouchMove={(event) => event.stopPropagation()}
      >
        <MenuContent
          card={card}
          onClose={() => {
            // Before the builder opens, which returns the focus to here.
            triggerRef.current?.focus();
            onOpenChange(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function MenuContent({
  card,
  onClose,
}: {
  card: DeckMenuCard;
  onClose: () => void;
}) {
  const { status } = useSession();
  if (status === "loading") return <BlankDecks />;
  if (status === "unauthenticated") return <SignIn />;
  return card.type === "Leader" ? (
    <NewLeaderDeck card={card} onClose={onClose} />
  ) : (
    <DeckPicker card={card} onClose={onClose} />
  );
}

function SignIn() {
  // Only ever rendered in the browser: a closed menu has no content.
  const { pathname, search } = window.location;
  const back = encodeURIComponent(pathname + search);
  return (
    <div className="flex flex-col gap-3 p-4">
      <p>Sign in to add cards to a deck.</p>
      <Button asChild size="md" variant="gold" elevation="flat">
        <Link href={`/login?callbackUrl=${back}`}>Sign in</Link>
      </Button>
    </div>
  );
}

function BlankDecks() {
  return (
    <div role="status" aria-label="Loading decks" className="px-3 py-2">
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex h-13 items-center gap-3">
          <Skeleton className="h-10 w-7 rounded-md" />
          <Skeleton className="h-5 flex-1 rounded-md" />
        </div>
      ))}
    </div>
  );
}

function NameInput(props: ComponentProps<"input">) {
  return (
    <div className="p-2">
      <input
        {...props}
        aria-label={props.placeholder}
        autoComplete="off"
        spellCheck={false}
        className={OPTION_SEARCH_CLASS}
      />
    </div>
  );
}

function NewDeckButton({ name, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className="border-border hover:bg-surface-2 focus-visible:outline-border-focus flex h-11 w-full cursor-pointer items-center justify-center gap-2 border-t px-3 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:cursor-default disabled:opacity-50"
    >
      <span className="truncate">{name ? `Create “${name}”` : "New deck"}</span>
      <Plus className="size-4 shrink-0" aria-hidden />
    </button>
  );
}

/** A Leader starts a deck of its own, saved at once. */
function NewLeaderDeck({
  card,
  onClose,
}: {
  card: DeckMenuCard;
  onClose: () => void;
}) {
  const router = useRouter();
  const pickedArt = usePickedArt(card.id);
  const [text, setText] = useState("");
  const [creating, setCreating] = useState(false);
  const name = text.trim();

  const create = async () => {
    if (creating) return;
    setCreating(true);
    const deckName = name || "Untitled Deck";
    try {
      const { data } = await apiPost(
        "/api/decks",
        { name: deckName, leaderId: card.id, leaderArtUrl: pickedArt },
        SaveDeckResponseSchema
      );
      toast.success(`Created “${deckName}”`, {
        action: {
          label: "Open deck",
          onClick: () => router.push(`/decks/${data.id}`),
        },
      });
      onClose();
    } catch (error) {
      toast.error("Couldn't create the deck.", {
        description:
          error instanceof ApiError
            ? error.message
            : "Check your connection, then try again.",
      });
      setCreating(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <NameInput
        placeholder="Name your new deck"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <p className="text-content-secondary px-3 pb-3">
        A Leader starts its own deck.
      </p>
      <NewDeckButton type="submit" name={name} disabled={creating} />
    </form>
  );
}

function DeckPicker({
  card,
  onClose,
}: {
  card: DeckMenuCard;
  onClose: () => void;
}) {
  const pickedArt = usePickedArt(card.id);
  const [text, setText] = useState("");
  const { decks, failed } = useSyncExternalStore(
    store.subscribe,
    () => store.getOptions(card.id),
    () => store.getOptions(card.id)
  );
  useEffect(() => {
    void store.openMenu(card.id);
  }, [card.id]);

  const name = text.trim();
  const listed = (decks ?? []).filter((deck) =>
    deck.name.toLowerCase().includes(name.toLowerCase())
  );

  const startDeck = () => {
    onClose();
    openDeckBuilder(
      newDeckAddress({
        cardId: card.id,
        artId: card.artVariants.find(({ imageUrl }) => imageUrl === pickedArt)
          ?.id,
        deckName: name || undefined,
      })
    );
  };

  // Up and Down go between the text box and each deck's plus.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const stops = [
      ...event.currentTarget.querySelectorAll<HTMLElement>(
        "input, [data-add-copy]"
      ),
    ];
    const row = document.activeElement?.closest("li");
    const current = row
      ? stops.findIndex((stop) => row.contains(stop))
      : stops.findIndex((stop) => stop === document.activeElement);
    stops[current + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
  };

  return (
    <div onKeyDown={onKeyDown}>
      <NameInput
        placeholder="Find or name a deck"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          const makesDeck = name && decks && listed.length === 0;
          if (event.key === "Enter" && makesDeck) startDeck();
        }}
      />
      {decks ? (
        listed.length > 0 ? (
          <ul className="max-h-66 overflow-y-auto overscroll-contain">
            {listed.map((deck) => (
              <DeckRow
                key={deck.id}
                deck={deck}
                onChange={(step) =>
                  store.changeCopies(card.id, deck.id, step, pickedArt)
                }
              />
            ))}
          </ul>
        ) : (
          <p role="status" className="text-content-secondary px-3 pt-1 pb-4">
            {decks.length === 0
              ? "None of your decks can take this card yet."
              : "No deck with that name yet."}
          </p>
        )
      ) : failed ? (
        <div role="alert" className="flex items-center gap-3 px-3 pt-1 pb-4">
          <p className="flex-1">Couldn&apos;t load your decks.</p>
          <Button
            type="button"
            size="sm"
            elevation="flat"
            onClick={() => void store.openMenu(card.id)}
          >
            Try again
          </Button>
        </div>
      ) : (
        <BlankDecks />
      )}
      <NewDeckButton name={name} onClick={startDeck} />
    </div>
  );
}

const STEP_BUTTON =
  "hover:bg-surface-3 focus-visible:outline-border-focus aria-disabled:text-content-disabled relative flex size-8 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:-outline-offset-2 aria-disabled:cursor-not-allowed aria-disabled:hover:bg-transparent [&_svg]:size-4 [@media(hover:none)]:after:absolute [@media(hover:none)]:after:-inset-1";

function DeckRow({
  deck,
  onChange,
}: {
  deck: DeckOption;
  onChange: (step: 1 | -1) => void;
}) {
  const plusRef = useRef<HTMLButtonElement>(null);
  const [showsReason, setShowsReason] = useState(false);
  const { name, leader, copies, totalCards } = deck;
  const hasRoom = canAddCopy(deck);

  return (
    <li className="flex h-13 items-center gap-3 px-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={leader.imageUrl}
        alt=""
        className="bg-muted aspect-card rounded-card h-9.5 shrink-0 object-cover"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{name}</p>
        <p className="text-content-secondary tabular-nums">
          {totalCards}/50 cards
        </p>
      </div>
      <div
        role="group"
        aria-label={`${name}, ${copies} ${copies === 1 ? "copy" : "copies"}`}
        className="flex items-center"
      >
        {copies > 0 && (
          <>
            <button
              type="button"
              aria-label="Remove one copy"
              onClick={() => {
                // This button goes away with the last copy; focus must not.
                if (copies === 1) plusRef.current?.focus();
                onChange(-1);
              }}
              className={STEP_BUTTON}
            >
              <Minus aria-hidden />
            </button>
            <span
              aria-hidden
              className="min-w-5 text-center font-semibold tabular-nums"
            >
              {copies}
            </span>
          </>
        )}
        <TooltipRoot
          open={showsReason && !hasRoom}
          onOpenChange={setShowsReason}
        >
          <TooltipTrigger asChild>
            <button
              type="button"
              ref={plusRef}
              data-add-copy
              aria-label="Add one copy"
              // Not `disabled`, which would drop the focus at the last copy.
              aria-disabled={!hasRoom}
              onClick={() => onChange(1)}
              className={STEP_BUTTON}
            >
              <Plus aria-hidden />
            </button>
          </TooltipTrigger>
          <TooltipContent>{describeNoRoom(deck)}</TooltipContent>
        </TooltipRoot>
      </div>
    </li>
  );
}
