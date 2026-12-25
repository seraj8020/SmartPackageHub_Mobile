import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { resetToRoot } from "@/app/navigation/navigationHelpers";
import type { StaffStackParamList } from "@/app/navigation/types";
import { getStaffSession } from "@/features/authentication/services/sessionStorage";
import type { StaffSessionState } from "@/features/authentication/models/auth.types";
import {
  getSocieties,
  getSocietyDispatchedPackages,
  getSocietyPackages,
  markTowerFloorArrival,
  startTowerRoute,
  type HubPackage,
} from "@/shared/services/packageApi";
import {
  getCachedStaffPackages,
  isStaffPackagesCacheFresh,
  setCachedStaffPackages,
  updateCachedStaffPackage,
} from "@/features/package-inbox/services/staffPackageCache";
import { upsertCachedDispatchedPackage } from "@/features/package-handover/services/handoverPackageCache";
import { isRunnerRouteEligible } from "@/features/package-handover/utils/staffPackageCounts";
import { colors } from "@/shared/theme/colors";
import { formatTowerLabel, formatUnitLabel } from "@/shared/utils/formatUnitLabel";

interface RunnerRouteScreenProps {
  societyId?: string;
  runnerName?: string;
}

function packageFloor(pkg: HubPackage): number | null {
  if (typeof pkg.floor === "number" && Number.isFinite(pkg.floor)) return pkg.floor;
  const match = (pkg.flat || pkg.flatNumber || "").trim().match(/^(\d{1,2})\d{2,}$/);
  return match ? Number(match[1]) : null;
}

function compareFlat(a: HubPackage, b: HubPackage): number {
  const aFloor = packageFloor(a);
  const bFloor = packageFloor(b);
  if (aFloor !== null && bFloor !== null && aFloor !== bFloor) return aFloor - bFloor;
  return (a.flat || a.flatNumber || "").localeCompare(
    b.flat || b.flatNumber || "",
    undefined,
    { numeric: true, sensitivity: "base" },
  );
}

export function RunnerRouteScreen({ societyId: societyIdProp, runnerName: runnerNameProp }: RunnerRouteScreenProps) {
  const navigation = useNavigation<NativeStackNavigationProp<StaffStackParamList>>();
  const [session, setSession] = useState<StaffSessionState | null>(null);
  const [societyName, setSocietyName] = useState("Society");
  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => {
      const stored = await getStaffSession();
      if (!active) return;
      if (!stored) {
        resetToRoot(navigation, "StaffLogin");
        return;
      }
      setSession(stored);
      // Heading-only — skip societies when we already resolved a name this session.
      if (societyName !== "Society") return;
      try {
        const societies = await getSocieties();
        const match = societies.find((item) => item.id === (stored.primarySocietyId ?? stored.societyIds[0]));
        if (active) setSocietyName(match?.name ?? "Society");
      } catch {
        if (active) setSocietyName("Society");
      }
    })();
    return () => { active = false; };
  }, [navigation, societyName]));
  const societyId = societyIdProp ?? session?.primarySocietyId ?? session?.societyIds?.[0] ?? "";
  const runnerName = runnerNameProp ?? session?.username ?? "Staff";
  const [packages, setPackages] = useState<HubPackage[]>([]);
  const [selectedTower, setSelectedTower] = useState("");
  const [selectedFloor, setSelectedFloor] = useState<number | "all">("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [markingArrival, setMarkingArrival] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const processedReloadRef = useRef(0);
  const [dispatched, setDispatched] = useState<HubPackage[]>([]);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!societyId) {
      setPackages([]);
      setDispatched([]);
      setLoadError("Society session is missing. Sign in again.");
      setLoading(false);
      return () => { active = false; };
    }
    setLoadError(null);

    const applyRows = (shelvedRows: HubPackage[], dispatchedRows: HubPackage[]) => {
      setPackages(shelvedRows);
      setDispatched(dispatchedRows);
    };

    // Soft path: reuse staff home / receive cache within TTL; pull-to-refresh bumps reloadKey.
    const forced = reloadKey !== processedReloadRef.current;
    processedReloadRef.current = reloadKey;
    const cached = getCachedStaffPackages(societyId);
    if (cached) {
      applyRows(
        cached,
        cached.filter((pkg) => (pkg.status ?? "") === "Dispatched"),
      );
    }
    if (!forced && cached && isStaffPackagesCacheFresh(societyId)) {
      setLoading(false);
      // Packages from cache; still refresh dispatched (Receive cache may omit them).
      void getSocietyDispatchedPackages(societyId)
        .then((dispatchedRows) => {
          if (!active) return;
          setDispatched(dispatchedRows);
          const byId = new Map(cached.map((row) => [row.id, row]));
          for (const row of dispatchedRows) {
            byId.set(row.id, { ...row, status: row.status || "Dispatched" });
          }
          setCachedStaffPackages(societyId, [...byId.values()]);
        })
        .catch(() => undefined);
      return () => { active = false; };
    }

    setLoading(!cached);
    void Promise.all([
      getSocietyPackages(societyId),
      getSocietyDispatchedPackages(societyId).catch(() => [] as HubPackage[]),
    ])
      .then(([shelvedRows, dispatchedRows]) => {
        if (!active) return;
        const byId = new Map<string, HubPackage>();
        for (const row of shelvedRows) byId.set(row.id, row);
        for (const row of dispatchedRows) {
          byId.set(row.id, { ...row, status: row.status || "Dispatched" });
        }
        setCachedStaffPackages(societyId, [...byId.values()]);
        applyRows(shelvedRows, dispatchedRows);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : "Unable to load shelved packages.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [societyId, reloadKey]));

  const eligible = useMemo(() => packages.filter(isRunnerRouteEligible), [packages]);
  const towers = useMemo(
    () => Array.from(new Set(eligible.map((pkg) => (pkg.tower || pkg.towerWing || "").trim()))).sort(
      (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }),
    ),
    [eligible],
  );

  useEffect(() => {
    if (!towers.includes(selectedTower)) {
      setSelectedTower(towers[0] ?? "");
      setSelectedFloor("all");
    }
  }, [towers, selectedTower]);

  const towerPackages = useMemo(
    () => eligible.filter((pkg) => (pkg.tower || pkg.towerWing || "").trim() === selectedTower).sort(compareFlat),
    [eligible, selectedTower],
  );
  const floors = useMemo(
    () => Array.from(new Set(towerPackages.map(packageFloor).filter((floor): floor is number => floor !== null))).sort((a, b) => a - b),
    [towerPackages],
  );
  const filtered = selectedFloor === "all" ? towerPackages : towerPackages.filter((pkg) => packageFloor(pkg) === selectedFloor);

  const arrivalCandidates = useMemo(() => {
    const towerMatch = dispatched.filter(
      (pkg) => (pkg.tower || pkg.towerWing || "").trim() === selectedTower,
    );
    return selectedFloor === "all"
      ? towerMatch
      : towerMatch.filter((pkg) => packageFloor(pkg) === selectedFloor);
  }, [dispatched, selectedTower, selectedFloor]);

  async function handleStartRoute() {
    if (!selectedTower || filtered.length === 0 || starting) return;
    setStarting(true);
    setStartError(null);
    setSuccess(null);
    try {
      const result = await startTowerRoute(societyId, selectedTower, selectedFloor === "all" ? null : selectedFloor);
      const dispatchedIds = new Set(result.packageIds ?? []);
      for (const pkg of filtered) {
        if (dispatchedIds.size > 0 && !dispatchedIds.has(pkg.id)) continue;
        const next: HubPackage = { ...pkg, status: "Dispatched", deliveredAt: undefined };
        updateCachedStaffPackage(societyId, next);
        upsertCachedDispatchedPackage(societyId, next);
      }
      setSuccess(
        `${result.dispatchedCount} packages dispatched for ${formatTowerLabel(selectedTower)}.`,
      );
      setReloadKey((key) => key + 1);
      // Match web: after starting a route, open Hand for OTP handover.
      navigation.navigate("Hand");
    } catch (error) {
      setStartError(error instanceof Error ? error.message : "Unable to start route.");
    } finally {
      setStarting(false);
    }
  }

  async function handleMarkArrival() {
    if (!selectedTower || markingArrival) return;
    setMarkingArrival(true);
    setStartError(null);
    setSuccess(null);
    try {
      const result = await markTowerFloorArrival(
        societyId,
        selectedTower,
        selectedFloor === "all" ? null : selectedFloor,
      );
      setSuccess(
        result.message ||
          `Arrival logged at ${formatTowerLabel(selectedTower)}${selectedFloor === "all" ? "" : ` · Floor ${selectedFloor}`}.`,
      );
      setReloadKey((key) => key + 1);
    } catch (error) {
      setStartError(error instanceof Error ? error.message : "Unable to mark arrival.");
    } finally {
      setMarkingArrival(false);
    }
  }

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Runner batch</Text>
        <Text style={styles.subtitle}>Group shelved packages by tower and floor, then start the route for handover.</Text>
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => {
          setRefreshing(true);
          setReloadKey((key) => key + 1);
          setTimeout(() => setRefreshing(false), 600);
        }} />}
      >
        <View style={styles.runnerCard}>
          <Ionicons name="person-circle-outline" size={20} color={colors.primary} />
          <Text style={styles.runnerText}>Runner: {runnerName}</Text>
          <Text style={styles.runnerCount}>{eligible.length} on shelf</Text>
        </View>

        {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} /> : loadError ? (
          <View style={styles.messageCard}>
            <Text style={styles.errorText}>{loadError}</Text>
            <Pressable onPress={() => setReloadKey((key) => key + 1)} style={styles.retry}>
              <Ionicons name="refresh" size={15} color={colors.primary} /><Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : towers.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="map-outline" size={26} color="#9CA3AF" />
            <Text style={styles.emptyTitle}>No route batches available</Text>
            <Text style={styles.emptyText}>Shelved packages with a tower assignment will appear here.</Text>
          </View>
        ) : <>
          <Text style={styles.sectionLabel}>SELECT TOWER</Text>
          <View style={styles.chips}>
            {towers.map((tower) => <ChoiceChip key={tower} label={formatTowerLabel(tower)} selected={tower === selectedTower} onPress={() => {
              setSelectedTower(tower); setSelectedFloor("all"); setStartError(null); setSuccess(null);
            }} />)}
          </View>

          <Text style={styles.sectionLabel}>SELECT FLOOR</Text>
          <View style={styles.chips}>
            <ChoiceChip label="All floors" selected={selectedFloor === "all"} onPress={() => { setSelectedFloor("all"); setStartError(null); }} />
            {floors.map((floor) => <ChoiceChip key={floor} label={`Floor ${floor}`} selected={selectedFloor === floor} onPress={() => { setSelectedFloor(floor); setStartError(null); }} />)}
          </View>

          <View style={styles.batchCard}>
            <View style={styles.batchHeader}>
              <Text style={styles.batchTitle}>{formatTowerLabel(selectedTower)} batch</Text>
              <Text style={styles.batchMeta}>{filtered.length} packages · {selectedFloor === "all" ? "All floors" : `Floor ${selectedFloor}`}</Text>
            </View>
            {filtered.length ? filtered.map((pkg, index) => (
              <View style={styles.packageRow} key={pkg.id}>
                <View style={styles.order}><Text style={styles.orderText}>{index + 1}</Text></View>
                <View style={styles.packageInfo}>
                  <Text style={styles.packageTitle}>{formatUnitLabel(pkg.tower || pkg.towerWing, pkg.flat || pkg.flatNumber)}</Text>
                  <Text style={styles.packageDetail} numberOfLines={1}>{pkg.recipientName || "Resident unknown"} · {pkg.pkgNumber || pkg.tracking || "PKG"}</Text>
                </View>
                <Ionicons name="cube-outline" size={17} color="#9CA3AF" />
              </View>
            )) : <Text style={styles.noPackages}>No shelved packages on this floor.</Text>}
          </View>

          {startError ? <Text style={styles.errorBox}>{startError}</Text> : null}
          {success ? <Text style={styles.successBox}>{success}</Text> : null}
          <Pressable style={[styles.startButton, (starting || markingArrival || filtered.length === 0) && styles.disabled]} disabled={starting || markingArrival || filtered.length === 0} onPress={() => void handleStartRoute()}>
            {starting ? <ActivityIndicator color="#fff" /> : <Ionicons name="navigate-outline" size={18} color="#fff" />}
            <Text style={styles.startText}>{starting ? "Starting route…" : "Start route"}</Text>
          </Pressable>
          <Pressable
            style={[styles.arriveButton, (markingArrival || starting || arrivalCandidates.length === 0) && styles.disabled]}
            disabled={markingArrival || starting || arrivalCandidates.length === 0}
            onPress={() => void handleMarkArrival()}
            accessibilityRole="button"
            accessibilityLabel="Mark arrived at selected tower and floor"
          >
            {markingArrival ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="location-outline" size={18} color={colors.primary} />}
            <Text style={styles.arriveText}>
              {markingArrival
                ? "Logging arrival…"
                : `Mark arrived · ${formatTowerLabel(selectedTower)}${selectedFloor === "all" ? "" : ` · Fl ${selectedFloor}`} (${arrivalCandidates.length})`}
            </Text>
          </Pressable>
          <Text style={styles.note}>
            Start route dispatches the batch. When you reach the tower/floor, tap Mark arrived so recent activity shows the hop (door delivery only — no hub counter).
          </Text>
        </>}
      </ScrollView>
    </View>
  );
}

function ChoiceChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable onPress={onPress} style={[styles.chip, selected && styles.selectedChip]}><Text style={[styles.chipText, selected && styles.selectedChipText]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  topBar: { backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  topBarText: { flex: 1, minWidth: 0, paddingRight: 8 },
  society: { color: "#fff", fontSize: 12, fontWeight: "700" },
  user: { color: "rgba(255,255,255,0.7)", fontSize: 10, marginTop: 1 },
  header: { backgroundColor: colors.primary, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 18 },
  title: { color: "#fff", fontSize: 17, fontWeight: "800" },
  subtitle: { color: "rgba(255,255,255,0.68)", fontSize: 12, lineHeight: 18, marginTop: 5 },
  content: { padding: 16, paddingBottom: 30 },
  runnerCard: { backgroundColor: "#EAF0F5", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 20 },
  runnerText: { color: colors.primary, fontWeight: "700", fontSize: 12, flex: 1 },
  runnerCount: { color: "#6B7280", fontSize: 11 },
  sectionLabel: { color: colors.primary, fontSize: 10, letterSpacing: 1, fontWeight: "800", marginBottom: 9, marginTop: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 18 },
  chip: { paddingHorizontal: 13, paddingVertical: 8, backgroundColor: "#fff", borderColor: "rgba(0,0,0,0.1)", borderWidth: 1, borderRadius: 18 },
  selectedChip: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 11, color: "#4B5563", fontWeight: "700" },
  selectedChipText: { color: "#fff" },
  batchCard: { backgroundColor: colors.packageCard, borderRadius: 18, borderWidth: 1, borderColor: colors.packageCardBorder, overflow: "hidden", marginBottom: 14 },
  batchHeader: { backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 13 },
  batchTitle: { color: "#fff", fontSize: 14, fontWeight: "800" },
  batchMeta: { color: "rgba(255,255,255,0.68)", fontSize: 10, marginTop: 4 },
  packageRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E5E7EB", gap: 10 },
  order: { width: 25, height: 25, borderRadius: 13, backgroundColor: "#EAF0F5", alignItems: "center", justifyContent: "center" },
  orderText: { fontSize: 11, color: colors.primary, fontWeight: "800" },
  packageInfo: { flex: 1 },
  packageTitle: { color: colors.primary, fontSize: 12, fontWeight: "800" },
  packageDetail: { color: "#6B7280", fontSize: 10, marginTop: 3 },
  noPackages: { color: "#6B7280", fontSize: 12, padding: 14 },
  startButton: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 13, marginTop: 2 },
  startText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  arriveButton: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEF4F8",
    borderWidth: 1,
    borderColor: "#D7E6F0",
    borderRadius: 12,
    paddingVertical: 13,
    marginTop: 10,
  },
  arriveText: { color: colors.primary, fontSize: 12, fontWeight: "800" },
  disabled: { opacity: 0.55 },
  note: { color: "#9CA3AF", fontSize: 10, lineHeight: 15, marginTop: 9, textAlign: "center" },
  empty: { alignItems: "center", backgroundColor: "#fff", borderRadius: 14, padding: 24, gap: 8 },
  emptyTitle: { color: "#4B5563", fontSize: 14, fontWeight: "700" },
  emptyText: { color: "#9CA3AF", fontSize: 12, lineHeight: 18, textAlign: "center" },
  messageCard: { backgroundColor: "#fff", borderRadius: 12, padding: 14 },
  errorText: { color: colors.danger, fontSize: 12 },
  retry: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 10 },
  retryText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  errorBox: { color: colors.danger, fontSize: 12, backgroundColor: "#FEF2F2", borderRadius: 10, padding: 11, marginBottom: 10 },
  successBox: { color: "#047857", fontSize: 12, backgroundColor: "#ECFDF5", borderRadius: 10, padding: 11, marginBottom: 10 },
});
