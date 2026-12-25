import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { PRIVACY_POLICY_URL } from "@/config/env";
import {
  ConsentTermsModal,
  NOTICE_VERSION,
  POLICY_VERSION,
} from "@/features/authentication/components/ConsentTermsModal";
import {
  fetchConsentNotice,
  fetchResidentConsentStatus,
  saveResidentConsent,
  type ConsentNotice,
} from "@/features/authentication/services/consentApi";
import { navigationRef } from "@/app/navigation/navigationRef";
import { colors } from "@/shared/theme/colors";

type Props = {
  residentId: string;
  onAccepted: () => void;
  recheckKey?: number;
};

function openResidentScreen(screen: "Consents" | "Support" | "Profile") {
  if (!navigationRef.isReady()) return;
  navigationRef.navigate("ResidentApp", { screen });
}

export function ConsentGateOverlay({ residentId, onAccepted, recheckKey = 0 }: Props) {
  const [loading, setLoading] = useState(true);
  const [blocking, setBlocking] = useState(false);
  const [notice, setNotice] = useState<ConsentNotice | null>(null);
  const [coreConsent, setCoreConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [analyticsConsent, setAnalyticsConsent] = useState(false);
  const [withdrawn, setWithdrawn] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const noticeVersion = notice?.noticeVersion || NOTICE_VERSION;
  const policyVersion = notice?.policyVersion || POLICY_VERSION;
  const privacyUrl = notice?.privacyPolicyUrl || PRIVACY_POLICY_URL;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setBlocking(false);
    setCoreConsent(false);
    setMarketingConsent(false);
    setAnalyticsConsent(false);
    setError(null);
    void (async () => {
      try {
        const [fetchedNotice, status] = await Promise.all([
          fetchConsentNotice().catch(() => null),
          fetchResidentConsentStatus(residentId),
        ]);
        if (!active) return;
        if (fetchedNotice) setNotice(fetchedNotice);
        setWithdrawn(status.lastAction === "Withdraw");
        setMarketingConsent(status.marketingAccepted);
        setAnalyticsConsent(status.analyticsAccepted);
        setBlocking(status.consentRequired);
        if (!status.consentRequired) onAccepted();
      } catch {
        if (active) setBlocking(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onAccepted is stable from parent useCallback
  }, [residentId, recheckKey]);

  async function accept() {
    if (!coreConsent) {
      setError("Please accept the required mailroom terms and privacy notice.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await saveResidentConsent(residentId, {
        coreService: true,
        marketing: marketingConsent,
        analytics: analyticsConsent,
        noticeVersion,
        policyVersion,
        channel: "Mobile",
      });
      setBlocking(false);
      onAccepted();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save consent.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!blocking && !loading) return null;
  if (loading) {
    return (
      <Modal visible animationType="fade" transparent onRequestClose={() => undefined}>
        <View style={styles.backdrop}>
          <ActivityIndicator color="#fff" />
        </View>
      </Modal>
    );
  }

  return (
    <>
      <Modal visible animationType="fade" transparent onRequestClose={() => undefined}>
        <View style={styles.backdrop}>
          <View style={styles.card}>
            <Text style={styles.title}>
              {withdrawn ? "Mailroom access paused" : "Core service consent required"}
            </Text>
            <Text style={styles.lead}>
              {withdrawn
                ? "You withdrew core service consent. Mailroom access stays blocked until you consent again."
                : "Accept core mailroom consent to use package services. This is required the first time you sign in after your society adds you."}
            </Text>

            <View style={styles.consentRow}>
              <Pressable
                onPress={() => setCoreConsent((current) => !current)}
                disabled={submitting}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: coreConsent }}
                hitSlop={6}
              >
                <ConsentCheckbox checked={coreConsent} />
              </Pressable>
              <Text style={styles.consentText}>
                <Text onPress={() => !submitting && setCoreConsent((current) => !current)}>
                  I accept the required mailroom/service processing in the{" "}
                </Text>
                <Text style={styles.consentLink} onPress={() => setTermsOpen(true)}>
                  Terms & Conditions and Privacy Notice
                </Text>
                .
              </Text>
            </View>

            <Pressable
              style={styles.consentRow}
              onPress={() => setMarketingConsent((current) => !current)}
              disabled={submitting}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: marketingConsent }}
            >
              <ConsentCheckbox checked={marketingConsent} />
              <Text style={styles.consentText}>
                I would like optional service updates and marketing from SPH.
              </Text>
            </Pressable>

            <Pressable
              style={styles.consentRow}
              onPress={() => setAnalyticsConsent((current) => !current)}
              disabled={submitting}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: analyticsConsent }}
            >
              <ConsentCheckbox checked={analyticsConsent} />
              <Text style={styles.consentText}>
                I agree to optional analytics that help improve the SPH experience.
              </Text>
            </Pressable>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Pressable
              style={[styles.button, submitting && styles.buttonDisabled]}
              onPress={() => void accept()}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>Accept and continue</Text>
              )}
            </Pressable>
            <Pressable onPress={() => openResidentScreen("Consents")} disabled={submitting}>
              <Text style={styles.secondaryLink}>Manage consents in settings</Text>
            </Pressable>
            <Pressable onPress={() => openResidentScreen("Support")} disabled={submitting}>
              <Text style={styles.secondaryLink}>Contact support</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <ConsentTermsModal
        visible={termsOpen}
        onClose={() => setTermsOpen(false)}
        noticeVersion={noticeVersion}
        policyVersion={policyVersion}
        onOpenPrivacyPolicy={() => {
          Linking.openURL(privacyUrl).catch(() => {
            setError("Unable to open the privacy policy link.");
          });
        }}
      />
    </>
  );
}

function ConsentCheckbox({ checked }: { checked: boolean }) {
  return (
    <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
      {checked ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { fontSize: 18, fontWeight: "700", color: colors.primary },
  lead: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  consentRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  checkbox: {
    width: 21,
    height: 21,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkboxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  consentText: { flex: 1, color: colors.text, fontSize: 12, lineHeight: 18 },
  consentLink: { color: colors.primary, fontWeight: "700", textDecorationLine: "underline" },
  error: { color: colors.danger, fontSize: 13 },
  button: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    minHeight: 48,
    justifyContent: "center",
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: "#fff", fontWeight: "600" },
  secondaryLink: {
    color: colors.primary,
    fontWeight: "700",
    fontSize: 13,
    textAlign: "center",
  },
});