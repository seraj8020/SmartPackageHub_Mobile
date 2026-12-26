export const DEFAULT_RETURN_WINDOW_DAYS = 7;

export interface ActiveVacationHold {
  fromDate: string;
  toDate: string;
  remainingDays: number;
}

export interface MarketplaceReturnPolicy {
  id: string;
  sellerName: string;
  category: string | null;
  returnWindowDays: number;
  isNonReturnable: boolean;
  notes?: string | null;
  isActive: boolean;
}

export interface VacationHoldIntakeCheck {
  hasActiveHold: boolean;
  blocked: boolean;
  reason: string | null;
  remainingDays: number;
  returnWindowDays: number;
  isNonReturnable: boolean;
  matchedPolicyLabel: string | null;
}

function normalizeSeller(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (trimmed.endsWith(".in")) return trimmed.slice(0, -3).trim();
  if (trimmed.endsWith(".com")) return trimmed.slice(0, -4).trim();
  return trimmed;
}

function formatDateLabel(isoOrDate: string): string {
  const parsed = Date.parse(isoOrDate);
  if (Number.isNaN(parsed)) return isoOrDate.slice(0, 10);
  return new Date(parsed).toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function calculateRemainingDays(hold: ActiveVacationHold, now: Date): number {
  if (typeof hold.remainingDays === "number" && Number.isFinite(hold.remainingDays) && hold.remainingDays >= 0) {
    return Math.floor(hold.remainingDays);
  }
  const endMs = Date.parse(hold.toDate);
  if (Number.isNaN(endMs)) return 0;
  const startDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const endDate = new Date(endMs);
  const endDay = Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate());
  return Math.max(0, Math.floor((endDay - startDay) / (24 * 60 * 60 * 1000)));
}

export function resolveMarketplaceReturnPolicy(
  policies: MarketplaceReturnPolicy[],
  sellerName?: string | null,
  category?: string | null,
): MarketplaceReturnPolicy | null {
  const trimmedSeller = (sellerName ?? "").trim();
  if (!trimmedSeller || policies.length === 0) return null;

  const targetSeller = normalizeSeller(trimmedSeller);
  const activeForSeller = policies.filter(
    (policy) => policy.isActive && normalizeSeller(policy.sellerName) === targetSeller,
  );
  if (activeForSeller.length === 0) return null;

  const cleanedCategory = (category ?? "").trim();
  if (cleanedCategory && cleanedCategory.toLowerCase() !== "miscellaneous") {
    const exact = activeForSeller.find(
      (policy) => policy.category && policy.category.trim().toLowerCase() === cleanedCategory.toLowerCase(),
    );
    if (exact) return exact;
  }

  return activeForSeller.find((policy) => !policy.category || !policy.category.trim()) ?? null;
}

export function evaluateVacationHoldIntake(
  hold: ActiveVacationHold | null | undefined,
  sellerName: string | null | undefined,
  category: string | null | undefined,
  policies: MarketplaceReturnPolicy[],
  now: Date = new Date(),
): VacationHoldIntakeCheck {
  if (!hold) {
    return {
      hasActiveHold: false,
      blocked: false,
      reason: null,
      remainingDays: 0,
      returnWindowDays: DEFAULT_RETURN_WINDOW_DAYS,
      isNonReturnable: false,
      matchedPolicyLabel: null,
    };
  }

  const remainingDays = calculateRemainingDays(hold, now);
  const matched = resolveMarketplaceReturnPolicy(policies, sellerName, category);
  const matchedPolicyLabel = matched
    ? matched.category
      ? `${matched.sellerName} (${matched.category})`
      : matched.sellerName
    : null;

  if (matched?.isNonReturnable) {
    return {
      hasActiveHold: true,
      blocked: false,
      reason: null,
      remainingDays,
      returnWindowDays: 0,
      isNonReturnable: true,
      matchedPolicyLabel,
    };
  }

  const returnWindowDays = matched?.returnWindowDays ?? DEFAULT_RETURN_WINDOW_DAYS;
  if (remainingDays >= returnWindowDays) {
    const dayWord = remainingDays === 1 ? "day" : "days";
    const until = formatDateLabel(hold.toDate);
    const windowTarget = matchedPolicyLabel
      ? `${matchedPolicyLabel}'s ${returnWindowDays}-day return window`
      : `the default ${returnWindowDays}-day return window`;
    return {
      hasActiveHold: true,
      blocked: true,
      reason: `Do not accept parcel: resident's vacation hold has ${remainingDays} ${dayWord} remaining (until ${until}), which meets or exceeds ${windowTarget}.`,
      remainingDays,
      returnWindowDays,
      isNonReturnable: false,
      matchedPolicyLabel,
    };
  }

  return {
    hasActiveHold: true,
    blocked: false,
    reason: null,
    remainingDays,
    returnWindowDays,
    isNonReturnable: false,
    matchedPolicyLabel,
  };
}
