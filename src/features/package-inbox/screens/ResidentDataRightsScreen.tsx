import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ResidentStackParamList } from "@/app/navigation/types";
import { resetToRoot } from "@/app/navigation/navigationHelpers";
import {
  clearResidentSession,
  getResidentSession,
} from "@/features/authentication/services/sessionStorage";
import {
  createErasureRequest,
  getCurrentErasureRequest,
  type ErasureRequest,
} from "@/features/package-inbox/services/erasureApi";
import { clearArrivalPhotoHeadersCache } from "@/features/package-inbox/services/arrivalPhotoHeaders";
import { clearResidentPackagesCache } from "@/features/package-inbox/services/residentPackageCache";
import { clearResidentProfileCache } from "@/features/authentication/services/residentAuthApi";
import { clearSocietiesCache } from "@/shared/services/packageApi";
import { tokenStorage } from "@/shared/services/tokenStorage";
import { API_BASE_URL } from "@/config/env";
import { colors } from "@/shared/theme/colors";

type Nav = NativeStackNavigationProp<ResidentStackParamList, "DataRights">;

export function ResidentDataRightsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [residentId, setResidentId] = useState<string | null>(null);
  const [current, setCurrent] = useState<ErasureRequest | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const session = await getResidentSession();
      if (!session) {
        resetToRoot(navigation, "ResidentLogin");
        return;
      }
      setResidentId(session.residentId);
      const status = await getCurrentErasureRequest(session.residentId);
      setCurrent(status);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load data rights.");
    } finally {
      setLoading(false);
    }
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function submit() {
    if (!residentId || !confirmed) {
      setError("Confirm that you want SPH to erase your personal data.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await createErasureRequest(residentId, true);
      setCurrent(result);
      setConfirmed(false);
      if (result.status === "Completed") {
        setMessage("Your personal data was soft-erased. Signing you out…");
        clearResidentPackagesCache(residentId);
        clearResidentProfileCache(residentId);
        clearSocietiesCache();
        clearArrivalPhotoHeadersCache();
        await clearResidentSession();
        await tokenStorage.removeToken();
        resetToRoot(navigation, "Launch");
        return;
      }
      if (result.slaPaused || result.status === "AwaitingSocietyApproval") {
        setMessage(
          "Request submitted. Awaiting society approval — rights SLA is paused until your society admin Approves or Rejects.",
        );
      } else {
        setMessage("Erase request updated.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to submit erase request.");
    } finally {
      setBusy(false);
    }
  }

  const awaiting =
    current?.status === "AwaitingSocietyApproval" || Boolean(current?.slaPaused);
  const completed = current?.status === "Completed";
  const rejected = current?.status === "Rejected";
  const canSubmit = !awaiting && !completed && !busy;

  return (
    <View style={[styles.root, { paddingBottom: Math.max(insets.bottom, 16) }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Privacy & data</Text>
        <Text style={styles.apiHint}>API: {API_BASE_URL}</Text>
        <Text style={styles.body}>
          Request erase of your personal data held by SPH for this society. Soft erase anonymises
          your account and signs you out. Package photos may be purged later under retention rules.
        </Text>
        <Text style={styles.body}>
          If you are an active member of a live society, your request waits for society admin
          Approve or Reject, and the rights SLA is paused meanwhile. No society approval is needed
          if you were already removed or the society is offboarded.
        </Text>

        {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {message ? <Text style={styles.ok}>{message}</Text> : null}

        {current ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Current request</Text>
            <Text style={styles.meta}>Status: {current.status}</Text>
            {current.slaPaused ? (
              <Text style={styles.pause}>SLA paused — awaiting society approval</Text>
            ) : null}
            {current.approvalReasonSummary ? (
              <Text style={styles.meta}>{current.approvalReasonSummary}</Text>
            ) : null}
            {rejected && current.decisionNote ? (
              <Text style={styles.meta}>Note: {current.decisionNote}</Text>
            ) : null}
          </View>
        ) : null}

        {canSubmit ? (
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.confirm}>
                I confirm I want SPH to erase my personal data for this society.
              </Text>
              <Switch value={confirmed} onValueChange={setConfirmed} />
            </View>
            <Pressable
              style={[styles.btn, (!confirmed || busy) && styles.btnDisabled]}
              disabled={!confirmed || busy}
              onPress={() => void submit()}
            >
              <Text style={styles.btnText}>{busy ? "Submitting…" : "Request erase"}</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: "800", color: colors.text },
  apiHint: { fontSize: 11, fontWeight: "600", color: "#9CA3AF" },
  body: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
  error: { color: "#B91C1C", fontWeight: "700", fontSize: 13 },
  ok: { color: "#047857", fontWeight: "700", fontSize: 13 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
    padding: 14,
    gap: 10,
  },
  cardTitle: { fontSize: 15, fontWeight: "800", color: colors.text },
  meta: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  pause: { fontSize: 13, fontWeight: "800", color: "#B45309" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  confirm: { flex: 1, fontSize: 13, fontWeight: "600", color: colors.text, lineHeight: 19 },
  btn: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnDisabled: { opacity: 0.45 },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
});
