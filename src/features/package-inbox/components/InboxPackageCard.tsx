import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { HubPackage } from "@/shared/services/packageApi";
import {
  ensureArrivalPhotoHeaders,
  getArrivalPhotoHeadersSync,
  residentArrivalThumbUrl,
} from "@/features/package-inbox/services/arrivalPhotoHeaders";
import { colors } from "@/shared/theme/colors";
import { formatDisplayTimestamp } from "@/shared/utils/formatDisplayTimestamp";
import { getPackageOverdueInfo } from "@/features/package-inbox/utils/residentPackageStatus";

type Props = {
  pkg: HubPackage;
  residentId: string;
  /** Pre-resolved once for the list — avoids N× SecureStore reads per card. */
  photoHeaders?: Record<string, string>;
  onPress: () => void;
};

function preferenceChip(pkg: HubPackage): { text: string; styleKey: "violet" | "green" | "amber" } | null {
  if (pkg.preferredDeliveryMethod === "CounterPickup") {
    return { text: "Counter pickup", styleKey: "violet" };
  }
  if (pkg.preferredDeliveryMethod === "DoorDelivery" && pkg.deliverySlotLabel) {
    return {
      text:
        pkg.deliverySlotStatus === "default"
          ? `Door delivery · default ${pkg.deliverySlotLabel}`
          : `Door delivery · ${pkg.deliverySlotLabel}`,
      styleKey: pkg.deliverySlotStatus === "default" ? "amber" : "green",
    };
  }
  if (pkg.deliverySlotLabel) {
    return {
      text:
        pkg.deliverySlotStatus === "default"
          ? `Default door ${pkg.deliverySlotLabel}`
          : `Door ${pkg.deliverySlotLabel}`,
      styleKey: pkg.deliverySlotStatus === "default" ? "amber" : "green",
    };
  }
  return null;
}

export function InboxPackageCard({ pkg, residentId, photoHeaders: sharedHeaders, onPress }: Props) {
  const overdueInfo = getPackageOverdueInfo(pkg);
  const pref = preferenceChip(pkg);
  // Derive URL on render so Image can mount in the same frame as package text.
  const photoUrl = residentArrivalThumbUrl(pkg, residentId);
  const syncHeaders = sharedHeaders ?? getArrivalPhotoHeadersSync();
  const [localHeaders, setLocalHeaders] = useState<Record<string, string> | undefined>();
  const [photoFailed, setPhotoFailed] = useState(false);
  const photoHeaders = syncHeaders ?? localHeaders;

  useEffect(() => {
    setPhotoFailed(false);
  }, [pkg.id, pkg.arrivalPhotoUrl, pkg.hasArrivalPhoto, residentId]);

  useEffect(() => {
    if (!photoUrl || photoHeaders) return;
    let active = true;
    void ensureArrivalPhotoHeaders().then((headers) => {
      if (active) setLocalHeaders(headers);
    });
    return () => {
      active = false;
    };
  }, [photoUrl, photoHeaders]);

  const tracking =
    (pkg.courierAwb?.trim() || pkg.tracking?.trim() || pkg.trackingNumber?.trim() || "").trim();
  const trackingLabel = pkg.courierAwb?.trim()
    ? `AWB ${pkg.courierAwb.trim()}`
    : tracking
      ? `Tracking ${tracking}`
      : null;
  const dims =
    pkg.lengthCm || pkg.widthCm || pkg.heightCm
      ? `${pkg.lengthCm ?? "—"} × ${pkg.widthCm ?? "—"} × ${pkg.heightCm ?? "—"} cm`
      : null;

  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={styles.thumbWrap}>
        {photoUrl && photoHeaders && !photoFailed ? (
          <Image
            source={{ uri: photoUrl, headers: photoHeaders }}
            style={styles.thumb}
            resizeMode="cover"
            onError={() => setPhotoFailed(true)}
          />
        ) : (
          <View style={[styles.thumb, styles.thumbPlaceholder]}>
            <Ionicons
              name={pkg.hasArrivalPhoto ? "image-outline" : "cube-outline"}
              size={28}
              color="#9CA3AF"
            />
          </View>
        )}
      </View>

      <View style={styles.body}>
        <View style={styles.topRow}>
          <Text style={styles.courier} numberOfLines={1}>
            {pkg.courier ?? "Courier"}
          </Text>
          <Text style={styles.receivedAt}>{formatDisplayTimestamp(pkg.receivedAt)}</Text>
        </View>

        {trackingLabel ? (
          <Text style={styles.title} numberOfLines={1}>
            {trackingLabel}
          </Text>
        ) : (
          <Text style={styles.title} numberOfLines={1}>
            {pkg.recipientName || "Package"}
          </Text>
        )}

        {(pkg.category || pkg.weight || dims) ? (
          <Text style={styles.meta} numberOfLines={2}>
            {[pkg.category, pkg.weight || null, dims ? `Dims ${dims}` : null]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        ) : null}

        <View style={styles.chips}>
          {overdueInfo.isOverdue ? (
            <Text style={styles.overdueChip}>
              Overdue · {overdueInfo.overdueDays > 0 ? `${overdueInfo.overdueDays}d` : `${overdueInfo.heldHours}h`}
            </Text>
          ) : null}
          {(pkg.status ?? "Shelved") === "Dispatched" ? (
            <Text style={styles.dispatchedChip}>Out for delivery</Text>
          ) : (
            <Text style={styles.shelvedChip}>Shelved</Text>
          )}
          {pkg.isDamaged ? <Text style={styles.damageChip}>Damaged</Text> : null}
          {pkg.authorizedCollectorName ? (
            <Text style={styles.collectorChip}>Collector: {pkg.authorizedCollectorName}</Text>
          ) : null}
          {pkg.isCod ? (
            <Text style={styles.codChip}>
              COD
              {pkg.codAmount != null ? ` ₹${pkg.codAmount}` : ""}
            </Text>
          ) : null}
          {pref ? (
            <Text
              style={[
                styles.prefChip,
                pref.styleKey === "violet"
                  ? styles.prefViolet
                  : pref.styleKey === "amber"
                    ? styles.prefAmber
                    : styles.prefGreen,
              ]}
            >
              {pref.text}
            </Text>
          ) : (
            <Text style={styles.bookChip}>Book delivery</Text>
          )}
        </View>
      </View>

      <Ionicons name="chevron-forward" size={16} color="#D1D5DB" style={styles.chevron} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.packageCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.packageCardBorder,
    padding: 10,
    marginBottom: 8,
    gap: 10,
  },
  thumbWrap: { width: 72, height: 72 },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: 10,
    backgroundColor: "#E5E7EB",
  },
  thumbPlaceholder: { alignItems: "center", justifyContent: "center" },
  body: { flex: 1, minWidth: 0 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  courier: { flex: 1, fontSize: 12, fontWeight: "700", color: colors.primary },
  receivedAt: { fontSize: 10, color: "#9CA3AF", fontWeight: "600" },
  title: { marginTop: 2, fontSize: 14, fontWeight: "800", color: colors.text },
  meta: { marginTop: 2, fontSize: 11, color: "#6B7280" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 6 },
  shelvedChip: {
    fontSize: 10,
    fontWeight: "800",
    color: colors.primary,
    backgroundColor: "#E8EEF4",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  dispatchedChip: {
    fontSize: 10,
    fontWeight: "800",
    color: "#B45309",
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  overdueChip: {
    fontSize: 10,
    fontWeight: "800",
    color: "#BE123C",
    backgroundColor: "#FFE4E6",
    borderColor: "#FECDD3",
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  damageChip: {
    fontSize: 10,
    fontWeight: "800",
    color: "#991B1B",
    backgroundColor: "#FEF2F2",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  collectorChip: {
    fontSize: 10,
    fontWeight: "800",
    color: "#047857",
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  codChip: {
    fontSize: 10,
    fontWeight: "800",
    color: "#92400E",
    backgroundColor: "#FFFBEB",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  bookChip: {
    fontSize: 10,
    fontWeight: "800",
    color: "#065F46",
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  prefChip: {
    fontSize: 10,
    fontWeight: "800",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  prefViolet: { color: "#5B21B6", backgroundColor: "#F5F3FF" },
  prefAmber: { color: "#92400E", backgroundColor: "#FFFBEB" },
  prefGreen: { color: "#065F46", backgroundColor: "#ECFDF5" },
  chevron: { marginLeft: 2 },
});
