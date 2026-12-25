import { API, authHeaders } from "@/shared/services/apiClient";

/**
 * Daily collection reminder (pop-up). The API decides which packages are due for the
 * society's reminder time/timezone; the app only shows them and records the dismissal.
 *
 * Uses plain fetch (not apiFetch): a reminder failure must never sign the resident out
 * or interrupt other screens, so errors are logged and the pop-up is skipped.
 */

function logReminderFailure(action: string, cause: unknown): void {
  const detail = cause instanceof Error ? cause.message : String(cause);
  if (detail.includes("HTTP 404")) return;
  console.warn(`[overdueReminder] ${action} failed: ${detail}`);
}

function reminderUrl(residentId: string, path: string): string {
  return `${API}/residents/${encodeURIComponent(residentId)}/${path}`;
}

/** Package ids due in the current daily reminder; empty set when none or on failure. */
export async function loadDueOverdueReminderIds(residentId: string): Promise<Set<string>> {
  try {
    const response = await fetch(reminderUrl(residentId, "overdue-reminders"), {
      headers: await authHeaders(),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as { packageIds?: unknown };
    const ids = Array.isArray(body.packageIds)
      ? body.packageIds.filter((id): id is string => typeof id === "string")
      : [];
    return new Set(ids);
  } catch (cause) {
    logReminderFailure("Loading due reminders", cause);
    return new Set();
  }
}

/** Records that today's reminder was seen for these packages; failures are logged only. */
export async function dismissOverdueReminders(
  residentId: string,
  packageIds: string[],
): Promise<void> {
  for (let offset = 0; offset < packageIds.length; offset += 500) {
    try {
      const response = await fetch(reminderUrl(residentId, "overdue-reminder-dismissals"), {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({ packageIds: packageIds.slice(offset, offset + 500) }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (cause) {
      logReminderFailure("Saving reminder dismissal", cause);
      return;
    }
  }
}
