"use client";

import { startTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { reportError } from "@/lib/error-reporting";
import { DeckRouteMessage } from "./deck-route-frame";

/** A deck page that failed to load, with a retry that asks the server again. */
export function DeckRouteError({
  title,
  boundary,
  error,
  reset,
}: {
  title: string;
  boundary: string;
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();

  useEffect(() => {
    reportError(error, { source: "app.boundary", tags: { boundary } });
  }, [error, boundary]);

  return (
    <DeckRouteMessage
      title={title}
      description="Check your connection, then try again."
    >
      <Button
        size="md"
        onClick={() =>
          startTransition(() => {
            router.refresh();
            reset();
          })
        }
      >
        Try again
      </Button>
    </DeckRouteMessage>
  );
}
