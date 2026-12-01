/** The outside system of a project whose key the front desk asked the customer for. */
export interface SecretTarget {
  readonly project: string;
  readonly name: string;
}

/**
 * The front desk asks for a key with a link `#ss-secret/<project>/<name>` in its reply: a fragment,
 * so chat text keeps it, and nothing a browser would follow anywhere.
 */
export function secretLinkTarget(href: string | null): SecretTarget | null {
  const match = /^#ss-secret\/([A-Za-z0-9][A-Za-z0-9._-]{0,99})\/([a-z][a-z0-9-]{0,30})$/.exec(
    href ?? "",
  );
  return match ? { project: match[1]!, name: match[2]! } : null;
}

type Listener = (target: SecretTarget) => void;
const listeners = new Set<Listener>();

/** Opens the key dialog, wherever it is mounted. */
export function requestSecret(target: SecretTarget): void {
  for (const listener of listeners) listener(target);
}

export function onSecretRequest(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
