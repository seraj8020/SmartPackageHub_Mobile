import { useEffect, useRef, useState, type ElementRef } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

type OtpInputRef = ElementRef<typeof TextInput>;
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/app/navigation/types";
import { resetToRoot } from "@/app/navigation/navigationHelpers";
import { AuthMarketingShell } from "@/features/authentication/components/AuthMarketingShell";
import { RESIDENT_SESSION_IDLE_MS } from "@/features/authentication/models/auth.types";
import {
  requestResidentLoginOtp,
  verifyResidentLoginOtp,
} from "@/features/authentication/services/residentAuthApi";
import {
  clearStaffSession,
  setResidentSession,
} from "@/features/authentication/services/sessionStorage";
import { tokenStorage } from "@/shared/services/tokenStorage";
import { colors } from "@/shared/theme/colors";

type Props = NativeStackScreenProps<RootStackParamList, "ResidentLogin">;

const TEN_MINUTES = 10 * 60;
const OTP_LENGTH = 6;
const ACCENT = "#2563EB";

function normalisePhoneNumber(value: string) {
  return value.replace(/\D/g, "").slice(0, 10);
}

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function ResidentOtpLoginScreen({ navigation }: Props) {
  const [phoneNumber, setPhoneNumber] = useState("");
  const [otp, setOtp] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const otpRefs = useRef<Array<OtpInputRef | null>>([]);

  const secondsLeft = expiresAt ? Math.max(0, Math.ceil((expiresAt - now) / 1000)) : 0;
  const hasExpired = expiresAt !== null && secondsLeft === 0;
  const otpDigits = Array.from({ length: OTP_LENGTH }, (_, index) => otp[index] ?? "");
  const phoneReady = normalisePhoneNumber(phoneNumber).length === 10;
  const canContinue = phoneReady && agreed && !sending && !verifying;

  useEffect(() => {
    if (!expiresAt || secondsLeft === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [expiresAt, secondsLeft]);

  function updateOtp(next: string) {
    const digits = next.replace(/\D/g, "").slice(0, OTP_LENGTH);
    setOtp(digits);
    setError(null);
  }

  function handleDigitChange(index: number, value: string) {
    const cleaned = value.replace(/\D/g, "");
    if (cleaned.length > 1) {
      updateOtp(cleaned);
      const focusAt = Math.min(cleaned.length, OTP_LENGTH - 1);
      otpRefs.current[focusAt]?.focus();
      return;
    }

    const chars = otp.padEnd(OTP_LENGTH, " ").split("");
    chars[index] = cleaned;
    const next = chars.join("").replace(/ /g, "").slice(0, OTP_LENGTH);
    updateOtp(next);

    if (cleaned && index < OTP_LENGTH - 1) {
      otpRefs.current[index + 1]?.focus();
    }
  }

  function handleDigitKeyPress(index: number, key: string) {
    if (key !== "Backspace") return;
    if (otpDigits[index]) {
      const chars = otp.padEnd(OTP_LENGTH, " ").split("");
      chars[index] = " ";
      updateOtp(chars.join("").replace(/ /g, ""));
      return;
    }
    if (index > 0) {
      otpRefs.current[index - 1]?.focus();
      const chars = otp.padEnd(OTP_LENGTH, " ").split("");
      chars[index - 1] = " ";
      updateOtp(chars.join("").replace(/ /g, ""));
    }
  }

  async function sendCode() {
    const mobile = normalisePhoneNumber(phoneNumber);
    if (mobile.length !== 10) {
      setError("Enter the 10-digit mobile number you used when registering.");
      return;
    }
    if (!agreed) {
      setError("Please agree to the Terms & Conditions and Privacy Policy.");
      return;
    }

    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const developmentOtp = await requestResidentLoginOtp(mobile);
      setDevOtp(developmentOtp ?? null);
      updateOtp(developmentOtp ?? "");
      setExpiresAt(Date.now() + TEN_MINUTES * 1000);
      setNotice(
        developmentOtp
          ? `Dev/test code: ${developmentOtp}. SMS was not charged. Expires in 10 minutes.`
          : "SMS code sent. It expires in 10 minutes.",
      );
      if (!developmentOtp) {
        otpRefs.current[0]?.focus();
      }
    } catch (err) {
      setExpiresAt(null);
      setDevOtp(null);
      updateOtp("");
      setError(err instanceof Error ? err.message : "Unable to send code.");
    } finally {
      setSending(false);
    }
  }

  async function verifyCode() {
    const mobile = normalisePhoneNumber(phoneNumber);
    const code = otp.replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!expiresAt) {
      setError("Request a code before verifying.");
      return;
    }
    if (hasExpired) {
      setError("This code has expired. Request a new code.");
      return;
    }
    if (code.length !== OTP_LENGTH) {
      setError("Enter the complete 6-digit code.");
      return;
    }

    setVerifying(true);
    setError(null);
    try {
      const session = await verifyResidentLoginOtp(mobile, code);
      await clearStaffSession();
      await tokenStorage.setToken(session.token);
      await setResidentSession({
        residentId: session.residentId,
        societyId: session.societyId,
        fullName: session.fullName,
        phoneNumber: session.phoneNumber,
        towerWing: session.towerWing,
        flatNumber: session.flatNumber,
        expiresAt: Date.now() + RESIDENT_SESSION_IDLE_MS,
      });
      resetToRoot(navigation, "ResidentApp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to verify code.");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <AuthMarketingShell
      subtitle="Smart parcels. Seamless society logistics."
      heroScreenRatio={0.44}
    >
      <View style={styles.form}>
        <View style={styles.cardIcon}>
          <Ionicons name="phone-portrait-outline" size={20} color={ACCENT} />
        </View>
        <Text style={styles.cardTitle}>Enter your mobile number</Text>
        <Text style={styles.cardHint}>We&apos;ll send you a secure PIN to login.</Text>

        <View style={styles.phoneRow}>
          <Text style={styles.flag}>🇮🇳</Text>
          <Text style={styles.phonePrefix}>+91</Text>
          <View style={styles.phoneDivider} />
          <TextInput
            style={styles.phoneInput}
            placeholder="Enter mobile number"
            keyboardType="phone-pad"
            value={phoneNumber}
            onChangeText={(value) => {
              setPhoneNumber(normalisePhoneNumber(value));
              setError(null);
            }}
            editable={!sending && !verifying}
            placeholderTextColor="#94A3B8"
            returnKeyType="done"
            maxLength={10}
          />
        </View>

        <Pressable
          style={styles.termsRow}
          onPress={() => setAgreed((v) => !v)}
          disabled={sending || verifying}
        >
          <View style={[styles.checkbox, agreed && styles.checkboxOn]}>
            {agreed ? <Ionicons name="checkmark" size={12} color="#fff" /> : null}
          </View>
          <Text style={styles.termsText}>
            I agree to the <Text style={styles.termsLink}>Terms &amp; Conditions</Text> and{" "}
            <Text style={styles.termsLink}>Privacy Policy</Text>
          </Text>
        </Pressable>

        <Pressable
          style={[styles.continueBtn, !canContinue && styles.buttonDisabled]}
          onPress={() => void sendCode()}
          disabled={!canContinue}
        >
          {sending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={styles.continueText}>
                {expiresAt ? "Resend code" : "Continue"}
              </Text>
              <View style={styles.continueArrow}>
                <Ionicons name="arrow-forward" size={16} color={ACCENT} />
              </View>
            </>
          )}
        </Pressable>

        {expiresAt ? (
          <View style={styles.otpBlock}>
            <Text style={styles.otpLabel}>Enter 6-digit PIN</Text>
            <View style={styles.otpRow}>
              {otpDigits.map((digit, index) => (
                <TextInput
                  key={index}
                  ref={(ref) => {
                    otpRefs.current[index] = ref;
                  }}
                  style={[
                    styles.otpBox,
                    expiresAt && !hasExpired ? styles.otpBoxActive : null,
                  ]}
                  value={digit}
                  onChangeText={(value) => handleDigitChange(index, value)}
                  onKeyPress={({ nativeEvent }) =>
                    handleDigitKeyPress(index, nativeEvent.key)
                  }
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="sms-otp"
                  maxLength={OTP_LENGTH}
                  editable={Boolean(expiresAt) && !hasExpired && !verifying}
                  selectTextOnFocus
                  accessibilityLabel={`Digit ${index + 1} of 6`}
                />
              ))}
            </View>
            <Text style={[styles.help, hasExpired ? styles.helpExpired : null]}>
              {hasExpired
                ? "Code expired. Request a new code."
                : `Code expires in ${formatTime(secondsLeft)}.${devOtp ? ` Dev OTP: ${devOtp}` : ""}`}
            </Text>

            <Pressable
              style={[
                styles.verifyButton,
                (verifying || hasExpired || otp.length !== OTP_LENGTH) &&
                  styles.buttonDisabled,
              ]}
              onPress={() => void verifyCode()}
              disabled={verifying || hasExpired || otp.length !== OTP_LENGTH}
            >
              {verifying ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.continueText}>Verify and open inbox</Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          style={styles.registerRow}
          onPress={() => navigation.navigate("ResidentRegister")}
          disabled={sending || verifying}
        >
          <Text style={styles.registerMuted}>Don&apos;t have an account? </Text>
          <Text style={styles.registerLink}>Register</Text>
        </Pressable>

        <View style={styles.secureRow}>
          <Ionicons name="shield-checkmark" size={14} color="#16A34A" />
          <Text style={styles.secureText}>Your data is 100% secure</Text>
        </View>
      </View>
    </AuthMarketingShell>
  );
}

const styles = StyleSheet.create({
  form: {
    // Single flat layer on the shell — no nested white panel
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(37,99,235,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0F172A",
  },
  cardHint: {
    marginTop: 4,
    marginBottom: 16,
    fontSize: 13,
    color: "#94A3B8",
  },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 52,
  },
  flag: { fontSize: 18, marginRight: 6 },
  phonePrefix: {
    color: "#334155",
    fontSize: 15,
    fontWeight: "600",
    marginRight: 8,
  },
  phoneDivider: {
    width: 1,
    height: 22,
    backgroundColor: "#E2E8F0",
    marginRight: 10,
  },
  phoneInput: {
    flex: 1,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 15,
  },
  termsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 14,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    marginTop: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  checkboxOn: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  termsText: {
    flex: 1,
    fontSize: 12,
    color: "#64748B",
    lineHeight: 18,
  },
  termsLink: {
    color: ACCENT,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  continueBtn: {
    marginTop: 16,
    backgroundColor: ACCENT,
    borderRadius: 14,
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  continueText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  continueArrow: {
    position: "absolute",
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: { opacity: 0.5 },
  otpBlock: { marginTop: 18 },
  otpLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748B",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  otpRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  otpBox: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#fff",
    textAlign: "center",
    color: colors.primary,
    fontSize: 18,
    fontWeight: "700",
  },
  otpBoxActive: { borderColor: ACCENT },
  help: { marginTop: 8, fontSize: 11, color: "#94A3B8" },
  helpExpired: { color: colors.danger },
  verifyButton: {
    marginTop: 12,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    minHeight: 48,
    justifyContent: "center",
  },
  notice: { marginTop: 10, color: "#15803D", fontSize: 12 },
  error: { marginTop: 10, color: colors.danger, fontSize: 13 },
  registerRow: {
    marginTop: 16,
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
  },
  registerMuted: { fontSize: 13, color: "#94A3B8" },
  registerLink: { fontSize: 13, color: ACCENT, fontWeight: "700" },
  secureRow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  secureText: { fontSize: 12, color: "#16A34A", fontWeight: "600" },
});
