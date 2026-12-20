import { API, authHeaders } from "@/shared/services/apiClient";

export interface ConsentNotice {
  noticeVersion: string;
  policyVersion: string;
  privacyPolicyUrl: string;
}

export interface ResidentConsentStatus {
  consentRequired: boolean;
  currentNoticeVersion: string;
  currentPolicyVersion: string;
  acceptedNoticeVersion?: string;
  acceptedPolicyVersion?: string;
  privacyPolicyUrl: string;
  coreServiceAccepted: boolean;
  marketingAccepted: boolean;
  analyticsAccepted: boolean;
  lastAction?: string;
}

export interface SaveResidentConsentPayload {
  coreService: boolean;
  marketing: boolean;
  analytics: boolean;
  noticeVersion: string;
  policyVersion: string;
  channel: "Mobile" | "Web";
}

function readString(body: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = body[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function readBool(body: Record<string, unknown>, ...keys: string[]): boolean {
  for (const key of keys) {
    const value = body[key];
    if (typeof value === "boolean") return value;
  }
  return false;
}

function readOptionalString(body: Record<string, unknown>, ...keys: string[]): string | undefined {
  const value = readString(body, ...keys);
  return value || undefined;
}

export async function fetchConsentNotice(): Promise<ConsentNotice> {
  const response = await fetch(`${API}/consent/notice`);
  if (!response.ok) {
    throw new Error("Unable to load the privacy notice.");
  }
  const body = (await response.json()) as Record<string, unknown>;
  return {
    noticeVersion: readString(body, "noticeVersion", "NoticeVersion"),
    policyVersion: readString(body, "policyVersion", "PolicyVersion"),
    privacyPolicyUrl: readString(body, "privacyPolicyUrl", "PrivacyPolicyUrl"),
  };
}

export async function fetchResidentConsentStatus(
  residentId: string,
): Promise<ResidentConsentStatus> {
  const response = await fetch(
    `${API}/residents/${encodeURIComponent(residentId)}/consent-status`,
    { headers: await authHeaders() },
  );
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      message?: string;
      Message?: string;
    };
    throw new Error(body.message ?? body.Message ?? "Unable to load consent status.");
  }
  const body = (await response.json()) as Record<string, unknown>;
  return {
    consentRequired: readBool(body, "consentRequired", "ConsentRequired"),
    currentNoticeVersion: readString(body, "currentNoticeVersion", "CurrentNoticeVersion"),
    currentPolicyVersion: readString(body, "currentPolicyVersion", "CurrentPolicyVersion"),
    acceptedNoticeVersion: readOptionalString(
      body,
      "acceptedNoticeVersion",
      "AcceptedNoticeVersion",
    ),
    acceptedPolicyVersion: readOptionalString(
      body,
      "acceptedPolicyVersion",
      "AcceptedPolicyVersion",
    ),
    privacyPolicyUrl: readString(body, "privacyPolicyUrl", "PrivacyPolicyUrl"),
    coreServiceAccepted: readBool(body, "coreServiceAccepted", "CoreServiceAccepted"),
    marketingAccepted: readBool(body, "marketingAccepted", "MarketingAccepted"),
    analyticsAccepted: readBool(body, "analyticsAccepted", "AnalyticsAccepted"),
    lastAction: readOptionalString(body, "lastAction", "LastAction"),
  };
}

export async function saveResidentConsent(
  residentId: string,
  payload: SaveResidentConsentPayload,
): Promise<ResidentConsentStatus> {
  const response = await fetch(`${API}/residents/${encodeURIComponent(residentId)}/consent`, {
    method: "POST",
    headers: { ...(await authHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({
      coreService: payload.coreService,
      marketing: payload.marketing,
      analytics: payload.analytics,
      noticeVersion: payload.noticeVersion,
      policyVersion: payload.policyVersion,
      channel: payload.channel,
    }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      message?: string;
      Message?: string;
    };
    throw new Error(body.message ?? body.Message ?? "Unable to save consent.");
  }
  const body = (await response.json()) as Record<string, unknown>;
  return {
    consentRequired: readBool(body, "consentRequired", "ConsentRequired"),
    currentNoticeVersion: readString(body, "currentNoticeVersion", "CurrentNoticeVersion"),
    currentPolicyVersion: readString(body, "currentPolicyVersion", "CurrentPolicyVersion"),
    acceptedNoticeVersion: readOptionalString(
      body,
      "acceptedNoticeVersion",
      "AcceptedNoticeVersion",
    ),
    acceptedPolicyVersion: readOptionalString(
      body,
      "acceptedPolicyVersion",
      "AcceptedPolicyVersion",
    ),
    privacyPolicyUrl: readString(body, "privacyPolicyUrl", "PrivacyPolicyUrl"),
    coreServiceAccepted: readBool(body, "coreServiceAccepted", "CoreServiceAccepted"),
    marketingAccepted: readBool(body, "marketingAccepted", "MarketingAccepted"),
    analyticsAccepted: readBool(body, "analyticsAccepted", "AnalyticsAccepted"),
    lastAction: readOptionalString(body, "lastAction", "LastAction"),
  };
}