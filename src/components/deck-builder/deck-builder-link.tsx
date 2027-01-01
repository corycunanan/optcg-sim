"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import { openDeckBuilder } from "@/lib/deck-builder/builder-address";

/**
 * A link that opens the deck builder over the current page. Opened in a new
 * tab it is an ordinary link to the same address.
 */
export function DeckBuilderLink({
  href,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Link>, "href"> & {
  /** From `newDeckAddress` or `editDeckAddress`. */
  href: string;
}) {
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onClick={(event) => {
        onClick?.(event);
        const opensElsewhere =
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
        if (event.defaultPrevented || opensElsewhere) return;
        event.preventDefault();
        openDeckBuilder(href);
      }}
    />
  );
}
