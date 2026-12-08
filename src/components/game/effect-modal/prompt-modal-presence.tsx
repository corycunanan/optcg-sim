"use client";

import React from "react";
import {
  AnimatePresence,
  motion,
  useIsPresent,
  useReducedMotion,
} from "motion/react";
import { promptModalMotion } from "@/lib/motion";

interface PromptModalPresenceProps {
  /** One key per prompt, not per content change: a new key plays the exit
   * of the old modal and the enter of the new one, the same key keeps the
   * open modal still while its content changes (OPT-1127). Null closes. */
  modalKey: string | null;
  children: React.ReactNode;
}

/**
 * Enter and exit motion for the top-center prompt modal (OPT-1127, the
 * prototype's `.modal` / `.modal.on`): it fades in over 200ms and drops
 * 14px into place over 240ms, and leaves the same way in reverse. Reduced
 * motion keeps a plain 150ms fade.
 *
 * Every modal is absolutely placed and centered on the anchor, so an
 * exiting modal and the next prompt's modal share the slot while they
 * cross. The exiting one is inert, so it neither takes clicks nor keeps
 * focus.
 */
export function PromptModalPresence({
  modalKey,
  children,
}: PromptModalPresenceProps) {
  const reducedMotion = !!useReducedMotion();
  const preset = reducedMotion
    ? promptModalMotion.reduced
    : promptModalMotion.standard;
  return (
    <AnimatePresence initial={false}>
      {modalKey !== null && (
        <motion.div
          key={modalKey}
          className="absolute left-0 top-0"
          style={{ x: "-50%" }}
          initial={preset.initial}
          animate={preset.animate}
          exit={preset.exit}
          transition={preset.transition}
          data-testid="prompt-modal-presence"
        >
          <PresenceInert>{children}</PresenceInert>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Marks a leaving modal inert while it plays its exit. */
function PresenceInert({ children }: { children: React.ReactNode }) {
  const present = useIsPresent();
  return (
    <div
      inert={!present}
      className={present ? undefined : "pointer-events-none"}
    >
      {children}
    </div>
  );
}
