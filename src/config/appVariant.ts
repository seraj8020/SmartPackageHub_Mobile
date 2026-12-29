export type AppVariant = "resident" | "staff" | "combined";

/**
 * Which mobile app this JS bundle is running as.
 * Unset (Jest and older local starts) keeps the combined Resident + Staff app.
 */
export function getAppVariant(): AppVariant {
  const raw = (
    process.env.EXPO_PUBLIC_APP_VARIANT ??
    process.env.APP_VARIANT ??
    ""
  )
    .trim()
    .toLowerCase();
  if (raw === "staff" || raw === "resident") return raw;
  return "combined";
}

export function isStaffApp(): boolean {
  return getAppVariant() === "staff";
}

export function isResidentApp(): boolean {
  return getAppVariant() === "resident";
}

export function showsStaffFlow(): boolean {
  const variant = getAppVariant();
  return variant === "staff" || variant === "combined";
}

export function showsResidentFlow(): boolean {
  const variant = getAppVariant();
  return variant === "resident" || variant === "combined";
}
