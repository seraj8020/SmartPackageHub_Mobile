import { API, apiFetch, authHeaders } from "@/shared/services/apiClient";
import type {
  ShelfInventoryItem,
  ShelfPackage,
} from "@/features/shelf-management/models/shelfInventory.types";

function textOf(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value;
    if (typeof value === "number") return String(value);
  }
  return "";
}

function mapShelfPackage(pkg: Record<string, unknown>): ShelfPackage {
  return {
    id: textOf(pkg, "id", "Id"),
    residentName: textOf(pkg, "residentName", "ResidentName") || "Resident unavailable",
    packageNumber:
      textOf(pkg, "packageNumber", "PackageNumber", "pkgNumber", "PkgNumber") || "—",
    courier: textOf(pkg, "courier", "Courier") || "Courier",
    receivedAt: textOf(pkg, "receivedAt", "ReceivedAt"),
  };
}

export function mapShelfInventoryRow(row: Record<string, unknown>): ShelfInventoryItem {
  const packagesRaw = (row.packages ?? row.Packages) as Array<Record<string, unknown>> | undefined;
  return {
    id: textOf(row, "id", "Id"),
    code: textOf(row, "code", "Code"),
    towerOrWing: textOf(row, "towerOrWing", "TowerOrWing") || undefined,
    zone: textOf(row, "zone", "Zone") || undefined,
    capacity: Number(row.capacity ?? row.Capacity) || 0,
    packageCount: Number(row.packageCount ?? row.PackageCount) || 0,
    isFull: row.isFull === true || row.IsFull === true,
    isColdStorage: row.isColdStorage === true || row.IsColdStorage === true,
    isReturnShelf: row.isReturnShelf === true || row.IsReturnShelf === true,
    packages: (packagesRaw ?? []).map(mapShelfPackage),
  };
}

const INVENTORY_CACHE_TTL_MS = 20_000;
const inventoryCache = new Map<string, { at: number; value: ShelfInventoryItem[] }>();
const inventoryInFlight = new Map<string, Promise<ShelfInventoryItem[]>>();

/** Drop cached inventory after assign / intake so the next screen sees fresh occupancy. */
export function clearShelfInventoryCache(societyId?: string): void {
  if (societyId) {
    inventoryCache.delete(societyId);
    inventoryInFlight.delete(societyId);
    return;
  }
  inventoryCache.clear();
  inventoryInFlight.clear();
}

export async function fetchShelfInventory(
  societyId: string,
  options?: { force?: boolean },
): Promise<ShelfInventoryItem[]> {
  const force = options?.force === true;
  const now = Date.now();
  if (!force) {
    const cached = inventoryCache.get(societyId);
    if (cached && now - cached.at < INVENTORY_CACHE_TTL_MS) return cached.value;
    const pending = inventoryInFlight.get(societyId);
    if (pending) return pending;
  }

  const request = (async () => {
    const response = await apiFetch(
      `${API}/societies/${encodeURIComponent(societyId)}/shelf-inventory`,
      { headers: await authHeaders() },
    );
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
        Message?: string;
        title?: string;
        detail?: string;
      };
      throw new Error(
        body.message ??
          body.Message ??
          body.detail ??
          body.title ??
          `Unable to load shelf inventory (${response.status})`,
      );
    }
    const payload = await response.json();
    const rows = Array.isArray(payload)
      ? (payload as Array<Record<string, unknown>>)
      : [];
    const value = rows.map(mapShelfInventoryRow);
    inventoryCache.set(societyId, { at: Date.now(), value });
    return value;
  })();

  inventoryInFlight.set(societyId, request);
  try {
    return await request;
  } finally {
    inventoryInFlight.delete(societyId);
  }
}
