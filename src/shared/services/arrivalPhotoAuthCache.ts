/**
 * Leaf module (no imports) for arrival-photo bearer headers.
 * Cleared from tokenStorage on sign-out / 401 so apiClient ↔ sessionExpiry stays acyclic.
 */

let cachedHeaders: Record<string, string> | undefined;
let headersInFlight: Promise<Record<string, string> | undefined> | null = null;

export function getArrivalPhotoHeadersSync(): Record<string, string> | undefined {
  return cachedHeaders;
}

export function setArrivalPhotoHeadersCache(
  headers: Record<string, string> | undefined,
): void {
  cachedHeaders = headers;
}

export function getArrivalPhotoHeadersInFlight(): Promise<
  Record<string, string> | undefined
> | null {
  return headersInFlight;
}

export function setArrivalPhotoHeadersInFlight(
  pending: Promise<Record<string, string> | undefined> | null,
): void {
  headersInFlight = pending;
}

export function clearArrivalPhotoHeadersCache(): void {
  cachedHeaders = undefined;
  headersInFlight = null;
}
