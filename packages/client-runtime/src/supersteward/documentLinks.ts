/** Documents an assistant links to that the customer view opens itself, rather than a developer view. */
const DOCUMENT = /\.(md|markdown|txt|html?)$/i;

/**
 * The workspace path a link in an assistant's reply points to, when it is a document: an absolute
 * or workspace-relative path, or a `file:` URL, without any `#line` or `:line` part. Web links and anything
 * else are not documents.
 */
export function documentLinkPath(href: string | null): string | null {
  if (href === null || href === "" || /^(https?|mailto|tel|javascript|data):/i.test(href))
    return null;
  let path = href
    .replace(/^file:\/\//i, "")
    .split("#")[0]!
    .split("?")[0]!;
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  // A file link may name a line, as `path:12` or `path:12:3`.
  path = path.trim().replace(/:\d+(:\d+)?$/, "");
  return path !== "" && DOCUMENT.test(path) ? path : null;
}

/** The file name a path ends in. */
export function documentName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}
