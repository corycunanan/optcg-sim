"use client";

import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { setShowBanned, useShowBanned } from "@/hooks/use-show-banned";

/** The visitor's own settings, opened from the account menu and kept in this
 *  browser (docs/design/CARDS-AND-DECKS-SPEC.md §4.6). */
export function SettingsDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <BannedCardsSetting />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function BannedCardsSetting() {
  const showBanned = useShowBanned();
  const id = useId();

  return (
    <div className="flex items-start gap-3">
      <Checkbox
        id={id}
        checked={showBanned}
        onCheckedChange={(checked) => setShowBanned(checked === true)}
        aria-describedby={`${id}-help`}
        className="mt-1"
      />
      <div className="flex flex-col gap-1">
        <label
          htmlFor={id}
          className="text-content-primary cursor-pointer text-sm font-semibold"
        >
          Show banned cards
        </label>
        <p id={`${id}-help`} className="text-content-secondary text-sm">
          Find them in card search and add them to decks. A deck with banned
          cards is marked Not legal and can&apos;t be used in a game.
        </p>
      </div>
    </div>
  );
}
