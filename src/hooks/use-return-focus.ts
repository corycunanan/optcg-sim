"use client";

import { useCallback, useState } from "react";

/** What had the focus, and the dialog it was in, if any. */
function findOpener() {
  if (typeof document === "undefined") return null;
  const button = document.activeElement;
  if (!(button instanceof HTMLElement) || button === document.body) return null;
  return { button, dialog: button.closest<HTMLElement>("[role=dialog]") };
}

/**
 * For a dialog opened by state or address instead of a Radix trigger: gives its
 * `onCloseAutoFocus`, which returns the focus to whatever opened the dialog.
 * When that is gone, the focus stays in the dialog it was in. Call it in the
 * component that mounts together with the dialog.
 */
export function useReturnFocus() {
  const [opener] = useState(findOpener);
  return useCallback(
    (event: Event) => {
      event.preventDefault();
      const target = opener?.button.isConnected
        ? opener.button
        : opener?.dialog;
      target?.focus();
    },
    [opener]
  );
}
