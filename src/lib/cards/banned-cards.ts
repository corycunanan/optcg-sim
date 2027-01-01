/**
 * The "Show banned cards" setting (docs/design/CARDS-AND-DECKS-SPEC.md §4.6).
 * Off unless the visitor turns it on. Kept in a cookie, so the server's first
 * page of cards already follows it.
 */
export const SHOW_BANNED_COOKIE = "optcg-show-banned";
export const SHOW_BANNED_VALUE = "1";

/** Asks the card pool, Leader and filter-count routes for banned cards too. In
 *  the address rather than read from the cookie, because answers are cached. */
export const SHOW_BANNED_PARAM = "showBanned";

/** `GET /api/cards`'s `ban` filter for everything a deck may hold. */
export const NOT_BANNED_FILTER = "LEGAL,RESTRICTED";

export function readShowBanned(cookies: {
  get: (name: string) => { value: string } | undefined;
}): boolean {
  return cookies.get(SHOW_BANNED_COOKIE)?.value === SHOW_BANNED_VALUE;
}

export function asksForBanned(params: Pick<URLSearchParams, "get">): boolean {
  return params.get(SHOW_BANNED_PARAM) === SHOW_BANNED_VALUE;
}
