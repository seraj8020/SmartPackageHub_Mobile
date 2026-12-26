import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/shared/theme/colors";

type Props = {
  onBack: () => void;
  packageLabel?: string;
  reasonLabel?: string;
  note?: string;
  pickupWindowLabel?: string;
  photoUris?: string[];
  photoUploadError?: string;
};

export function ReturnRequestedConfirm({
  onBack,
  packageLabel,
  reasonLabel,
  note,
  pickupWindowLabel,
  photoUris,
  photoUploadError,
}: Props) {
  const insets = useSafeAreaInsets();
  const photos = photoUris ?? [];

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.hero}>
        <Text style={styles.title}>Return requested</Text>
        <Text style={styles.subtitle}>We’ll notify society staff</Text>
      </View>
      <View style={styles.content}>
        <View style={styles.card}>
          <Ionicons name="checkmark-outline" size={36} color={colors.primary} />
          <Text style={styles.heading}>Request received</Text>
          <Text style={styles.body}>
            {pickupWindowLabel
              ? `Staff has been notified to collect your parcel during ${pickupWindowLabel}.`
              : "Staff will guide pickup/drop at the hub desk."}
          </Text>
          <Text style={styles.badge}>Return requested</Text>
        </View>
        {(packageLabel || reasonLabel || pickupWindowLabel || note || photos.length > 0 || photoUploadError) ? (
          <View style={styles.summaryCard}>
            {packageLabel ? (
              <>
                <Text style={styles.label}>Package</Text>
                <Text style={styles.value}>{packageLabel}</Text>
              </>
            ) : null}
            {pickupWindowLabel ? (
              <>
                <Text style={[styles.label, styles.spacedLabel]}>Pickup time</Text>
                <Text style={styles.pickupValue}>{pickupWindowLabel}</Text>
              </>
            ) : null}
            {reasonLabel ? (
              <>
                <Text style={[styles.label, styles.spacedLabel]}>Return reason</Text>
                <Text style={styles.value}>{reasonLabel}</Text>
              </>
            ) : null}
            {note ? (
              <>
                <Text style={[styles.label, styles.spacedLabel]}>Note</Text>
                <Text style={styles.note}>{note}</Text>
              </>
            ) : null}
            {photos.length ? (
              <>
                <Text style={[styles.label, styles.spacedLabel]}>Photos</Text>
                <Text style={styles.note}>{photos.length} attached</Text>
                <View style={styles.photoRow}>
                  {photos.map((uri, index) => (
                    <Image
                      key={`${uri}-${index}`}
                      source={{ uri }}
                      style={styles.thumb}
                      accessibilityLabel={`Return photo ${index + 1}`}
                    />
                  ))}
                </View>
              </>
            ) : null}
            {photoUploadError ? <Text style={styles.warning}>{photoUploadError}</Text> : null}
          </View>
        ) : null}
        <View style={styles.noticeCard}>
          <Text style={styles.noticeBody}>Return request received. Staff will guide pickup/drop.</Text>
        </View>
        <Pressable onPress={onBack} style={styles.backButton} accessibilityRole="button">
          <Text style={styles.backButtonText}>Back to history</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  hero: { backgroundColor: colors.primary, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 18 },
  title: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  subtitle: { marginTop: 5, color: "rgba(255,255,255,0.58)", fontSize: 12 },
  content: { padding: 16 },
  card: { minHeight: 190, padding: 20, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  heading: { marginTop: 8, color: colors.primary, fontSize: 15, fontWeight: "800" },
  body: { marginTop: 8, color: "#526477", fontSize: 12, textAlign: "center", fontFamily: "monospace" },
  badge: { marginTop: 13, color: "#E11D48", fontSize: 10, fontWeight: "800", borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "#FECDD3", backgroundColor: "#FFF1F2", paddingHorizontal: 10, paddingVertical: 5 },
  summaryCard: { marginTop: 10, padding: 14, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  label: { color: colors.textMuted, fontSize: 10, fontWeight: "800", letterSpacing: 0.9, textTransform: "uppercase" },
  spacedLabel: { marginTop: 14 },
  value: { marginTop: 4, color: colors.text, fontSize: 14, fontWeight: "700" },
  pickupValue: { marginTop: 4, color: "#0369A1", fontSize: 14, fontWeight: "800" },
  note: { marginTop: 4, color: colors.text, fontSize: 13, lineHeight: 18 },
  photoRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  thumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: "#E5E7EB" },
  warning: { marginTop: 12, color: "#92400E", fontSize: 12, lineHeight: 17 },
  noticeCard: { marginTop: 10, padding: 14, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  noticeBody: { color: colors.primary, fontSize: 12, lineHeight: 18 },
  backButton: { marginTop: 10, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  backButtonText: { color: colors.primary, fontSize: 13, fontWeight: "800" },
});
