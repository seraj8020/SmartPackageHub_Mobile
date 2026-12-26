import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ResidentStackParamList } from "@/app/navigation/types";
import { getResidentSession } from "@/features/authentication/services/sessionStorage";
import { useVacationHold } from "@/features/vacation-hold/hooks/useVacationHold";
import { formatHoldRange } from "@/features/vacation-hold/utils/vacationHoldDates";
import { DateField, parseDateOnlyLocal } from "@/shared/components/DateField";
import { colors } from "@/shared/theme/colors";

export function VacationHoldScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<ResidentStackParamList>>();
  const [session, setSession] = useState<{ residentId: string; societyId: string; towerWing?: string; flatNumber?: string } | null>(null);

  const loadSession = useCallback(() => {
    void getResidentSession().then(setSession);
  }, []);

  useFocusEffect(loadSession);

  if (!session) {
    return <View style={[styles.root, styles.centered, { paddingTop: insets.top }]}><ActivityIndicator color={colors.primary} /></View>;
  }

  return (
    <VacationHoldBody
      {...session}
      topInset={insets.top}
      bottomInset={insets.bottom}
      onBack={() => {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.navigate("Home");
      }}
    />
  );
}

function VacationHoldBody({ residentId, societyId, towerWing, flatNumber, topInset, bottomInset, onBack }: {
  residentId: string;
  societyId: string;
  towerWing?: string;
  flatNumber?: string;
  topInset: number;
  bottomInset: number;
  onBack: () => void;
}) {
  const { hold, startDate, endDate, setStartDate, setEndDate, loading, busy, error, message, unitLabel, save, cancel } =
    useVacationHold(residentId, societyId, towerWing, flatNumber);
  const active = Boolean(hold?.isActive);
  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);
  const endMinimum = useMemo(() => {
    const start = parseDateOnlyLocal(startDate);
    if (!start) return today;
    const next = new Date(start);
    next.setDate(next.getDate() + 1);
    return next < today ? today : next;
  }, [startDate, today]);

  return (
    <View style={[styles.root, { paddingTop: topInset }]}>
      <View style={styles.hero}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
          <Text style={styles.backBtnText}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Vacation hold</Text>
        <Text style={styles.subtitle}>{unitLabel}</Text>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(24, bottomInset + 16) }]} keyboardShouldPersistTaps="handled">
        {loading ? <ActivityIndicator style={styles.loader} color={colors.primary} /> : <>
          {active && hold ? (
            <View style={styles.activeBanner}><Text style={styles.activeText}>Active · {formatHoldRange(hold.startDate, hold.endDate)}</Text></View>
          ) : (
            <View style={styles.inactiveBanner}><Text style={styles.inactiveText}>No active vacation hold. Packages can use door delivery as usual.</Text></View>
          )}

          <View style={styles.card}>
            <DateField
              label="Start date"
              value={startDate}
              onChange={setStartDate}
              minimumDate={today}
              placeholder="Pick start date"
            />
            <View style={styles.dateGap} />
            <DateField
              label="End date"
              value={endDate}
              onChange={setEndDate}
              minimumDate={endMinimum}
              placeholder="Pick end date"
            />
            <Text style={styles.help}>Use the calendar to pick dates. Start cannot be before today, and end must be after start. Overlapping active holds are not allowed.</Text>
            <Text style={styles.policyNote}>
              Parcels will not be accepted at the hub if your remaining vacation hold equals or exceeds the seller/marketplace return window (default 7 days; non-returnable categories are still accepted).
            </Text>
          </View>

          {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text></View> : null}
          {message ? <View style={styles.successBox}><Text style={styles.successText}>{message}</Text></View> : null}

          <Pressable style={[styles.cancelButton, (!active || busy) && styles.disabled]} disabled={!active || busy} onPress={() => void cancel()}>
            {busy && active ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.cancelText}>Cancel hold</Text>}
          </Pressable>
          <Pressable style={[styles.saveButton, busy && styles.disabled]} disabled={busy} onPress={() => void save()}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save hold</Text>}
          </Pressable>
        </>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  centered: { alignItems: "center", justifyContent: "center" },
  hero: { backgroundColor: colors.primary, paddingHorizontal: 20, paddingVertical: 20 },
  backBtn: { marginBottom: 10, alignSelf: "flex-start" },
  backBtnText: { color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: "600" },
  title: { color: "#fff", fontSize: 18, fontWeight: "700" },
  subtitle: { marginTop: 4, color: "rgba(255,255,255,0.58)", fontSize: 12 },
  content: { paddingHorizontal: 16, paddingTop: 16, gap: 12 },
  loader: { marginTop: 36 },
  activeBanner: { backgroundColor: "#10B981", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  activeText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  inactiveBanner: { borderWidth: 1, borderColor: "#E5E7EB", backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  inactiveText: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: "rgba(0,0,0,0.06)", borderRadius: 16, padding: 14 },
  dateGap: { height: 14 },
  help: { marginTop: 14, color: "#6B7280", fontSize: 11, lineHeight: 17 },
  policyNote: { marginTop: 8, color: "#92400E", backgroundColor: "#FFFBEB", borderRadius: 10, padding: 10, fontSize: 11, lineHeight: 16, fontWeight: "600" },
  errorBox: { borderWidth: 1, borderColor: "#FECACA", backgroundColor: "#FEF2F2", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  errorText: { color: "#B91C1C", fontSize: 12 },
  successBox: { borderWidth: 1, borderColor: "#A7F3D0", backgroundColor: "#ECFDF5", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  successText: { color: "#047857", fontSize: 12, lineHeight: 17 },
  cancelButton: { minHeight: 48, borderWidth: 1, borderColor: colors.primary, borderRadius: 14, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  cancelText: { color: colors.primary, fontSize: 14, fontWeight: "700" },
  saveButton: { minHeight: 48, borderRadius: 14, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  saveText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  disabled: { opacity: 0.5 },
});
