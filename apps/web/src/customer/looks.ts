// What every screen of both faces is built from, so a button or a list is the same one everywhere.

const BUTTON =
  "flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:cursor-default";
const BUTTON_LOOK = {
  /** The one thing to do next. Ink on ink would not show, so its ring is white, a line in from the edge. */
  ink: "bg-primary text-primary-foreground focus-visible:ring-primary-foreground focus-visible:ring-offset-1 focus-visible:ring-offset-primary disabled:bg-(--customer-fill-2) disabled:text-(--placeholder)",
  /** Something else that can be done. */
  lined:
    "bg-card shadow-(--customer-shadow-card) hover:bg-muted focus-visible:ring-ring disabled:opacity-50",
  /** A way out, or one of several in a row. */
  bare: "text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring disabled:opacity-50",
};
const BUTTON_SIZE = { regular: "h-8 px-3.5", small: "h-7 px-3 text-(length:--customer-note)" };

export function button(
  look: keyof typeof BUTTON_LOOK,
  size: keyof typeof BUTTON_SIZE = "regular",
): string {
  return `${BUTTON} ${BUTTON_SIZE[size]} ${BUTTON_LOOK[look]}`;
}

/** Where something is typed: fill, no line, and the ring only while it has the keyboard. */
export const FIELD =
  "h-9 min-w-0 rounded-lg bg-muted px-3 outline-none placeholder:text-(--placeholder) focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

/** A thing that lies on the paper with a line round it. */
export const CARD = "rounded-xl bg-card shadow-(--customer-shadow-card)";

/** Rows on the paper between two thin lines, parted by the same line. */
export const LIST = "flex flex-col divide-y divide-border border-y border-border";

/** Where a list has nothing in it yet. */
export const EMPTY =
  "rounded-lg border border-dashed border-border px-4 py-8 text-center text-muted-foreground";

/** A page of its own (the projects, the team, what needs you): one scrolling column. */
export const PAGE =
  "flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto scrollbar-gutter-both px-10 pt-9 pb-10";
export const PAGE_TITLE = "text-2xl font-semibold";

/** A section's "all of them" link. */
export const MORE = "text-(length:--customer-note) text-muted-foreground hover:text-foreground";

// Ink is the colour of the words around it, so a link says it is one with a line under it.
export const LINK =
  "cursor-pointer underline decoration-foreground/30 underline-offset-3 hover:decoration-foreground/70";

/** A small flat label beside a project's name: it is one to look at. */
export const VIEW_ONLY_LABEL =
  "shrink-0 rounded-full border border-border px-2 py-px text-xs text-muted-foreground";
