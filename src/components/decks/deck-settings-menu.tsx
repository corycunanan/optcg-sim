"use client";

import {
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Settings } from "lucide-react";
import { toast } from "sonner";
import { TestOrderEditor } from "@/components/deck-builder/test-order-editor";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
} from "@/components/ui";
import { ApiError, apiDelete, apiPatch, apiPost } from "@/lib/api-client";
import { deckListText } from "@/lib/deck-builder/deck-list-text";
import type { TestDeckOrder } from "@/lib/deck-builder/state";
import type { DeckPageData } from "@/lib/decks/deck-page";
import { SaveDeckResponseSchema } from "@/lib/validators/cards";
import { DECK_MENU_CLASS, DECK_MENU_ROW_CLASS } from "./deck-menu-classes";

type OpenDialog = "rename" | "test-order" | "delete" | null;

const HAND_SIZE = 5;
const DEFAULT_LIFE = 5;

function describeError(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Check your connection, then try again.";
}

/**
 * Everything to do with a deck besides its cards
 * (docs/design/CARDS-AND-DECKS-SPEC.md §9.4).
 */
export function DeckSettingsMenu({
  deck,
}: {
  deck: Pick<DeckPageData, "id" | "name" | "leader" | "cards" | "testOrder">;
}) {
  const router = useRouter();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [duplicating, setDuplicating] = useState(false);

  const dialogProps = {
    deck,
    onClose: () => setDialog(null),
    // The menu row that opened it is gone, so focus goes to the menu's button.
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      triggerRef.current?.focus();
    },
  };

  const duplicate = async () => {
    setDuplicating(true);
    try {
      const { data } = await apiPost(
        `/api/decks/${deck.id}/duplicate`,
        undefined,
        SaveDeckResponseSchema
      );
      toast.success("Deck duplicated");
      router.push(`/decks/${data.id}`);
    } catch (error) {
      toast.error(`Couldn't duplicate this deck. ${describeError(error)}`);
    } finally {
      setDuplicating(false);
    }
  };

  const copyDeckList = async () => {
    try {
      await navigator.clipboard.writeText(
        deckListText({
          name: deck.name,
          leader: { id: deck.leader.cardId, name: deck.leader.name },
          cards: deck.cards.map((entry) => ({ ...entry, card: entry })),
        })
      );
      toast.success("Deck list copied");
    } catch {
      toast.error(
        "Couldn't copy the deck list. Allow clipboard access, then try again."
      );
    }
  };

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={triggerRef}
            size="icon-md"
            elevation="flat"
            aria-label="Deck settings"
            title="Deck settings"
          >
            <Settings />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={DECK_MENU_CLASS}>
          <DropdownMenuItem
            className={DECK_MENU_ROW_CLASS}
            onSelect={() => setDialog("rename")}
          >
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            className={DECK_MENU_ROW_CLASS}
            disabled={duplicating}
            onSelect={() => void duplicate()}
          >
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem
            className={DECK_MENU_ROW_CLASS}
            onSelect={() => setDialog("test-order")}
          >
            Test Order
          </DropdownMenuItem>
          <DropdownMenuItem
            className={DECK_MENU_ROW_CLASS}
            onSelect={() => void copyDeckList()}
          >
            Export
          </DropdownMenuItem>
          <DropdownMenuSeparator className="mx-0" />
          <DropdownMenuItem
            variant="destructive"
            className={DECK_MENU_ROW_CLASS}
            onSelect={() => setDialog("delete")}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {dialog === "rename" && <RenameDialog {...dialogProps} />}
      {dialog === "test-order" && <TestOrderDialog {...dialogProps} />}
      {dialog === "delete" && <DeleteDialog {...dialogProps} />}
    </>
  );
}

interface DeckDialogProps {
  deck: Pick<DeckPageData, "id" | "name" | "leader" | "cards" | "testOrder">;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** One request at a time, with its failure shown inside the dialog. */
function useDeckRequest() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (request: () => Promise<void>) => {
    setPending(true);
    setError(null);
    try {
      await request();
    } catch (cause) {
      setError(describeError(cause));
      setPending(false);
    }
  };

  return { pending, error, run };
}

function DialogError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="text-error text-sm">
      {children}
    </p>
  );
}

function RenameDialog({ deck, onClose, onCloseAutoFocus }: DeckDialogProps) {
  const router = useRouter();
  const inputId = useId();
  const errorId = useId();
  const [name, setName] = useState(deck.name);
  const { pending, error, run } = useDeckRequest();
  const trimmed = name.trim();

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed || pending) return;
    if (trimmed === deck.name) return onClose();
    void run(async () => {
      await apiPatch(
        `/api/decks/${deck.id}`,
        { name: trimmed },
        SaveDeckResponseSchema
      );
      router.refresh();
      toast.success("Deck renamed");
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
        className="border-border-strong sm:max-w-100"
      >
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            Rename deck
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-4">
          <label htmlFor={inputId} className="sr-only">
            Deck name
          </label>
          <Input
            id={inputId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.target.select()}
            autoComplete="off"
            aria-invalid={error !== null}
            aria-describedby={error ? errorId : undefined}
          />
          {error && (
            <DialogError id={errorId}>
              Couldn&apos;t rename this deck. {error}
            </DialogError>
          )}
          <DialogFooter>
            <Button
              // Without it, Enter in the text box would press Cancel.
              type="button"
              size="md"
              elevation="flat"
              disabled={pending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="gold"
              size="md"
              elevation="flat"
              disabled={pending || !trimmed}
            >
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TestOrderDialog({ deck, onClose, onCloseAutoFocus }: DeckDialogProps) {
  const router = useRouter();
  const [testOrder, setTestOrder] = useState<TestDeckOrder | null>(
    deck.testOrder
  );
  const { pending, error, run } = useDeckRequest();
  const leader = { life: deck.leader.tooltip.life };
  const cards = useMemo(
    () =>
      new Map(
        deck.cards.map((entry) => [entry.cardId, { ...entry, card: entry }])
      ),
    [deck.cards]
  );

  const slots = (leader.life ?? DEFAULT_LIFE) + HAND_SIZE;
  const mainDeckSize = deck.cards.reduce(
    (sum, { quantity }) => sum + quantity,
    0
  );
  const complete =
    testOrder === null ||
    (testOrder.life.length + testOrder.hand.length === slots &&
      [...testOrder.life, ...testOrder.hand].every(Boolean));

  const save = () =>
    void run(async () => {
      await apiPatch(
        `/api/decks/${deck.id}`,
        { testOrder },
        SaveDeckResponseSchema
      );
      router.refresh();
      toast.success("Test order saved");
      onClose();
    });

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
        className="border-border-strong flex flex-col overflow-hidden"
      >
        <DialogHeader>
          <DialogTitle className="font-display text-xl">Test Order</DialogTitle>
        </DialogHeader>
        {/* Full width, so its scroll box doesn't clip the focus rings. */}
        <DialogBody className="-mx-6 min-h-0 px-6">
          <TestOrderEditor
            leader={leader}
            cards={cards}
            testOrder={testOrder}
            onChangeTestOrder={setTestOrder}
          />
        </DialogBody>
        {error && (
          <DialogError>Couldn&apos;t save the test order. {error}</DialogError>
        )}
        <DialogFooter>
          <Button
            size="md"
            elevation="flat"
            disabled={pending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            variant="gold"
            size="md"
            elevation="flat"
            disabled={pending || !complete || mainDeckSize < slots}
            onClick={save}
          >
            {pending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ deck, onClose, onCloseAutoFocus }: DeckDialogProps) {
  const router = useRouter();
  const { pending, error, run } = useDeckRequest();

  return (
    <AlertDialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <AlertDialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        className="border-border-strong"
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-xl break-words">
            Delete &ldquo;{deck.name}&rdquo;?
          </AlertDialogTitle>
          <AlertDialogDescription>
            This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <DialogError>Couldn&apos;t delete this deck. {error}</DialogError>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel size="md" disabled={pending}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            size="md"
            disabled={pending}
            onClick={(event) => {
              // It would close at once, before there is an answer to show.
              event.preventDefault();
              void run(async () => {
                await apiDelete(`/api/decks/${deck.id}`);
                toast.success("Deck deleted");
                // Replace: Back must not lead to a deck that is gone.
                router.replace("/decks");
                router.refresh();
              });
            }}
          >
            {pending ? "Deleting…" : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
