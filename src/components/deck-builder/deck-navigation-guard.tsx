"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type Dispatch,
  type MouseEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  deserializeDeckBuilderState,
  serializeDeckBuilderState,
  type DeckBuilderAction,
  type DeckBuilderState,
} from "@/lib/deck-builder/state";

interface DirtyDeckEditor {
  isDirty: boolean;
  name: string;
  clearSnapshot: () => void;
  snapshotDirtyState: () => void;
  saving?: DeckSaving;
}

/** Lets the unsaved-changes prompt save the deck instead of only leaving it. */
interface DeckSaving {
  canSave: boolean;
  /** Whether the deck was saved. */
  save: () => Promise<boolean>;
}

interface DeckNavigationDestination {
  key: string;
  url: string;
}

interface DeckNavigateEvent extends Event {
  canIntercept: boolean;
  destination: DeckNavigationDestination;
  navigationType: "push" | "reload" | "replace" | "traverse";
}

interface DeckNavigation extends EventTarget {
  traverseTo: (key: string) => {
    committed: Promise<unknown>;
    finished: Promise<unknown>;
  };
}

interface DeckNavigationGuardContextValue {
  requestNavigation: (href: string) => boolean;
  requestLeave: (proceed: () => void) => boolean;
  /** Leaves without asking; unsaved changes are dropped for good. */
  discardAndLeave: (proceed: () => void) => void;
  requestSnapshotRecovery: (recovery: SnapshotRecoveryChoice) => void;
  setEditorState: (editor: DirtyDeckEditor | null) => void;
}

interface SnapshotRecoveryChoice {
  name: string;
  keepNewerSavedVersion: () => void;
  restoreUnsavedChanges: () => void;
}

const DeckNavigationGuardContext =
  createContext<DeckNavigationGuardContextValue | null>(null);

const DECK_SNAPSHOT_PREFIX = "optcg:deck-builder:snapshot:";

export function deckSnapshotStorageKey(deckId: string | null) {
  return `${DECK_SNAPSHOT_PREFIX}${deckId ?? "new"}`;
}

export function useDeckNavigationGuard() {
  const context = useContext(DeckNavigationGuardContext);
  if (!context) {
    throw new Error(
      "useDeckNavigationGuard must be used within DeckNavigationGuardProvider"
    );
  }
  return context;
}

export function DeckNavigationGuardProvider({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const [editor, setEditorState] = useState<DirtyDeckEditor | null>(null);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const [pendingSnapshotRecovery, setPendingSnapshotRecovery] =
    useState<SnapshotRecoveryChoice | null>(null);
  const [isSavingToLeave, setIsSavingToLeave] = useState(false);
  const allowedTraversalKey = useRef<string | null>(null);
  /** Leaving was already decided, so the next Back doesn't ask again. */
  const isLeaving = useRef(false);

  const registerEditor = useCallback((next: DirtyDeckEditor | null) => {
    if (!next) isLeaving.current = false;
    setEditorState(next);
  }, []);

  const requestSnapshotRecovery = useCallback(
    (recovery: SnapshotRecoveryChoice) => {
      setPendingSnapshotRecovery(recovery);
    },
    []
  );

  const requestLeave = useCallback(
    (proceed: () => void) => {
      if (!editor?.isDirty) return false;
      setPendingLeave(() => proceed);
      return true;
    },
    [editor]
  );

  const discardAndLeave = useCallback(
    (proceed: () => void) => {
      editor?.clearSnapshot();
      isLeaving.current = true;
      proceed();
    },
    [editor]
  );

  const requestNavigation = useCallback(
    (href: string) => {
      return requestLeave(() => router.push(href));
    },
    [requestLeave, router]
  );

  useEffect(() => {
    if (!editor?.isDirty || !("navigation" in window)) return;

    const navigation = window.navigation as unknown as DeckNavigation;
    const handleNavigate = (event: Event) => {
      const navigateEvent = event as DeckNavigateEvent;
      if (navigateEvent.navigationType !== "traverse") {
        return;
      }
      if (isLeaving.current) {
        isLeaving.current = false;
        return;
      }

      if (!navigateEvent.cancelable || !navigateEvent.canIntercept) {
        // The HTML anti-history-trapping rule makes an immediate second Back
        // non-cancelable. The platform must navigate, so preserve the dirty
        // deck for restoration and release the now-obsolete guard cleanly.
        editor.snapshotDirtyState();
        setPendingLeave(null);
        allowedTraversalKey.current = null;
        navigation.removeEventListener("navigate", handleNavigate);
        setEditorState(null);
        return;
      }

      if (
        new URL(navigateEvent.destination.url).origin !== window.location.origin
      ) {
        return;
      }

      const destinationKey = navigateEvent.destination.key;
      if (allowedTraversalKey.current === destinationKey) {
        allowedTraversalKey.current = null;
        return;
      }

      const blocked = requestLeave(() => {
        allowedTraversalKey.current = destinationKey;
        let traversal;
        try {
          traversal = navigation.traverseTo(destinationKey);
        } catch {
          allowedTraversalKey.current = null;
          toast.error(
            "Couldn't complete navigation. You're still on this deck."
          );
          return;
        }

        void Promise.allSettled([traversal.committed, traversal.finished]).then(
          (results) => {
            if (results.some((result) => result.status === "rejected")) {
              toast.error(
                "Couldn't complete navigation. You're still on this deck."
              );
            }
            if (allowedTraversalKey.current === destinationKey) {
              allowedTraversalKey.current = null;
            }
          }
        );
      });

      if (blocked) navigateEvent.preventDefault();
    };

    navigation.addEventListener("navigate", handleNavigate);
    return () => {
      allowedTraversalKey.current = null;
      navigation.removeEventListener("navigate", handleNavigate);
    };
  }, [editor, requestLeave]);

  const context = useMemo(
    () => ({
      requestLeave,
      requestNavigation,
      discardAndLeave,
      requestSnapshotRecovery,
      setEditorState: registerEditor,
    }),
    [
      discardAndLeave,
      registerEditor,
      requestLeave,
      requestNavigation,
      requestSnapshotRecovery,
    ]
  );

  const confirmLeave = () => {
    if (!pendingLeave) return;
    const proceed = pendingLeave;
    setPendingLeave(null);
    discardAndLeave(proceed);
  };

  const saveAndLeave = async () => {
    if (!pendingLeave || !editor?.saving) return;
    const proceed = pendingLeave;
    setIsSavingToLeave(true);
    const saved = await editor.saving.save();
    setIsSavingToLeave(false);
    setPendingLeave(null);
    if (saved) proceed();
  };

  return (
    <DeckNavigationGuardContext.Provider value={context}>
      {children}
      <AlertDialog
        open={pendingLeave !== null}
        onOpenChange={(open) => {
          if (!open && !isSavingToLeave) setPendingLeave(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unsaved Changes</AlertDialogTitle>
            <AlertDialogDescription>
              {editor?.saving ? (
                <>
                  &ldquo;{editor.name}&rdquo; has changes you haven&rsquo;t
                  saved.
                </>
              ) : (
                <>
                  &ldquo;{editor?.name}&rdquo; has unsaved changes. Leave anyway
                  and discard them?
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {editor?.saving ? (
            <AlertDialogFooter>
              <AlertDialogCancel autoFocus disabled={isSavingToLeave}>
                Keep editing
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={isSavingToLeave}
                onClick={confirmLeave}
              >
                Discard
              </AlertDialogAction>
              <AlertDialogAction
                variant="gold"
                disabled={!editor.saving.canSave || isSavingToLeave}
                onClick={(event) => {
                  // The prompt stays up until the save has worked or failed.
                  event.preventDefault();
                  void saveAndLeave();
                }}
              >
                {isSavingToLeave ? "Saving…" : "Save"}
              </AlertDialogAction>
            </AlertDialogFooter>
          ) : (
            <AlertDialogFooter>
              <AlertDialogCancel>Stay</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={confirmLeave}>
                Discard &amp; Leave
              </AlertDialogAction>
            </AlertDialogFooter>
          )}
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={pendingSnapshotRecovery !== null}
        onOpenChange={(open) => {
          if (!open) setPendingSnapshotRecovery(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Newer saved version exists</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{pendingSnapshotRecovery?.name}&rdquo; was saved elsewhere
              after these unsaved changes were captured. Choose which version to
              keep editing.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              autoFocus
              onClick={() => pendingSnapshotRecovery?.keepNewerSavedVersion()}
            >
              Keep newer saved version
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => pendingSnapshotRecovery?.restoreUnsavedChanges()}
            >
              Restore unsaved changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DeckNavigationGuardContext.Provider>
  );
}

interface DeckNavigationRecovery {
  deckId: string | null;
  dispatch: Dispatch<DeckBuilderAction>;
  state: DeckBuilderState;
  saving?: DeckSaving;
  /** Off when the editor starts from something else than the saved deck. */
  restoreSnapshot?: boolean;
}

export function useRegisterDeckNavigationGuard(
  isDirty: boolean,
  name: string,
  recovery?: DeckNavigationRecovery
) {
  const { requestSnapshotRecovery, setEditorState } = useDeckNavigationGuard();
  const deckId = recovery?.deckId ?? null;
  const dispatch = recovery?.dispatch;
  const state = recovery?.state;
  const canRestore = recovery?.restoreSnapshot ?? true;
  const canSave = recovery?.saving?.canSave ?? false;
  const save = recovery?.saving?.save;
  const storageKey = deckSnapshotStorageKey(deckId);
  const attemptedRestoreKey = useRef<string | null>(null);
  const wasDirty = useRef(isDirty);

  const clearSnapshot = useCallback(() => {
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
      // Storage can be unavailable in hardened/private browser contexts.
    }
  }, [storageKey]);

  const snapshotDirtyState = useCallback(() => {
    if (!state?.isDirty) return;
    try {
      window.sessionStorage.setItem(
        storageKey,
        serializeDeckBuilderState(state)
      );
    } catch {
      // Best effort only: the traversal cannot be canceled by platform rule.
    }
  }, [state, storageKey]);

  useEffect(() => {
    setEditorState({
      isDirty,
      name,
      clearSnapshot,
      snapshotDirtyState,
      saving: save && { canSave, save },
    });
  }, [
    canSave,
    clearSnapshot,
    isDirty,
    name,
    save,
    setEditorState,
    snapshotDirtyState,
  ]);

  useEffect(() => {
    if (
      !canRestore ||
      !state ||
      !dispatch ||
      attemptedRestoreKey.current === storageKey ||
      state.id !== deckId ||
      state.isDirty
    ) {
      return;
    }
    attemptedRestoreKey.current = storageKey;

    let serialized: string | null = null;
    try {
      serialized = window.sessionStorage.getItem(storageKey);
    } catch {
      return;
    }
    if (!serialized) return;

    const snapshot = deserializeDeckBuilderState(serialized);
    if (!snapshot || snapshot.id !== deckId) {
      clearSnapshot();
      return;
    }

    const baseline = state;
    const restoreSnapshot = () => {
      dispatch({ type: "RESTORE_SNAPSHOT", state: snapshot });
      toast.info("Restored unsaved changes", {
        action: {
          label: "Discard",
          onClick: () => {
            clearSnapshot();
            dispatch({
              type: "LOAD_DECK",
              state: {
                id: baseline.id,
                name: baseline.name,
                format: baseline.format,
                leader: baseline.leader,
                leaderArtUrl: baseline.leaderArtUrl,
                cards: baseline.cards,
                sleeveUrl: baseline.sleeveUrl,
                donArtUrl: baseline.donArtUrl,
                donBackUrl: baseline.donBackUrl,
                testOrder: baseline.testOrder,
                lastSavedAt: baseline.lastSavedAt,
              },
            });
          },
        },
      });
    };

    const snapshotSavedAt = snapshot.lastSavedAt?.getTime();
    const serverSavedAt = baseline.lastSavedAt?.getTime();
    if (
      deckId !== null &&
      serverSavedAt !== undefined &&
      snapshotSavedAt !== undefined &&
      serverSavedAt > snapshotSavedAt
    ) {
      requestSnapshotRecovery({
        name: baseline.name,
        keepNewerSavedVersion: clearSnapshot,
        restoreUnsavedChanges: restoreSnapshot,
      });
      return;
    }

    restoreSnapshot();
  }, [
    canRestore,
    clearSnapshot,
    deckId,
    dispatch,
    requestSnapshotRecovery,
    state,
    storageKey,
  ]);

  useEffect(() => {
    if (wasDirty.current && !isDirty) clearSnapshot();
    wasDirty.current = isDirty;
  }, [clearSnapshot, isDirty]);

  useEffect(
    () => () => {
      setEditorState(null);
    },
    [setEditorState]
  );

  return { snapshotDirtyState };
}

type DeckNavigationGuardLinkProps = Omit<
  ComponentProps<typeof Link>,
  "href"
> & {
  href: string;
};

export function DeckNavigationGuardLink({
  href,
  onClick,
  ...props
}: DeckNavigationGuardLinkProps) {
  const pathname = usePathname();
  const { requestNavigation } = useDeckNavigationGuard();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      pathname === href
    ) {
      return;
    }

    if (requestNavigation(href)) event.preventDefault();
  };

  return <Link href={href} onClick={handleClick} {...props} />;
}
