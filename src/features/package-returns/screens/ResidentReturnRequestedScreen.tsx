import { useEffect } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import type { ResidentStackParamList } from "@/app/navigation/types";
import { colors } from "@/shared/theme/colors";
import { deleteTemporaryUploadFile } from "@/shared/utils/compressImageForUpload";

type Props = NativeStackScreenProps<ResidentStackParamList, "ReturnRequested">;

export function ResidentReturnRequestedScreen({ navigation, route }: Props) {
  const { packageLabel, reasonLabel, note, photoUris, temporaryPhotoUris, photoUploadError } = route.params;
  const photos = photoUris ?? [];

  useEffect(() => {
    const temps = temporaryPhotoUris ?? [];
    if (!temps.length) return undefined;
    return () => {
      void Promise.all(temps.map((uri) => deleteTemporaryUploadFile(uri, true)));
    };
  }, [temporaryPhotoUris]);

  return (
    <View style={styles.root}>
      <View style={styles.content}>
        <View style={styles.iconWrap}><Ionicons name="checkmark" size={34} color="#047857" /></View>
        <Text style={styles.title}>Return request received</Text>
        <Text style={styles.body}>
          Staff will receive your parcel at the hub return rack and hold it for courier pickup.
        </Text>

        <View style={styles.summary}>
          <Text style={styles.label}>Package</Text>
          <Text style={styles.value}>{packageLabel}</Text>
          <Text style={[styles.label, styles.reasonLabel]}>Return reason</Text>
          <Text style={styles.value}>{reasonLabel}</Text>
          {note ? <><Text style={[styles.label, styles.reasonLabel]}>Note</Text><Text style={styles.note}>{note}</Text></> : null}
          {photos.length ? (
            <>
              <Text style={[styles.label, styles.reasonLabel]}>Photos</Text>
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

        <Pressable onPress={() => navigation.navigate("History")} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>Back to history</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: 24, alignItems: "center" },
  iconWrap: { width: 68, height: 68, borderRadius: 34, alignItems: "center", justifyContent: "center", backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#A7F3D0", marginTop: 20 },
  title: { marginTop: 16, color: colors.primary, fontSize: 19, fontWeight: "800", textAlign: "center" },
  body: { marginTop: 8, color: colors.textMuted, fontSize: 13, lineHeight: 19, textAlign: "center" },
  summary: { alignSelf: "stretch", marginTop: 24, padding: 16, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  label: { color: colors.textMuted, fontSize: 10, fontWeight: "800", letterSpacing: 0.9, textTransform: "uppercase" },
  value: { marginTop: 4, color: colors.text, fontSize: 14, fontWeight: "700" },
  reasonLabel: { marginTop: 15 },
  note: { marginTop: 4, color: colors.text, fontSize: 13, lineHeight: 18 },
  photoRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  thumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: "#E5E7EB" },
  warning: { marginTop: 14, color: "#92400E", fontSize: 12, lineHeight: 17 },
  button: { alignSelf: "stretch", minHeight: 48, marginTop: 20, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
  buttonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
});
