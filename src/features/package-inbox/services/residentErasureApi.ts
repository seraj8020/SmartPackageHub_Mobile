import { API, apiFetch, authHeaders } from "@/shared/services/apiClient";

export interface ResidentErasureRequest {
  alreadyExists: boolean;
  id: string;
  status: string;
  societyApprovalRequired: boolean;
  exemptionReason?: string | null;
  requestedAtUtc: string;
  retentionStartedAtUtc?: string | null;
  retentionEndsAtUtc?: string | null;
  decisionReason?: string | null;
  slaPausedAtUtc?: string | null;
  slaResumedAtUtc?: string | null;
  completedAtUtc?: string | null;
  supportTicket?: {
    id: string;
    referenceCode: string;
    subject: string;
    category: string;
    urgency: string;
    message: string;
    status: string;
    requestedAtUtc: string;
  } | null;
}

async function ensureOk(response: Response): Promise<Response> {
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as {
      message?: string;
      Message?: string;
      detail?: string;
      title?: string;
    };
    const serverMessage = body.message ?? body.Message ?? body.detail ?? body.title;
    if (response.status === 404) {
      throw new Error(
        serverMessage ?? `This API server does not have the erasure request endpoint yet (${API}). Update or restart the SmartPackageHub API, then try again.`,
      );
    }
    throw new Error(serverMessage ?? `Erasure request failed with HTTP ${response.status} at ${API}.`);
  }
  return response;
}

async function fetchErasure(input: string, init: RequestInit): Promise<Response> {
  try {
    return await apiFetch(input, init);
  } catch (cause) {
    if (cause instanceof TypeError) {
      throw new Error(`Cannot reach the SPH API at ${API}. Check that the API is running and that this phone can reach the configured host.`);
    }
    throw cause;
  }
}

export async function submitErasureRequest(input: {
  subject: string;
  urgency: string;
  message: string;
}): Promise<ResidentErasureRequest> {
  const response = await ensureOk(await fetchErasure(`${API}/data-erasure/requests`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({ confirmed: true, ...input }),
  }));
  return response.json() as Promise<ResidentErasureRequest>;
}
