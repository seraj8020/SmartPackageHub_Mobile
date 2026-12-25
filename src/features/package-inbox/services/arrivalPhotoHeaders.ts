import { authTokenHeader } from "@/shared/services/apiClient";
import {
  clearArrivalPhotoHeadersCache,
  getArrivalPhotoHeadersInFlight,
  getArrivalPhotoHeadersSync,
  setArrivalPhotoHeadersCache,
  setArrivalPhotoHeadersInFlight,
} from "@/shared/services/arrivalPhotoAuthCache";
import {
  residentArrivalPhotoProxyUrl,
  staffArrivalPhotoProxyUrl,
  type HubPackage,
} from "@/shared/services/packageApi";

export {
  clearArrivalPhotoHeadersCache,
  getArrivalPhotoHeadersSync,
} from "@/shared/services/arrivalPhotoAuthCache";

/** Resolve once per session — safe to call from every list screen. */
export async function ensureArrivalPhotoHeaders(): Promise<Record<string, string> | undefined> {
  const cached = getArrivalPhotoHeadersSync();
  if (cached) return cached;
  const pending = getArrivalPhotoHeadersInFlight();
  if (pending) return pending;

  const request = (async () => {
    try {
      const headers = await authTokenHeader();
      const value = Object.keys(headers).length > 0 ? headers : undefined;
      setArrivalPhotoHeadersCache(value);
      return value;
    } catch {
      return undefined;
    } finally {
      setArrivalPhotoHeadersInFlight(null);
    }
  })();

  setArrivalPhotoHeadersInFlight(request);
  return request;
}

export function staffArrivalThumbUrl(
  pkg: Pick<HubPackage, "id" | "hasArrivalPhoto" | "arrivalPhotoUrl">,
): string | undefined {
  if (pkg.arrivalPhotoUrl) return pkg.arrivalPhotoUrl;
  if (pkg.hasArrivalPhoto && pkg.id) return staffArrivalPhotoProxyUrl(pkg.id);
  return undefined;
}

export function residentArrivalThumbUrl(
  pkg: Pick<HubPackage, "id" | "hasArrivalPhoto" | "arrivalPhotoUrl">,
  residentId: string,
): string | undefined {
  if (pkg.arrivalPhotoUrl) return pkg.arrivalPhotoUrl;
  if (pkg.hasArrivalPhoto && residentId && pkg.id) {
    return residentArrivalPhotoProxyUrl(residentId, pkg.id);
  }
  return undefined;
}

/** Warm HTTP cache for the first visible thumbs so Image often paints with package text. */
export async function prefetchArrivalThumbs(
  urls: Array<string | undefined>,
  headers?: Record<string, string>,
  limit = 8,
): Promise<void> {
  const slice = urls.filter((url): url is string => Boolean(url)).slice(0, limit);
  await Promise.all(
    slice.map(async (url) => {
      try {
        const response = await fetch(url, { headers, method: "GET" });
        // Consume body so the response can land in the platform HTTP cache.
        await response.arrayBuffer();
      } catch {
        // Prefetch is best-effort — list still renders with on-demand Image load.
      }
    }),
  );
}

/**
 * Ensure auth headers + optionally prefetch thumbs, without blocking the UI longer than maxWaitMs.
 * Returns headers so the list can paint Image on the same commit as package rows.
 */
export async function warmArrivalThumbs(
  urls: Array<string | undefined>,
  options?: { limit?: number; maxWaitMs?: number },
): Promise<Record<string, string> | undefined> {
  const headers = await ensureArrivalPhotoHeaders();
  const maxWaitMs = options?.maxWaitMs ?? 400;
  await Promise.race([
    prefetchArrivalThumbs(urls, headers, options?.limit ?? 8),
    new Promise<void>((resolve) => setTimeout(resolve, maxWaitMs)),
  ]);
  return headers;
}
