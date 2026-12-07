let pending: string | null = null;

/** A message begun elsewhere, for the conversation that opens next to put in its message box. */
export function setPendingDraft(text: string): void {
  pending = text;
}

/** The message begun elsewhere, once: whoever takes it leaves nothing for the next conversation. */
export function takePendingDraft(): string | null {
  const text = pending;
  pending = null;
  return text;
}
