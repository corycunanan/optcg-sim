import {
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
} from "@dnd-kit/core";

/**
 * Pointer-first collision detection for the scaled board (OPT-348).
 *
 * The board sits inside a CSS `zoom: boardScale` parent, and the dnd-kit
 * `<DragOverlay>` rect is measured against the inner card's layout box, not
 * its visually-scaled ghost. At small scales (~0.59 at the 1280×640 floor)
 * that mismatch desyncs the default `rectIntersection` enough that drops
 * the user clearly placed inside a droppable register as `over: null`.
 *
 * `pointerWithin` reads the live pointer in viewport pixels and is immune to
 * ancestor scaling; `rectIntersection` stays as the keyboard fallback
 * (no pointer coordinates).
 */
export const boardCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) return pointerCollisions;
  // A held attacker aims with the pointer (OPT-1173): the chevron arrow
  // snaps to a target only while the pointer is over it, and the drop
  // declares only that attack. The keyboard has no pointer and keeps the
  // rectangle fallback.
  if (
    args.pointerCoordinates &&
    (args.active.data?.current as { type?: unknown } | undefined)?.type ===
      "attacker"
  ) {
    return [];
  }
  return rectIntersection(args);
};
