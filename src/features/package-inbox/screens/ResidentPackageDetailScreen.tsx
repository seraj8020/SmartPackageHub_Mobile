import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { ResidentStackParamList } from "@/app/navigation/types";
import { getResidentSession } from "@/features/authentication/services/sessionStorage";
import { RequestReturnPanel } from "@/features/package-returns/components/RequestReturnPanel";
import { getReturnRequestEligibility, isDeliveredLifecycleStatus } from "@/features/package-returns/utils/residentReturnEligibility";
import { formatReturnPickupWindowDisplay } from "@/features/package-returns/utils/returnPickupWindows";
import { formatPackageReturnReason } from "@/features/package-returns/utils/returnReasonLabels";
import {
  arrivalPhotoRequestHeaders,
  damagePhotoRequestHeaders,
  getResidentPackageDetail,
  refreshArrivalPhotoUrl,
  refreshDamagePhotoUrl,
  type ResidentPackageDetail,
} from "@/shared/services/packageApi";
import { API, authTokenHeader } from "@/shared/services/apiClient";
import { colors } from "@/shared/theme/colors";
import { formatDisplayTimestamp } from "@/shared/utils/formatDisplayTimestamp";
import {
  formatOverdueBadgeDuration,
  formatOverdueWaitingDuration,
  getPackageOverdueInfo,
} from "@/features/package-inbox/utils/residentPackageStatus";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = NativeStackScreenProps<ResidentStackParamList, "PackageDetail">;
type Nav = NativeStackNavigationProp<ResidentStackParamList, "PackageDetail">;

type PhotoBlockProps = {
  title: string;
  url?: string;
  headers?: Record<string, string>;
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
  onError: () => void;
  note?: string;
};

function PhotoBlock({ title, url, headers, failed, retrying, onRetry, onError, note }: PhotoBlockProps) {
  return (
    <View style={styles.damageSection}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.card}>
        {url && !failed ? (
          <Image
            source={{ uri: url, headers }}
            style={styles.photo}
            resizeMode="cover"
            onError={onError}
          />
        ) : (
          <View style={[styles.photo, styles.placeholder]}>
            <Ionicons name="image-outline" size={27} color="#8A97A6" />
            <Text style={styles.placeholderText}>Photo unavailable</Text>
            <Pressable onPress={onRetry} disabled={retrying} style={styles.retry}>
              <Text style={styles.retryText}>{retrying ? "Retrying…" : "Retry photo"}</Text>
            </Pressable>
          </View>
        )}
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>
    </View>
  );
}

export function ResidentPackageDetailScreen({ route }: Props) {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { pkg } = route.params;
  const [detail, setDetail] = useState<ResidentPackageDetail | null>(null);
  const [arrivalUrl, setArrivalUrl] = useState<string | undefined>();
  const [damageUrl, setDamageUrl] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [arrivalFailed, setArrivalFailed] = useState(false);
  const [damageFailed, setDamageFailed] = useState(false);
  const [arrivalHeaders, setArrivalHeaders] = useState<Record<string, string> | undefined>();
  const [damageHeaders, setDamageHeaders] = useState<Record<string, string> | undefined>();
  const [retryingArrival, setRetryingArrival] = useState(false);
  const [retryingDamage, setRetryingDamage] = useState(false);
  const [returnPhotoHeaders, setReturnPhotoHeaders] = useState<Record<string, string>>({});
  const [ownerResidentId, setOwnerResidentId] = useState(pkg.residentId ?? "");

  const reloadDetail = useCallback(async (ownerId: string) => {
    const result = await getResidentPackageDetail(ownerId, pkg.id);
    setOwnerResidentId(ownerId);
    setDetail(result);
    setArrivalUrl(result.arrivalPhotoUrl);
    setDamageUrl(result.damagePhotoUrl);
    setArrivalHeaders(
      result.arrivalPhotoUrl ? await arrivalPhotoRequestHeaders(result.arrivalPhotoUrl) : undefined,
    );
    setDamageHeaders(
      result.damagePhotoUrl ? await damagePhotoRequestHeaders(result.damagePhotoUrl) : undefined,
    );
    setArrivalFailed(false);
    setDamageFailed(Boolean(result.isDamaged && !result.damagePhotoUrl));
  }, [pkg.id]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getResidentSession().then(async (session) => {
        if (!session) {
          if (active) {
            setDetail(pkg as ResidentPackageDetail);
            setArrivalUrl(pkg.arrivalPhotoUrl);
            setDamageUrl(pkg.damagePhotoUrl);
            setArrivalHeaders(
              pkg.arrivalPhotoUrl
                ? await arrivalPhotoRequestHeaders(pkg.arrivalPhotoUrl)
                : undefined,
            );
            setDamageHeaders(
              pkg.damagePhotoUrl
                ? await damagePhotoRequestHeaders(pkg.damagePhotoUrl)
                : undefined,
            );
            setArrivalFailed(false);
            setDamageFailed(Boolean(pkg.isDamaged && !pkg.damagePhotoUrl));
            setLoading(false);
          }
          return;
        }
        try {
          if (!active) return;
          await reloadDetail(session.residentId);
        } catch {
          if (active) {
            setDetail(pkg as ResidentPackageDetail);
            setArrivalUrl(pkg.arrivalPhotoUrl);
            setDamageUrl(pkg.damagePhotoUrl);
            setArrivalHeaders(
              pkg.arrivalPhotoUrl
                ? await arrivalPhotoRequestHeaders(pkg.arrivalPhotoUrl)
                : undefined,
            );
            setDamageHeaders(
              pkg.damagePhotoUrl
                ? await damagePhotoRequestHeaders(pkg.damagePhotoUrl)
                : undefined,
            );
            setDamageFailed(Boolean(pkg.isDamaged && !pkg.damagePhotoUrl));
          }
        } finally {
          if (active) setLoading(false);
        }
      });
      return () => {
        active = false;
      };
    }, [pkg, reloadDetail]),
  );

  useEffect(() => { void authTokenHeader().then(setReturnPhotoHeaders); }, []);

  const retryArrival = useCallback(async () => {
    setRetryingArrival(true);
    try {
      const session = await getResidentSession();
      if (!session) throw new Error("Please sign in again to load the arrival photo.");
      const freshUrl = await refreshArrivalPhotoUrl(session.residentId, pkg.id);
      setArrivalUrl(freshUrl);
      setArrivalHeaders(await arrivalPhotoRequestHeaders(freshUrl));
      setArrivalFailed(false);
    } catch {
      setArrivalFailed(true);
    } finally {
      setRetryingArrival(false);
    }
  }, [pkg.id]);

  const retryDamage = useCallback(async () => {
    setRetryingDamage(true);
    try {
      const session = await getResidentSession();
      if (!session) throw new Error("Please sign in again to load the damage photo.");
      const freshUrl = await refreshDamagePhotoUrl(session.residentId, pkg.id);
      setDamageUrl(freshUrl);
      setDamageHeaders(await damagePhotoRequestHeaders(freshUrl));
      setDamageFailed(false);
    } catch {
      setDamageFailed(true);
    } finally {
      setRetryingDamage(false);
    }
  }, [pkg.id]);

  const current = detail ?? pkg;
  const overdueInfo = getPackageOverdueInfo(current);
  const showArrival =
    Boolean(arrivalUrl) || arrivalFailed || Boolean(current.hasArrivalPhoto);
  const showDamage = Boolean(current.isDamaged);
  const hasCollector = Boolean(current.authorizedCollectorName);
  const returnEligibility = getReturnRequestEligibility({
    status: current.status,
    returnStatus: current.returnStatus,
    deliveredAt: current.deliveredAt,
    treatBlankAsDelivered: false,
  });
  const isDeliveredLifecycle =
    isDeliveredLifecycleStatus(current.status);
  const showStoredReturn =
    returnEligibility.alreadyRequested || Boolean(current.returnReason);

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.page, { paddingBottom: Math.max(insets.bottom, 16) + 18 }]}>
        <View style={styles.hero}>
          <Text style={styles.tracking}>{pkg.pkgNumber || pkg.tracking}</Text>
          <Text style={styles.meta}>
            {pkg.courier} · {pkg.tracking}
          </Text>
        </View>
        <View style={styles.statusRow}>
          <Text style={styles.status}>{current.status ?? "Shelved"}</Text>
          {overdueInfo.isOverdue ? (
            <Text style={styles.overdueBadge}>
              Overdue · {formatOverdueBadgeDuration(overdueInfo)}
            </Text>
          ) : null}
          {current.isDamaged ? <Text style={styles.damaged}>Damaged on arrival</Text> : null}
          {hasCollector ? <Text style={styles.collectorBadge}>Authorized collector</Text> : null}
        </View>
        {overdueInfo.isOverdue ? (
          <View style={styles.overdueGuidanceCard} accessibilityRole="alert">
            <View style={styles.overdueGuidanceHeader}>
              <Ionicons name="alert-circle" size={18} color="#BE123C" />
              <Text style={styles.overdueGuidanceTitle}>Overdue for pickup</Text>
            </View>
            <Text style={styles.overdueGuidanceDuration}>
              Waiting at the hub for {formatOverdueWaitingDuration(overdueInfo)}.
            </Text>
            <Text style={styles.overdueGuidanceBody}>
              Collect it from the hub desk or schedule door delivery below.
            </Text>
          </View>
        ) : null}
        {loading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : null}

        {!loading && showArrival ? (
          <PhotoBlock
            title="Arrival photo"
            url={arrivalUrl}
            headers={arrivalHeaders}
            failed={arrivalFailed || !arrivalUrl}
            retrying={retryingArrival}
            onRetry={() => void retryArrival()}
            onError={() => setArrivalFailed(true)}
          />
        ) : null}

        {!loading && showDamage ? (
          <PhotoBlock
            title="Hub intake note"
            url={damageUrl}
            headers={damageHeaders}
            failed={damageFailed || !damageUrl}
            retrying={retryingDamage}
            onRetry={() => void retryDamage()}
            onError={() => setDamageFailed(true)}
            note={current.damageNote}
          />
        ) : null}

        {!loading && hasCollector ? (
          <View style={styles.collectorSummary}>
            <Text style={styles.sectionTitle}>Authorized collector</Text>
            <View style={styles.card}>
              <Text style={styles.collectorActive}>
                {current.authorizedCollectorName}
                {current.authorizedCollectorPhone ? ` · ${current.authorizedCollectorPhone}` : ""}
              </Text>
              {current.authorizedCollectorNote ? (
                <Text style={styles.note}>{current.authorizedCollectorNote}</Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {!loading && (detail?.deliveryScheduleHistory?.length ?? 0) > 0 ? (
          <View style={styles.scheduleHistory}>
            <Text style={styles.sectionTitle}>Delivery schedule history</Text>
            <View style={styles.card}>
              {detail!.deliveryScheduleHistory!.map((item) => (
                <View key={item.id} style={styles.historyRow}>
                  <View style={styles.historyTop}>
                    <Text style={styles.historyAction}>{item.action}</Text>
                    {item.isCurrent ? <Text style={styles.historyCurrent}>Current</Text> : null}
                  </View>
                  <Text style={styles.historyLabel}>
                    {item.label || "Door window"}
                    {item.windowStart
                      ? ` · ${new Date(item.windowStart).toLocaleString(undefined, {
                          day: "numeric",
                          month: "short",
                          hour: "numeric",
                          minute: "2-digit",
                        })}`
                      : ""}
                  </Text>
                  <Text style={styles.historyMeta}>
                    {item.cancelledAtUtc
                      ? `Changed ${new Date(item.cancelledAtUtc).toLocaleString()}`
                      : `Set ${new Date(item.createdAtUtc).toLocaleString()}`}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {!loading && showStoredReturn ? (
          <View style={styles.returnSummary}>
            <Text style={styles.sectionTitle}>Your return request</Text>
            <View style={styles.card}>
              {(() => {
                const pickupLabel = formatReturnPickupWindowDisplay({
                  pickupWindowStartUtc: current.returnPickupWindowStartUtc,
                  pickupWindowEndUtc: current.returnPickupWindowEndUtc,
                  pickupWindowLabel: current.returnPickupWindowLabel,
                });
                return pickupLabel ? (
                  <Text style={styles.returnPickup}>Scheduled pickup · {pickupLabel}</Text>
                ) : null;
              })()}
              <Text style={styles.returnReason}>
                {formatPackageReturnReason(current.returnReason)}
              </Text>
              {current.returnNote ? <Text style={styles.note}>{current.returnNote}</Text> : null}
              {current.returnPhotos?.length ? (
                <View style={styles.returnPhotos}>
                  {current.returnPhotos.map((photo) => {
                    const ownerId = ownerResidentId || current.residentId || "";
                    const proxyUri = ownerId
                      ? `${API}/residents/${encodeURIComponent(ownerId)}/packages/${encodeURIComponent(current.id)}/return-photos/${encodeURIComponent(photo.id)}`
                      : "";
                    const uri = photo.photoUrl || proxyUri;
                    if (!uri) return null;
                    return (
                      <Image
                        key={photo.id}
                        source={{
                          uri,
                          ...(photo.photoUrl ? {} : { headers: returnPhotoHeaders }),
                        }}
                        style={styles.returnPhoto}
                        accessibilityLabel="Return evidence photo"
                      />
                    );
                  })}
                </View>
              ) : null}
              {current.returnRequestedAt ? (
                <Text style={styles.returnMeta}>
                  Requested {formatDisplayTimestamp(current.returnRequestedAt)}
                </Text>
              ) : null}
              {current.returnStatus ? (
                <Text style={styles.returnMeta}>Status · {current.returnStatus}</Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {!loading && isDeliveredLifecycle && !showStoredReturn ? (
          <RequestReturnPanel
            eligibility={returnEligibility}
            onRequest={() =>
              navigation.navigate("ReturnRequest", {
                packageId: pkg.id,
                packageLabel: pkg.pkgNumber || pkg.tracking || pkg.courier,
              })
            }
          />
        ) : null}

        {!isDeliveredLifecycle ? (
          <>
            <Pressable
              style={styles.primaryAction}
              onPress={() => navigation.navigate("AuthorizeCollector", { pkg: current })}
            >
              <Text style={styles.primaryActionText}>
                {hasCollector ? "Manage authorized collector" : "Authorize someone to collect"}
              </Text>
            </Pressable>

            <Pressable
              style={styles.deliveryButton}
              onPress={() => navigation.navigate("DeliveryPreference", { pkg: current })}
            >
              <Text style={styles.deliveryText}>
                {current.deliverySlotStatus === "booked" || current.deliverySlotLabel
                  ? "Change door delivery schedule"
                  : "Schedule door delivery"}
              </Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  page: { flexGrow: 1, backgroundColor: colors.background },
  hero: { backgroundColor: colors.primary, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 18 },
  tracking: { color: "#fff", fontSize: 17, fontWeight: "800" },
  meta: { color: "#C3D2E0", fontSize: 11, marginTop: 5 },
  statusRow: {
    marginHorizontal: 16,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  status: {
    color: "#1551BA",
    backgroundColor: "#EFF6FF",
    borderColor: "#BFDBFE",
    overflow: "hidden",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 10,
    fontWeight: "700",
  },
  damaged: {
    color: "#A65B00",
    backgroundColor: "#FFFBEB",
    borderColor: "#FDE68A",
    overflow: "hidden",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 10,
    fontWeight: "700",
  },
  overdueBadge: {
    color: "#BE123C",
    backgroundColor: "#FFE4E6",
    borderColor: "#FECDD3",
    overflow: "hidden",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 10,
    fontWeight: "700",
  },
  overdueGuidanceCard: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#FECDD3",
    gap: 4,
  },
  overdueGuidanceHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  overdueGuidanceTitle: {
    color: "#BE123C",
    fontSize: 13,
    fontWeight: "800",
  },
  overdueGuidanceDuration: {
    color: "#881337",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 17,
  },
  overdueGuidanceBody: {
    color: "#9F1239",
    fontSize: 12,
    lineHeight: 17,
  },
  collectorBadge: {
    color: "#047857",
    backgroundColor: "#ECFDF5",
    borderColor: "#BBF7D0",
    overflow: "hidden",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 10,
    fontWeight: "700",
  },
  card: {
    marginHorizontal: 16,
    marginTop: 10,
    padding: 14,
    backgroundColor: "#fff",
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
  },
  loading: { marginTop: 20 },
  damageSection: { marginTop: 16 },
  collectorSummary: { marginTop: 16 },
  returnSummary: { marginTop: 16 },
  scheduleHistory: { marginTop: 16 },
  historyRow: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 3,
  },
  historyTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  historyAction: { fontSize: 12, fontWeight: "700", color: colors.primary },
  historyCurrent: {
    fontSize: 10,
    fontWeight: "700",
    color: "#047857",
    backgroundColor: "#ECFDF5",
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  historyLabel: { fontSize: 13, fontWeight: "600", color: colors.text },
  historyMeta: { fontSize: 11, color: colors.textMuted },
  sectionTitle: {
    marginHorizontal: 16,
    marginBottom: 1,
    color: colors.primary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  collectorActive: { color: "#166534", fontSize: 13, fontWeight: "700" },
  returnPickup: { color: "#0369A1", fontSize: 12, fontWeight: "800", marginBottom: 6 },
  returnReason: { color: colors.text, fontSize: 13, fontWeight: "700" },
  returnMeta: { color: colors.textMuted, fontSize: 11, marginTop: 6 },
  photo: { width: "100%", height: 220, borderRadius: 10, backgroundColor: "#E7EBEF", marginBottom: 8 },
  placeholder: { alignItems: "center", justifyContent: "center", padding: 6 },
  placeholderText: { color: "#697586", fontSize: 9, textAlign: "center", marginTop: 2 },
  retry: { paddingVertical: 6, paddingHorizontal: 8 },
  retryText: { color: colors.primary, fontSize: 11, fontWeight: "700" },
  note: { color: colors.textMuted, fontSize: 11, lineHeight: 16, marginTop: 6 },
  returnPhotos: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  returnPhoto: { width: 82, height: 82, borderRadius: 9, backgroundColor: "#E7EBEF" },
  primaryAction: {
    marginHorizontal: 16,
    marginTop: 16,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: colors.primary,
  },
  primaryActionText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  deliveryButton: {
    marginHorizontal: 16,
    marginTop: 10,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    borderColor: colors.border,
    borderWidth: 1,
    backgroundColor: "#fff",
  },
  deliveryText: { color: colors.primary, fontWeight: "800", fontSize: 14 },
});
