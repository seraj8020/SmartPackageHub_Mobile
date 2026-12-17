import { API, API_BASE_URL } from "@/config/env";
import { apiFetch, authHeaders } from "@/shared/services/apiClient";

export type ErasureRequest = {
  id: string;
  residentId: string;
  societyId: string;
  status: string;
  origin: string;
  requiresSocietyApproval: boolean;
  approvalReasonCode: string;
  approvalReasonSummary: string;
  slaPaused: boolean;
  requestedAtUtc: string;
  slaPausedAtUtc?: string;
  decisionNote?: string;
  completedAtUtc?: string;
};

function textOf(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" || typeof value === "boolean") return String(value);
  }
  return "";
}

function mapErasure(row: Record<string, unknown>): ErasureRequest {
  return {
    id: textOf(row, "id", "Id"),
    residentId: textOf(row, "residentId", "ResidentId"),
    societyId: textOf(row, "societyId", "SocietyId"),
    status: textOf(row, "status", "Status"),
    origin: textOf(row, "origin", "Origin"),
    requiresSocietyApproval:
      row.requiresSocietyApproval === true || row.RequiresSocietyApproval === true,
    approvalReasonCode: textOf(row, "approvalReasonCode", "ApprovalReasonCode"),
    approvalReasonSummary: textOf(row, "approvalReasonSummary", "ApprovalReasonSummary"),
    slaPaused: row.slaPaused === true || row.SlaPaused === true,
    requestedAtUtc: textOf(row, "requestedAtUtc", "RequestedAtUtc"),
    slaPausedAtUtc: textOf(row, "slaPausedAtUtc", "SlaPausedAtUtc") || undefined,
    decisionNote: textOf(row, "decisionNote", "DecisionNote") || undefined,
    completedAtUtc: textOf(row, "completedAtUtc", "CompletedAtUtc") || undefined,
  };
}

export async function getCurrentErasureRequest(
  residentId: string,
): Promise<ErasureRequest | null> {
  const response = await apiFetch(
    `${API}/residents/${encodeURIComponent(residentId)}/erasure-requests/current`,
    { headers: await authHeaders() },
  );
  if (response.status === 204) return null;
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      message?: string;
      Message?: string;
    };
    const detail = body.message ?? body.Message;
    if (response.status === 404) {
      throw new Error(
        detail ??
          `Erase API not found at ${API_BASE_URL}. Restart Metro with cache clear after switching API host.`,
      );
    }
    throw new Error(detail ?? `Unable to load erase status (${response.status}) at ${API_BASE_URL}.`);
  }
  return mapErasure((await response.json()) as Record<string, unknown>);
}

export async function createErasureRequest(
  residentId: string,
  confirmed: boolean,
): Promise<ErasureRequest> {
  const response = await apiFetch(
    `${API}/residents/${encodeURIComponent(residentId)}/erasure-requests`,
    {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ confirmed }),
    },
  );
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(
      textOf(body, "message", "Message") || "Unable to submit erase request.",
    );
  }
  const nested = (body.request ?? body.Request) as Record<string, unknown> | undefined;
  return mapErasure(nested ?? body);
}
