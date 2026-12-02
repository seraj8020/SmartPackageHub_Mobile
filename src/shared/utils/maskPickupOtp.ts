/**
 * Staff-facing display only. Masks all but the last 3 digits (e.g. 482363 → "XXX 363").
 * Does not change stored OTP or resident notifications.
 */
export function maskPickupOtp(otp: string | null | undefined): string {
  const digits = String(otp ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length <= 3) return digits;
  const visible = digits.slice(-3);
  const masked = "X".repeat(digits.length - 3);
  return `${masked} ${visible}`;
}
