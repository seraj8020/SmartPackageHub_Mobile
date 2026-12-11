import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { HubPackage } from "@/shared/services/packageApi";
import { colors } from "@/shared/theme/colors";

const REMINDER_INTERVAL_MS = 24 * 60 * 60 * 1000;

type Props = { packages: HubPackage[]; onDismiss: () => void };

function formatLastScheduledReminder(pkg: HubPackage): string {
  const assignedAt = Date.parse(pkg.shelfAssignedAtUtc ?? pkg.receivedAt);
  if (!Number.isFinite(assignedAt)) return "Unavailable";

  const intervals = Math.floor((Date.now() - assignedAt) / REMINDER_INTERVAL_MS);
  if (intervals < 1) return "Unavailable";

  return new Date(assignedAt + intervals * REMINDER_INTERVAL_MS).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function OverdueCollectionDialog({ packages, onDismiss }: Props) {
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.top}>
            <View style={styles.icon}><Ionicons name="cube-outline" size={19} color={colors.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Packages waiting for collection</Text>
              <Text style={styles.body}>These packages have been waiting at the hub for more than 24 hours.</Text>
            </View>
          </View>
          <View style={styles.list}>
            {packages.map((pkg) => (
              <View key={pkg.id} style={styles.packageItem}>
                <Text style={styles.item}>
                  • {pkg.courier} / {pkg.pkgNumber ?? pkg.tracking}{pkg.shelfCode ? ` · shelf ${pkg.shelfCode}` : ""}
                </Text>
                <Text style={styles.reminderTime}>
                  Most recent reminder scheduled: {formatLastScheduledReminder(pkg)}
                </Text>
              </View>
            ))}
          </View>
          <Pressable onPress={onDismiss} style={styles.close}><Text style={styles.closeText}>Close</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end", padding: 16 },
  sheet: { backgroundColor: colors.surface, borderRadius: 18, padding: 16 },
  top: { flexDirection: "row", gap: 12 },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.primaryMuted, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 14, fontWeight: "800", color: colors.primary },
  body: { marginTop: 4, fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  list: { marginTop: 14, padding: 12, borderRadius: 12, backgroundColor: "#F9FAFB" },
  packageItem: { marginBottom: 8 },
  item: { fontSize: 12, color: "#4B5563", lineHeight: 20 },
  reminderTime: { marginLeft: 12, fontSize: 11, color: colors.textMuted, lineHeight: 16 },
  close: { marginTop: 14, paddingVertical: 12, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center" },
  closeText: { color: "#fff", fontSize: 12, fontWeight: "800" },
});
