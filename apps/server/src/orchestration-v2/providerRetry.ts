import type { OrchestrationV2ProviderFailure } from "@t3tools/contracts";

/**
 * A failure another try of the same turn may not hit: a provider or connection hiccup. Running
 * out of usage waits for its reset elsewhere; refused permissions and invalid requests fail again.
 */
export const isRetriableProviderFailure = (
  failure: Pick<OrchestrationV2ProviderFailure, "class" | "retryable"> | null | undefined,
): boolean =>
  failure != null &&
  failure.retryable !== false &&
  (failure.class === "provider_error" ||
    failure.class === "transport_error" ||
    failure.class === "unknown");
