import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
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
  applyMyCorrection,
  createDataRightsRequest,
  listMyDataRightsRequests,
  type DataRightsRequest,
  type DataRightsRequestType,
} from "@/features/package-inbox/services/dataRightsApi";
import { clearArrivalPhotoHeadersCache } from "@/features/package-inbox/services/arrivalPhotoHeaders";
import { clearResidentPackagesCache } from "@/features/package-inbox/services/residentPackageCache";
import { clearResidentProfileCache } from "@/features/authentication/services/residentAuthApi";
import { clearSocietiesCache } from "@/shared/services/packageApi";
import { tokenStorage } from "@/shared/services/tokenStorage";
import { API_BASE_URL } from "@/config/env";
import { colors } from "@/shared/theme/colors";

type Nav = NativeStackNavigationProp<ResidentStackParamList, "DataRights">;

const TYPES: { type: DataRightsRequestType; label: string; blurb: string }[] = [
  { type: "Access", label: "Access", blurb: "Get a copy of the personal data SPH holds for you." },
  { type: "Correction", label: "Correction", blurb: "Ask to fix inaccurate name, phone, tower, or flat." },
  { type: "Erasure", label: "Erasure", blurb: "Erase your personal data after approval. Audit ids and timestamps remain." },
];

function outcomeLabel(outcome?: string): string {
  if (outcome === "ExportDelivered") return "Export delivered";
  if (outcome === "Corrected") return "Corrected";
  if (outcome === "Erased") return "Erased";
  if (outcome === "Rejected") return "Rejected";
  return outcome || "";
}

function formatWhen(iso?: string): string {
  if (!iso) return "—";
  const d = Date.parse(iso);
  if (Number.isNaN(d)) return iso;
  return new Date(d).toLocaleString();
}

export function ResidentDataRightsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [residentId, setResidentId] = useState<string | null>(null);
  const [items, setItems] = useState<DataRightsRequest[]>([]);
  const [selected, setSelected] = useState<DataRightsRequestType>("Correction");
  const [confirmed, setConfirmed] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [towerWing, setTowerWing] = useState("");
  const [flatNumber, setFlatNumber] = useState("");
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
      setItems(await listMyDataRightsRequests(session.residentId));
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

  async function signOutAfterErase() {
    if (!residentId) return;
    clearResidentPackagesCache(residentId);
    clearResidentProfileCache(residentId);
    clearSocietiesCache();
    clearArrivalPhotoHeadersCache();
    await clearResidentSession();
    await tokenStorage.removeToken();
    resetToRoot(navigation, "Launch");
  }

  async function submit() {
    if (!residentId) return;
    if (selected === "Erasure" && !confirmed) {
      setError("Confirm that you want SPH to erase your personal data.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await createDataRightsRequest(residentId, {
        requestType: selected,
        confirmed: selected === "Erasure" ? confirmed : undefined,
        fullName: selected === "Correction" ? fullName : undefined,
        phoneNumber: selected === "Correction" ? phoneNumber : undefined,
        towerWing: selected === "Correction" ? towerWing : undefined,
        flatNumber: selected === "Correction" ? flatNumber : undefined,
      });
      setConfirmed(false);
      setMessage(`${result.requestType}: ${result.status}`);
      if (result.requestType === "Erasure" && result.status === "Done") {
        setMessage("Your personal data was erased. Audit residue is limited to ids and timestamps. Signing you out…");
        await signOutAfterErase();
        return;
      }
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to submit request.");
    } finally {
      setBusy(false);
    }
  }

  async function applyCorrection(requestId: string) {
    if (!residentId) return;
    setBusy(true);
    setError(null);
    try {
      await applyMyCorrection(residentId, requestId);
      setMessage("Correction applied.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to apply correction.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.root, { paddingBottom: Math.max(insets.bottom, 16) }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Privacy & data</Text>
        <Text style={styles.apiHint}>API: {API_BASE_URL}</Text>
        <Text style={styles.body}>
          Request Access, Correction, or Erasure. We acknowledge within 2 business days and complete
          within 30 calendar days. Time waiting for society erase approval is excluded from the
          fulfilment clock. Completion records export delivered, corrected, erased, or rejected with a reason.
        </Text>

        {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {message ? <Text style={styles.ok}>{message}</Text> : null}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>New request</Text>
          {TYPES.map((item) => (
            <Pressable
              key={item.type}
              style={[styles.typeRow, selected === item.type && styles.typeRowOn]}
              onPress={() => setSelected(item.type)}
            >
              <Text style={styles.typeLabel}>{item.label}</Text>
              <Text style={styles.meta}>{item.blurb}</Text>
            </Pressable>
          ))}

          {selected === "Correction" ? (
            <View style={styles.fields}>
              <TextInput style={styles.input} placeholder="Full name" value={fullName} onChangeText={setFullName} />
              <TextInput
                style={styles.input}
                placeholder="Phone"
                value={phoneNumber}
                onChangeText={setPhoneNumber}
                keyboardType="phone-pad"
              />
              <TextInput style={styles.input} placeholder="Tower / wing" value={towerWing} onChangeText={setTowerWing} />
              <TextInput style={styles.input} placeholder="Flat" value={flatNumber} onChangeText={setFlatNumber} />
            </View>
          ) : null}

          {selected === "Erasure" ? (
            <View style={styles.row}>
              <Text style={styles.confirm}>
                I confirm I want SPH to erase my personal data for this society. After approval,
                name, phone, photos, and package identifiers are removed. Audit ids and timestamps stay.
              </Text>
              <Switch value={confirmed} onValueChange={setConfirmed} />
            </View>
          ) : null}

          <Pressable
            style={[styles.btn, busy && styles.btnDisabled]}
            disabled={busy}
            onPress={() => void submit()}
          >
            <Text style={styles.btnText}>{busy ? "Submitting…" : "Submit request"}</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Your requests</Text>
          {items.length === 0 ? <Text style={styles.meta}>No requests yet.</Text> : null}
          {items.map((item) => (
            <View key={item.id} style={styles.item}>
              <Text style={styles.typeLabel}>
                {item.requestType} · {item.status}
                {item.overdue ? " · Overdue" : ""}
              </Text>
              <Text style={styles.meta}>Received: {formatWhen(item.receivedAtUtc || item.requestedAtUtc)}</Text>
              <Text style={styles.meta}>
                Acknowledge by: {formatWhen(item.acknowledgeDueAtUtc)}
                {` · ${item.acknowledgeTarget || "2 business days"}`}
              </Text>
              <Text style={styles.meta}>Acknowledged: {formatWhen(item.acknowledgedAtUtc)}</Text>
              <Text style={styles.meta}>
                Due by: {formatWhen(item.dueByUtc || item.slaDueAtUtc)}
                {` · ${item.fulfilTarget || "30 calendar days"}`}
                {item.slaPaused ? " (paused while waiting on society approval)" : ""}
              </Text>
              {item.completedAtUtc ? (
                <Text style={styles.meta}>Completed: {formatWhen(item.completedAtUtc)}</Text>
              ) : null}
              {item.outcome ? <Text style={styles.meta}>Outcome: {outcomeLabel(item.outcome)}</Text> : null}
              {item.decisionNote ? <Text style={styles.meta}>Note: {item.decisionNote}</Text> : null}
              {item.accessExportJson ? (
                <Text style={styles.meta}>Access export: {item.accessExportJson}</Text>
              ) : null}
              {item.requestType === "Correction" &&
              (item.status === "Open" || item.status === "InProgress") ? (
                <Pressable style={styles.secondaryBtn} onPress={() => void applyCorrection(item.id)}>
                  <Text style={styles.secondaryBtnText}>Apply my correction now</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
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
  typeRow: {
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  typeRowOn: { borderColor: colors.primary, backgroundColor: "rgba(15,118,110,0.06)" },
  typeLabel: { fontSize: 14, fontWeight: "800", color: colors.text },
  fields: { gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.12)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: colors.text,
  },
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
  item: {
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.06)",
    paddingTop: 10,
    gap: 4,
  },
  secondaryBtn: {
    marginTop: 6,
    alignSelf: "flex-start",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: "rgba(15,118,110,0.12)",
  },
  secondaryBtnText: { color: colors.primary, fontWeight: "700", fontSize: 12 },
});
