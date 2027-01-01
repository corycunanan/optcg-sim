/**
 * Cards across at each page width, matched by `useColumnCount`. The full layout
 * starts at 1200: that is what a 1280 window leaves beside the friends rail.
 */
export const CARD_GRID_CLASS =
  "grid grid-cols-2 gap-5 @min-[640px]/cards:grid-cols-3 @min-[1024px]/cards:grid-cols-4 @min-[1200px]/cards:grid-cols-5";
