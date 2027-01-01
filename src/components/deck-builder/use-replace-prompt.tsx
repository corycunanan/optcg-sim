"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

/** Asks before a save replaces changes made to the deck somewhere else. */
export function useReplacePrompt() {
  const [deckName, setDeckName] = useState<string | null>(null);
  const answer = useRef<((replace: boolean) => void) | null>(null);

  const askToReplace = useCallback((name: string) => {
    setDeckName(name);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
    });
  }, []);
  const settle = useCallback((replace: boolean) => {
    answer.current?.(replace);
    answer.current = null;
    setDeckName(null);
  }, []);
  // A save must not wait for an answer that can no longer come.
  useEffect(() => () => answer.current?.(false), []);

  const replacePrompt = (
    <AlertDialog
      open={deckName !== null}
      onOpenChange={(open) => !open && settle(false)}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Newer saved version exists</AlertDialogTitle>
          <AlertDialogDescription>
            &ldquo;{deckName}&rdquo; was changed somewhere else after you opened
            it. Saving replaces those changes with yours.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel autoFocus>Keep editing</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => settle(true)}>
            Save anyway
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { askToReplace, replacePrompt };
}
