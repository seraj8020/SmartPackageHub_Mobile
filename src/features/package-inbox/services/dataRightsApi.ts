import { API, API_BASE_URL } from "@/config/env";
import { apiFetch, authHeaders } from "@/shared/services/apiClient";

export type DataRightsRequestType = "Access" | "Correction" | "Erasure";

export type DataRightsRequest = {
  id: string;
  residentId: string;
  societyId: string;
  requestType: string;
  status: string;
  detail?: string;
  requestedAtUtc: string;
  receivedAtUtc?: string;
  acknowledgeDueAtUtc?: string;
  acknowledgedAtUtc?: string;
  startedAtUtc?: string;
  completedAtUtc?: string;
  slaDueAtUtc: string;
  dueByUtc?: string;
  slaPaused: boolean;
  slaRemainingMinutes: number;
  decisionNote?: string;
  outcome?: string;
  acknowledgementOverdue?: boolean;
  fulfilmentOverdue?: boolean;
  overdue?: boolean;
  acknowledgeTarget?: string;
  fulfilTarget?: string;
  accessExportJson?: string;
};

function textOf(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" || typeof value === "boolean") return String(value);
  }
  return "";
}

function mapRequest(row: Record<string, unknown>): DataRightsRequest {
  return {
    id: textOf(row, "id", "Id"),
    residentId: textOf(row, "residentId", "ResidentId"),
    societyId: textOf(row, "societyId", "SocietyId"),
    requestType: textOf(row, "requestType", "RequestType"),
    status: textOf(row, "status", "Status"),
    detail: textOf(row, "detail", "Detail") || undefined,
    requestedAtUtc: textOf(row, "requestedAtUtc", "RequestedAtUtc", "receivedAtUtc", "ReceivedAtUtc"),
    receivedAtUtc: textOf(row, "receivedAtUtc", "ReceivedAtUtc") || undefined,
    acknowledgeDueAtUtc: textOf(row, "acknowledgeDueAtUtc", "AcknowledgeDueAtUtc") || undefined,
    acknowledgedAtUtc: textOf(row, "acknowledgedAtUtc", "AcknowledgedAtUtc") || undefined,
    startedAtUtc: textOf(row, "startedAtUtc", "StartedAtUtc") || undefined,
    completedAtUtc: textOf(row, "completedAtUtc", "CompletedAtUtc") || undefined,
    slaDueAtUtc: textOf(row, "slaDueAtUtc", "SlaDueAtUtc", "dueByUtc", "DueByUtc"),
    dueByUtc: textOf(row, "dueByUtc", "DueByUtc") || undefined,
    slaPaused: row.slaPaused === true || row.SlaPaused === true,
    slaRemainingMinutes: Number(row.slaRemainingMinutes ?? row.SlaRemainingMinutes ?? 0),
    decisionNote: textOf(row, "decisionNote", "DecisionNote") || undefined,
    outcome: textOf(row, "outcome", "Outcome") || undefined,
    acknowledgementOverdue: row.acknowledgementOverdue === true || row.AcknowledgementOverdue === true,
    fulfilmentOverdue: row.fulfilmentOverdue === true || row.FulfilmentOverdue === true,
    overdue: row.overdue === true || row.Overdue === true,
    acknowledgeTarget: textOf(row, "acknowledgeTarget", "AcknowledgeTarget") || undefined,
    fulfilTarget: textOf(row, "fulfilTarget", "FulfilTarget") || undefined,
    accessExportJson: textOf(row, "accessExportJson", "AccessExportJson") || undefined,
  };
}

async function readError(response: Response, fallback: string): Promise<Error> {
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const detail = textOf(body, "message", "Message");
  if (response.status === 404) {
    return new Error(
      detail ||
        `Data rights API not found at ${API_BASE_URL}. Restart Metro after switching API host.`,
    );
  }
  return new Error(detail || `${fallback} (${response.status})`);
}

export async function listMyDataRightsRequests(
  residentId: string,
): Promise<DataRightsRequest[]> {
  const response = await apiFetch(
    `${API}/residents/${encodeURIComponent(residentId)}/data-rights-requests`,
    { headers: await authHeaders() },
  );
  if (!response.ok) throw await readError(response, "Unable to load data-rights requests");
  const rows = (await response.json()) as Array<Record<string, unknown>>;
  return Array.isArray(rows)
    ? rows
        .map(mapRequest)
        .filter((r) => r.requestType === "Access" || r.requestType === "Correction" || r.requestType === "Erasure")
    : [];
}

export async function createDataRightsRequest(
  residentId: string,
  payload: {
    requestType: DataRightsRequestType;
    confirmed?: boolean;
    detail?: string;
    fullName?: string;
    phoneNumber?: string;
    towerWing?: string;
    flatNumber?: string;
  },
): Promise<DataRightsRequest> {
  const response = await apiFetch(
    `${API}/residents/${encodeURIComponent(residentId)}/data-rights-requests`,
    {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify(payload),
    },
  );
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw await readError(response, "Unable to submit request");
  const nested = (body.request ?? body.Request) as Record<string, unknown> | undefined;
  return mapRequest(nested ?? body);
}

export async function applyMyCorrection(
  residentId: string,
  requestId: string,
  fields?: {
    fullName?: string;
    phoneNumber?: string;
    towerWing?: string;
    flatNumber?: string;
  },
): Promise<DataRightsRequest> {
  const response = await apiFetch(
    `${API}/residents/${encodeURIComponent(residentId)}/data-rights-requests/${encodeURIComponent(requestId)}/apply-correction`,
    {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify(fields ?? {}),
    },
  );
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw await readError(response, "Unable to apply correction");
  return mapRequest(body);
}
