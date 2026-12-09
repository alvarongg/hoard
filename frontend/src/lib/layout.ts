/**
 * Shared layout tokens so equivalent elements share size and alignment.
 *
 * Grids use `items-stretch` rows (every card in a row is as tall as the
 * tallest); cards are `flex-col` with the action footer pinned at the bottom.
 */

/** Rem height of a 2-line card title (leading-6 x 2). */
export const CARD_TITLE_MIN_HEIGHT = "min-h-[3rem]";

const GRID_BASE = "grid grid-flow-row items-stretch gap-4 grid-cols-1";

/** Entity cards (collections, wishlist). 16:9 gets up to 4 columns. */
export const CARD_GRID = `${GRID_BASE} sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4`;

/** Denser item cards with a cover (own items and wishlist entries). */
export const ITEM_CARD_GRID = `${GRID_BASE} sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5`;

/**
 * Horizontal cards (cover left, body right): own item hits and wishlist
 * entries of a collection. Auto-fill with one min width keeps both grids on
 * the same column width even when one sits beside a filter sidebar.
 */
export const HORIZONTAL_CARD_GRID =
  "grid grid-flow-row items-stretch gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))]";

/** Surface of a horizontal card (own and wishlist share size and padding). */
export const HORIZONTAL_CARD =
  "relative flex h-full min-h-[10rem] min-w-0 gap-3 rounded-lg border p-3";
export const HORIZONTAL_CARD_OWNED = `${HORIZONTAL_CARD} border-border bg-surface`;
export const HORIZONTAL_CARD_WISHLIST = `${HORIZONTAL_CARD} border-border-strong bg-surface-strong text-content`;

/** Photo-only result grids (catalog search). */
export const PHOTO_GRID =
  "grid grid-flow-row items-stretch gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8";

/** Card surface: full-height flex column. */
export const CARD_SHELL =
  "flex h-full min-w-0 flex-col rounded-lg border p-4 shadow-sm";
export const CARD_SHELL_OWNED = `${CARD_SHELL} border-border bg-surface`;
export const CARD_SHELL_WISHLIST = `${CARD_SHELL} border-border-strong bg-surface-strong text-content`;

/** Title clamped to two lines, reserving the space so rows align. */
export const CARD_TITLE = `line-clamp-2 break-words text-base font-semibold leading-6 text-content ${CARD_TITLE_MIN_HEIGHT}`;

/** Fixed-height block for price/state so cards line up. */
export const CARD_PRICE_BLOCK = "min-h-[3.5rem]";

/** Action footer pinned to the bottom of the card. */
export const CARD_FOOTER = "mt-auto flex flex-wrap items-center gap-2 pt-3";

const ACTION_BASE =
  "inline-flex h-11 items-center justify-center rounded-md px-4 text-base font-medium sm:h-9 sm:px-3 sm:text-sm focus:outline-none focus:ring-2 focus:ring-offset-2";
/** Same-size action buttons across cards. */
export const CARD_ACTION = {
  neutral: `${ACTION_BASE} bg-surface-strong text-content hover:bg-surface-strong focus:ring-accent`,
  primary: `${ACTION_BASE} bg-accent text-white hover:bg-accent-hover focus:ring-accent`,
  danger: `${ACTION_BASE} bg-danger text-white hover:bg-danger-hover focus:ring-danger`,
} as const;

/** Hash of the wishlist section inside the collection page. */
export const COLLECTION_WISHLIST_HASH = "collection-wishlist";
