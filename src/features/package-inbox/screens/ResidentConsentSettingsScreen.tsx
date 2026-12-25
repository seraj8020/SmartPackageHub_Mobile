import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  fetchConsentNotice,
  fetchResidentConsentStatus,
  saveResidentConsent,
} from "@/features/authentication/services/consentApi";
import { getResidentSession } from "@/features/authentication/services/sessionStorage";
import { colors } from "@/shared/theme/colors";

export function ResidentConsentSettingsScreen() {
  const insets = useSafeAreaInsets();
  const [residentId, setResidentId] = useState<string | null>(null);
  const [noticeVersion, setNoticeVersion] = useState("");
  const [policyVersion, setPolicyVersion] = useState("");
  const [coreService, setCoreService] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const session = await getResidentSession();
      if (!session) throw new Error("Please sign in again.");
      setResidentId(session.residentId);
      const [notice, status] = await Promise.all([
        fetchConsentNotice(),
        fetchResidentConsentStatus(session.residentId),
      ]);
      setNoticeVersion(notice.noticeVersion);
      setPolicyVersion(notice.policyVersion);
      setCoreService(status.coreServiceAccepted && !status.consentRequired);
      setMarketing(status.marketingAccepted);
      setAnalytics(status.analyticsAccepted);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load consents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function persist(next: { coreService: boolean; marketing: boolean; analytics: boolean }) {
    if (!residentId) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const status = await saveResidentConsent(residentId, {
        coreService: next.coreService,
        marketing: next.marketing,
        analytics: next.analytics,
        noticeVersion,
        policyVersion,
        channel: "Mobile",
      });
      setCoreService(status.coreServiceAccepted && !status.consentRequired);
      setMarketing(status.marketingAccepted);
      setAnalytics(status.analyticsAccepted);
      setMessage(
        next.coreService
          ? "Consent updated."
          : "Core consent withdrawn. Mailroom access stays blocked until you consent again.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save consent.");
      await load();
    } finally {
      setSaving(false);
    }
  }

  function onToggleCore(value: boolean) {
    if (value) {
      setCoreService(true);
      void persist({ coreService: true, marketing, analytics });
      return;
    }
    Alert.alert(
      "Withdraw core service consent?",
      "Mailroom access ends until you consent again. You will not see packages, pickup codes, photos, or delivery actions.",
      [
        { text: "Keep consent", style: "cancel" },
        {
          text: "Withdraw",
          style: "destructive",
          onPress: () => {
            setCoreService(false);
            void persist({ coreService: false, marketing, analytics });
          },
        },
      ],
    );
  }

  return (
    <View style={[styles.root, { paddingBottom: insets.bottom }]}>
      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.lead}>
            Review the consents stored for your account. Optional consents can be turned off without losing parcel service.
          </Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <View style={styles.copy}>
                <Text style={styles.title}>Core service</Text>
                <Text style={styles.body}>Required for mailroom package access.</Text>
              </View>
              <Switch value={coreService} onValueChange={onToggleCore} disabled={saving} />
            </View>
            {!coreService ? (
              <Text style={styles.warning}>
                Mailroom access ends until you consent again. Turn Core service back on to restore packages and pickup.
              </Text>
            ) : null}
            <View style={styles.divider} />
            <View style={styles.row}>
              <View style={styles.copy}>
                <Text style={styles.title}>Marketing</Text>
                <Text style={styles.body}>Optional service updates and offers.</Text>
              </View>
              <Switch
                value={marketing}
                disabled={saving || !coreService}
                onValueChange={(value) => {
                  setMarketing(value);
                  void persist({ coreService, marketing: value, analytics });
                }}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <View style={styles.copy}>
                <Text style={styles.title}>Analytics</Text>
                <Text style={styles.body}>Optional product analytics.</Text>
              </View>
              <Switch
                value={analytics}
                disabled={saving || !coreService}
                onValueChange={(value) => {
                  setAnalytics(value);
                  void persist({ coreService, marketing, analytics: value });
                }}
              />
            </View>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {message ? <Text style={styles.message}>{message}</Text> : null}
          {saving ? <ActivityIndicator color={colors.primary} /> : null}
          <Pressable onPress={() => void load()} disabled={saving}>
            <Text style={styles.refresh}>Refresh current consents</Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12 },
  lead: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.05)",
    backgroundColor: "#fff",
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  copy: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 14, fontWeight: "700" },
  body: { marginTop: 2, color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  warning: {
    marginHorizontal: 16,
    marginBottom: 12,
    color: "#9A3412",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: "#F3F4F6", marginHorizontal: 16 },
  error: { color: "#B91C1C", fontSize: 13, fontWeight: "600" },
  message: { color: colors.primary, fontSize: 13, fontWeight: "600" },
  refresh: { color: colors.primary, fontSize: 13, fontWeight: "700", marginTop: 8 },
});
