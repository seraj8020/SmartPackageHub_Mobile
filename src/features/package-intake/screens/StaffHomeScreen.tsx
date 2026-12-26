import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { StaffStackParamList } from "@/app/navigation/types";
import { resetToRoot } from "@/app/navigation/navigationHelpers";
import type { StaffSessionState } from "@/features/authentication/models/auth.types";
import {
  clearStaffSession,
  getStaffSession,
} from "@/features/authentication/services/sessionStorage";
import {
  clearStaffPackagesCache,
  getCachedStaffPackages,
  isStaffPackagesCacheFresh,
  setCachedStaffPackages,
  subscribeToStaffPackages,
} from "@/features/package-inbox/services/staffPackageCache";
import { invalidateDispatchedPackagesCache } from "@/features/package-handover/services/handoverPackageCache";
import { getSocietyPackageReturns } from "@/features/package-returns/services/packageReturnApi";
import {
  isRunnerRouteEligible,
  isStaffOnShelf,
  isStaffOutForDelivery,
} from "@/features/package-handover/utils/staffPackageCounts";
import {
  clearSocietiesCache,
  getSocieties,
  getSocietyDeliveredPackages,
  getSocietyDispatchedPackages,
  getSocietyPackages,
  type HubPackage,
} from "@/shared/services/packageApi";
import { clearArrivalPhotoHeadersCache } from "@/features/package-inbox/services/arrivalPhotoHeaders";
import { clearShelfInventoryCache } from "@/features/shelf-management/services/shelfInventoryApi";
import { tokenStorage } from "@/shared/services/tokenStorage";
import { HubHomeLayout, HubTile, HubTileRow } from "@/shared/ui/hub/HubHomeLayout";
import { hubColors } from "@/shared/ui/hub/hubTheme";

type Nav = NativeStackNavigationProp<StaffStackParamList, "Home">;

function countByStatus(packages: HubPackage[], status: string) {
  return packages.filter((pkg) => (pkg.status ?? "") === status).length;
}

function isDeliveredToday(pkg: HubPackage, now = new Date()): boolean {
  if (!pkg.deliveredAt) return false;
  const at = new Date(pkg.deliveredAt);
  if (Number.isNaN(at.getTime())) return false;
  return (
    at.getFullYear() === now.getFullYear() &&
    at.getMonth() === now.getMonth() &&
    at.getDate() === now.getDate()
  );
}

export function StaffHomeScreen() {
  const navigation = useNavigation<Nav>();
  const [session, setSession] = useState<StaffSessionState | null>(null);
  const [societyName, setSocietyName] = useState("Your society");
  const [packages, setPackages] = useState<HubPackage[]>([]);
  const [routeEligibleCount, setRouteEligibleCount] = useState(0);
  const [dispatchedCount, setDispatchedCount] = useState(0);
  const [deliveredTodayCount, setDeliveredTodayCount] = useState(0);
  const [returnShelvedCount, setReturnShelvedCount] = useState(0);
  const [openReturnsCount, setOpenReturnsCount] = useState(0);
  const [scheduledReturnPickupsCount, setScheduledReturnPickupsCount] = useState(0);

  const societyId = session?.primarySocietyId ?? session?.societyIds?.[0] ?? "";

  const loadSession = useCallback(() => {
    let active = true;
    void getStaffSession().then((stored) => {
      if (!active) return;
      if (!stored) {
        resetToRoot(navigation, "StaffLogin");
        return;
      }
      setSession(stored);
    });
    return () => {
      active = false;
    };
  }, [navigation]);

  useEffect(() => loadSession(), [loadSession]);

  useEffect(() => {
    if (!societyId) return;
    let active = true;
    void getSocieties()
      .then((societies) => {
        if (!active) return;
        const match = societies.find((s) => s.id === societyId);
        setSocietyName(match?.name ?? "Society");
      })
      .catch(() => {
        if (active) setSocietyName("Society");
      });
    return () => {
      active = false;
    };
  }, [societyId]);

  useFocusEffect(
    useCallback(() => {
      if (!societyId) return;
      const applyCounts = (rows: HubPackage[]) => {
        setPackages(rows);
        // Out for delivery → Runner route lists shelved-with-tower, not Dispatched.
        setRouteEligibleCount(rows.filter(isRunnerRouteEligible).length);
        setDispatchedCount(rows.filter(isStaffOutForDelivery).length);
      };
      const cached = getCachedStaffPackages(societyId);
      if (cached) applyCounts(cached);
      const unsubscribe = subscribeToStaffPackages(societyId, applyCounts);
      let active = true;

      const applyDeliveredAndReturns = (
        deliveredRows: HubPackage[],
        returnRows: Awaited<ReturnType<typeof getSocietyPackageReturns>>,
      ) => {
        setDeliveredTodayCount(deliveredRows.filter((pkg) => isDeliveredToday(pkg)).length);
        // Returns tile = still need receive / shelf assign (not yet on shelf).
        setOpenReturnsCount(
          returnRows.filter((item) => {
            const status = (item.status ?? "").trim().toLowerCase();
            return status === "returnrequested" || status === "returnreceived";
          }).length,
        );
        setScheduledReturnPickupsCount(
          returnRows.filter((item) => {
            const status = (item.status ?? "").trim().toLowerCase();
            return (
              status === "returnrequested" &&
              Boolean(item.pickupWindowLabel?.trim() || item.pickupWindowStartUtc?.trim())
            );
          }).length,
        );
        // Fallback when society /packages omits ReturnShelved (older API).
        setReturnShelvedCount(
          returnRows.filter((item) => {
            const status = (item.status ?? "").trim().toLowerCase();
            return status === "returnshelved" || Boolean(item.shelfCode?.trim());
          }).length,
        );
      };

      // Fresh package cache: skip heavy society package/dispatched refetch; still refresh tile extras.
      if (cached && isStaffPackagesCacheFresh(societyId)) {
        void Promise.all([
          getSocietyDeliveredPackages(societyId).catch(() => [] as HubPackage[]),
          getSocietyPackageReturns(societyId).catch(() => []),
        ])
          .then(([deliveredRows, returnRows]) => {
            if (active) applyDeliveredAndReturns(deliveredRows, returnRows);
          })
          .catch(() => undefined);
        return () => {
          active = false;
          unsubscribe();
        };
      }

      // Society /packages used to omit Dispatched — still merge dedicated dispatched
      // + delivered endpoints so home tiles stay correct even before API deploy.
      void Promise.all([
        getSocietyPackages(societyId),
        getSocietyDispatchedPackages(societyId).catch(() => [] as HubPackage[]),
        getSocietyDeliveredPackages(societyId).catch(() => [] as HubPackage[]),
        getSocietyPackageReturns(societyId).catch(() => []),
      ])
        .then(([activeRows, dispatchedRows, deliveredRows, returnRows]) => {
          if (!active) return;
          const byId = new Map<string, HubPackage>();
          for (const row of activeRows) byId.set(row.id, row);
          for (const row of dispatchedRows) {
            byId.set(row.id, { ...row, status: row.status || "Dispatched" });
          }
          const merged = [...byId.values()];
          setCachedStaffPackages(societyId, merged);
          applyCounts(merged);
          applyDeliveredAndReturns(deliveredRows, returnRows);
        })
        .catch(() => undefined);
      return () => {
        active = false;
        unsubscribe();
      };
    }, [session?.userId, societyId]),
  );

  const receivedCount = useMemo(() => countByStatus(packages, "Received"), [packages]);
  // Intake Shelved + return ReturnShelved (package list), plus any return-API
  // shelved rows still missing from an older /packages response.
  const shelvedCount = useMemo(() => {
    const fromPackages = packages.filter(isStaffOnShelf);
    const returnShelvedInPackages = fromPackages.filter(
      (pkg) => (pkg.status ?? "").trim().toLowerCase() === "returnshelved",
    ).length;
    return fromPackages.length + Math.max(0, returnShelvedCount - returnShelvedInPackages);
  }, [packages, returnShelvedCount]);

  async function signOut() {
    for (const id of new Set(session?.societyIds ?? [societyId])) {
      if (id) {
        clearStaffPackagesCache(id);
        invalidateDispatchedPackagesCache(id);
      }
    }
    clearSocietiesCache();
    clearShelfInventoryCache();
    clearArrivalPhotoHeadersCache();
    await clearStaffSession();
    await tokenStorage.removeToken();
    resetToRoot(navigation, "Launch");
  }

  function openSettings() {
    Alert.alert(session?.username ?? "Staff", societyName, [
      { text: "Sign out", style: "destructive", onPress: () => void signOut() },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  return (
    <HubHomeLayout brand="SPH" subtitle={societyName} onSettings={openSettings}>
      <Text style={styles.flowHint}>Residential hub · inbound flow</Text>

      <HubTileRow>
        <HubTile
          title="Received"
          subtitle="Just arrived"
          icon="file-tray-outline"
          count={receivedCount}
          onPress={() => navigation.navigate("Inbox")}
        />
        <HubTile
          title="On shelf"
          icon="cube-outline"
          count={shelvedCount}
          onPress={() => navigation.navigate("Shelf")}
        />
      </HubTileRow>

      <HubTileRow>
        <HubTile
          title="Out for delivery"
          subtitle="Runner route"
          icon="map-outline"
          count={routeEligibleCount}
          onPress={() => navigation.navigate("Route")}
        />
        <HubTile
          title="Handover"
          subtitle="OTP / POD"
          icon="hand-left-outline"
          count={dispatchedCount}
          onPress={() => navigation.navigate("Hand")}
        />
      </HubTileRow>

      <HubTileRow>
        <HubTile
          title="Returns"
          subtitle={
            scheduledReturnPickupsCount > 0
              ? `${scheduledReturnPickupsCount} scheduled pickup${scheduledReturnPickupsCount === 1 ? "" : "s"}`
              : "Receive · return shelf"
          }
          icon="return-down-back-outline"
          count={openReturnsCount}
          hasNotification={openReturnsCount > 0}
          onPress={() => navigation.navigate("Returns")}
        />
        <HubTile
          title="Shelf map"
          subtitle="Find bay · tower"
          icon="grid-outline"
          onPress={() => navigation.navigate("Map")}
        />
      </HubTileRow>

      <HubTile
        wide
        title="Delivered today"
        subtitle="Completed handovers"
        icon="checkmark-done-outline"
        count={deliveredTodayCount}
        onPress={() => navigation.navigate("Done")}
      />

      <HubTile
        hero
        title="Scan"
        subtitle="Receive · shelf · match resident"
        icon="qr-code-outline"
        onPress={() => navigation.navigate("Scan")}
      />

      <View style={styles.footerNote}>
        <Text style={styles.footerText}>
          {session?.username ? `Signed in as ${session.username}` : "Staff"}
        </Text>
      </View>
    </HubHomeLayout>
  );
}

const styles = StyleSheet.create({
  flowHint: {
    color: hubColors.textMuted,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  footerNote: {
    marginTop: 4,
    alignItems: "center",
  },
  footerText: {
    color: hubColors.textMuted,
    fontSize: 11,
  },
});
