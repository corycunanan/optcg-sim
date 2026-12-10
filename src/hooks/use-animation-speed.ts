"use client";

import {
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { SessionContext } from "next-auth/react";
import { toast } from "sonner";
import { apiPut, ApiError } from "@/lib/api-client";
import {
  getAnimationSpeed,
  resolveAnimationSpeed,
  setAnimationSpeed,
  subscribeAnimationSpeed,
  type AnimationSpeed,
} from "@/lib/animation-speed";
import { AnimationSpeedResponseSchema } from "@/lib/validators/user";

/**
 * The player's game animation speed (OPT-1126). The saved value arrives with
 * the session; a choice applies at once (the next animation to start uses
 * it) and is saved to the player's profile, so it follows them to other
 * devices. Signed out (the sandbox), a choice applies for this page only.
 */
export function useAnimationSpeed(): {
  speed: AnimationSpeed;
  choose: (speed: AnimationSpeed) => void;
} {
  // Read the context directly: views outside a SessionProvider (tests,
  // embedded previews) play at the default speed instead of throwing.
  const sessionValue = useContext(SessionContext);
  const session = sessionValue?.data ?? null;
  const status = sessionValue?.status ?? "unauthenticated";
  const saved =
    status === "authenticated"
      ? resolveAnimationSpeed(session?.user.animationSpeed)
      : null;
  // A choice made here wins over the session until the session catches up.
  const [chosen, setChosen] = useState<AnimationSpeed | null>(null);
  const effective = chosen ?? saved;

  useEffect(() => {
    if (effective !== null) setAnimationSpeed(effective);
  }, [effective]);

  const speed = useSyncExternalStore(
    subscribeAnimationSpeed,
    getAnimationSpeed,
    getAnimationSpeed
  );

  const choose = useCallback(
    (next: AnimationSpeed) => {
      const previous = getAnimationSpeed();
      setChosen(next);
      setAnimationSpeed(next);
      if (status !== "authenticated") return;
      apiPut(
        "/api/user/animation-speed",
        { animationSpeed: next },
        AnimationSpeedResponseSchema
      ).catch((error: unknown) => {
        setChosen(previous);
        setAnimationSpeed(previous);
        toast.error(
          error instanceof ApiError
            ? error.message
            : "Could not save the animation speed."
        );
      });
    },
    [status]
  );

  return { speed, choose };
}
