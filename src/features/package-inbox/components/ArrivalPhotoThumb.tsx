import { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { HubPackage } from "@/shared/services/packageApi";
import {
  ensureArrivalPhotoHeaders,
  getArrivalPhotoHeadersSync,
  staffArrivalThumbUrl,
} from "@/features/package-inbox/services/arrivalPhotoHeaders";

type Props = {
  pkg: Pick<HubPackage, "id" | "hasArrivalPhoto" | "arrivalPhotoUrl">;
  size?: number;
  /** Pre-resolved once for the list — avoids N× auth-header work before Image mounts. */
  photoHeaders?: Record<string, string>;
};

/** Gated thumbnail — only requests image bytes when hasArrivalPhoto is true. */
export function ArrivalPhotoThumb({ pkg, size = 64, photoHeaders: sharedHeaders }: Props) {
  const photoUrl = staffArrivalThumbUrl(pkg);
  const syncHeaders = sharedHeaders ?? getArrivalPhotoHeadersSync();
  const [localHeaders, setLocalHeaders] = useState<Record<string, string> | undefined>();
  const [photoFailed, setPhotoFailed] = useState(false);
  const photoHeaders = syncHeaders ?? localHeaders;

  useEffect(() => {
    setPhotoFailed(false);
  }, [pkg.id, pkg.arrivalPhotoUrl, pkg.hasArrivalPhoto]);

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

  const box = { width: size, height: size, borderRadius: Math.max(8, Math.round(size * 0.14)) };
  const showImage = Boolean(photoUrl && photoHeaders && !photoFailed);

  return (
    <View style={box}>
      {showImage ? (
        <Image
          source={{ uri: photoUrl, headers: photoHeaders }}
          style={[styles.thumb, box]}
          resizeMode="cover"
          onError={() => setPhotoFailed(true)}
        />
      ) : (
        <View style={[styles.thumb, styles.placeholder, box]}>
          <Ionicons
            name={pkg.hasArrivalPhoto ? "image-outline" : "cube-outline"}
            size={Math.round(size * 0.38)}
            color="#9CA3AF"
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { backgroundColor: "#E5E7EB" },
  placeholder: { alignItems: "center", justifyContent: "center" },
});
