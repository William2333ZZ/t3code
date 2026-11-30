import type { MouseEvent } from "react";

import { documentLinkPath } from "@t3tools/client-runtime/supersteward/documentLinks";
import {
  requestSecret,
  secretLinkTarget,
} from "@t3tools/client-runtime/supersteward/secretRequest";

/**
 * Agent text links to files and threads, which open developer views. Web links pass; a link to a
 * document goes to `onDocument`, which shows it in the customer view; the rest do nothing.
 */
export function blockNonWebLinks(
  event: MouseEvent<HTMLElement>,
  onDocument?: (path: string) => void,
) {
  const target = event.target instanceof Element ? event.target : null;
  // A file the reply names is drawn as a chip that opens a developer menu; it carries its link.
  const chip =
    target?.closest<HTMLElement>("[data-slot='context-chip'][data-markdown-copy]") ?? null;
  if (chip !== null) {
    const path = documentLinkPath(chipLinkTarget(chip.dataset.markdownCopy ?? ""));
    event.preventDefault();
    event.stopPropagation();
    if (path !== null) onDocument?.(path);
    return;
  }
  const anchor = target?.closest("a") ?? null;
  const href = anchor?.getAttribute("href") ?? null;
  if (anchor === null || /^https?:\/\//i.test(href ?? "")) return;
  const secret = secretLinkTarget(href);
  if (secret !== null) {
    event.preventDefault();
    event.stopPropagation();
    requestSecret(secret);
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  const path = documentLinkPath(href);
  if (path !== null) onDocument?.(path);
}

/** The target of a chip's markdown link, `[name](target)`. */
export function chipLinkTarget(markdown: string): string | null {
  return /\]\((.+)\)\s*$/s.exec(markdown)?.[1] ?? null;
}
