import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { GestureResponderEvent } from "react-native";
import * as ImagePicker from "expo-image-picker";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { ResidentStackParamList } from "@/app/navigation/types";
import { getResidentSession } from "@/features/authentication/services/sessionStorage";
import { getDeliverySlotAvailability } from "@/features/delivery-slots/services/deliverySlotApi";
import type { ReturnPhotoUpload, ReturnPickupWindow } from "@/features/package-returns/models/packageReturn.types";
import { requestPackageReturn, uploadReturnPhoto } from "@/features/package-returns/services/packageReturnApi";
import {
  clearReturnRequestDraft,
  getReturnRequestDraft,
  saveReturnRequestDraft,
} from "@/features/package-returns/services/returnRequestDraftStorage";
import {
  buildFallbackPickupWindows,
  buildReturnPickupDayOptions,
  formatReturnPickupWindowDisplay,
  mapAvailabilityToReturnPickupWindows,
  toReturnPickupWindow,
  type ReturnPickupSlotOption,
} from "@/features/package-returns/utils/returnPickupWindows";
import { colors } from "@/shared/theme/colors";
import { deleteTemporaryUploadFile, prepareReturnPhotoForUpload } from "@/shared/utils/compressImageForUpload";

type Props = NativeStackScreenProps<ResidentStackParamList, "ReturnRequest">;

const MAX_NOTE_LENGTH = 240;
const MAX_PHOTOS = 3;
type PendingPhoto = { id: string; uri: string };

export function ResidentReturnRequestScreen({ navigation, route }: Props) {
  const { packageId, packageLabel } = route.params;
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [photos, setPhotos] = useState<ReturnPhotoUpload[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [expandedPhotoIndex, setExpandedPhotoIndex] = useState<number | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [returnId, setReturnId] = useState<string | null>(null);
  const [failedPhotos, setFailedPhotos] = useState<ReturnPhotoUpload[]>([]);
  /** Photos already uploaded successfully in this submit session (kept for confirmation thumbnails). */
  const [uploadedPhotos, setUploadedPhotos] = useState<ReturnPhotoUpload[]>([]);
  const [pickingPhotos, setPickingPhotos] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const dayOptions = useMemo(() => buildReturnPickupDayOptions(), []);
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const selectedDay = dayOptions[selectedDayIndex] ?? dayOptions[0];
  const [pickupWindows, setPickupWindows] = useState<ReturnPickupSlotOption[]>(() =>
    buildFallbackPickupWindows(dayOptions[0].dateOnly),
  );
  const [loadingPickupWindows, setLoadingPickupWindows] = useState(false);
  const [selectedPickupWindow, setSelectedPickupWindow] = useState<ReturnPickupWindow | null>(null);
  const pinchStartDistance = useRef<number | null>(null);
  const pinchStartScale = useRef(1);

  const isPreparingPhotos = pendingPhotos.length > 0;
  const photoCount = photos.length + pendingPhotos.length;
  const expandedPhoto = expandedPhotoIndex === null ? null : photos[expandedPhotoIndex];

  function openPhoto(index: number) {
    setZoomScale(1);
    setExpandedPhotoIndex(index);
  }

  function closePhoto() {
    pinchStartDistance.current = null;
    setZoomScale(1);
    setExpandedPhotoIndex(null);
  }

  function moveExpandedPhoto(direction: -1 | 1) {
    if (expandedPhotoIndex === null || photos.length < 2) return;
    setZoomScale(1);
    setExpandedPhotoIndex((expandedPhotoIndex + direction + photos.length) % photos.length);
  }

  function handlePinchMove(event: GestureResponderEvent) {
    const [firstTouch, secondTouch] = event.nativeEvent.touches;
    if (!firstTouch || !secondTouch) return;
    const distance = Math.hypot(secondTouch.pageX - firstTouch.pageX, secondTouch.pageY - firstTouch.pageY);
    if (!pinchStartDistance.current) {
      pinchStartDistance.current = distance;
      pinchStartScale.current = zoomScale;
      return;
    }
    setZoomScale(Math.min(3, Math.max(1, pinchStartScale.current * (distance / pinchStartDistance.current))));
  }

  function handlePinchEnd(event: GestureResponderEvent) {
    if (event.nativeEvent.touches.length < 2) pinchStartDistance.current = null;
  }

  const saveDraft = useCallback(async (next?: Partial<{
    note: string;
    pickupWindow: ReturnPickupWindow | null;
    photos: ReturnPhotoUpload[];
    pickerPending: boolean;
  }>) => {
    // Preserve pickerPending on autosave so Android activity recreation can
    // still recover the in-flight camera/library result.
    const previous = next?.pickerPending === undefined
      ? await getReturnRequestDraft().catch(() => null)
      : null;
    await saveReturnRequestDraft({
      packageId,
      packageLabel,
      reason: "DamagedInside",
      note: next?.note ?? note,
      pickupWindow: next && "pickupWindow" in next ? next.pickupWindow : selectedPickupWindow,
      photos: next?.photos ?? photos,
      pickerPending: next?.pickerPending ?? previous?.pickerPending ?? false,
    }).catch(() => undefined);
  }, [note, packageId, packageLabel, photos, selectedPickupWindow]);

  const addAssets = useCallback(async (assets: ImagePicker.ImagePickerAsset[]) => {
    const remaining = MAX_PHOTOS - photos.length - pendingPhotos.length;
    const selected = assets.slice(0, remaining);
    const pending = selected.map((asset, index) => ({ id: `${asset.uri}-${Date.now()}-${index}`, uri: asset.uri }));
    setPendingPhotos((current) => [...current, ...pending]);
    let preparationError: string | null = null;
    for (let index = 0; index < selected.length; index += 1) {
      const asset = selected[index];
      const pendingPhoto = pending[index];
      try {
        const output = await prepareReturnPhotoForUpload(asset.uri);
        setPhotos((current) => {
          const next = [...current, { uri: output.uri, sortOrder: 0, fileName: asset.fileName, mimeType: "image/jpeg", isTemporaryUploadFile: output.isTemporaryUploadFile }]
            .slice(0, MAX_PHOTOS)
            .map((photo, photoIndex) => ({ ...photo, sortOrder: photoIndex }));
          void saveDraft({ photos: next });
          return next;
        });
      } catch (cause) {
        preparationError = cause instanceof Error ? cause.message : "Could not prepare the selected photo.";
      } finally {
        setPendingPhotos((current) => current.filter((photo) => photo.id !== pendingPhoto.id));
      }
    }
    setError(preparationError);
  }, [pendingPhotos.length, photos.length, saveDraft]);

  const handlePickerResult = useCallback((result: ImagePicker.ImagePickerResult | ImagePicker.ImagePickerErrorResult) => {
    if ("canceled" in result) {
      if (!result.canceled && result.assets) void addAssets(result.assets);
      else void saveDraft({ pickerPending: false });
      return;
    }
    void saveDraft({ pickerPending: false });
    setError(result.message || "Could not add the selected photo. Please try again.");
  }, [addAssets, saveDraft]);

  // Android can recreate the activity while the system picker is open. Expo retains
  // that result natively; recover it when this screen is mounted again.
  useEffect(() => {
    let active = true;
    if (!draftLoaded) return () => { active = false; };
    void ImagePicker.getPendingResultAsync().then((result) => {
      if (active && result) handlePickerResult(result);
    }).catch(() => {
      if (active) setError("Could not recover the selected photo. Please add it again.");
    });
    return () => {
      active = false;
    };
  }, [draftLoaded, handlePickerResult]);

  useEffect(() => {
    let active = true;
    void getReturnRequestDraft().then((draft) => {
      if (!active) return;
      if (draft?.packageId === packageId) {
        setNote(draft.note || "");
        if (draft.pickupWindow?.windowStart && draft.pickupWindow?.windowEnd) {
          setSelectedPickupWindow(draft.pickupWindow);
          const draftDate = draft.pickupWindow.windowStart.slice(0, 10);
          const dayIdx = dayOptions.findIndex((day) => day.dateOnly === draftDate);
          if (dayIdx >= 0) setSelectedDayIndex(dayIdx);
        }
        setPhotos((draft.photos || []).slice(0, MAX_PHOTOS));
      }
      setDraftLoaded(true);
    });
    return () => { active = false; };
  }, [dayOptions, packageId]);

  useEffect(() => {
    let active = true;
    const fallback = buildFallbackPickupWindows(selectedDay.dateOnly);
    setPickupWindows(fallback);
    setLoadingPickupWindows(true);
    void getResidentSession()
      .then((session) => {
        if (!active) return null;
        if (!session?.societyId) return null;
        return getDeliverySlotAvailability(session.societyId, selectedDay.dateOnly);
      })
      .then((availability) => {
        if (!active) return;
        if (availability?.windows?.length) {
          setPickupWindows(mapAvailabilityToReturnPickupWindows(availability.windows));
        }
      })
      .catch(() => {
        // Keep built-in fallback windows when availability endpoint is offline.
      })
      .finally(() => {
        if (active) setLoadingPickupWindows(false);
      });
    return () => { active = false; };
  }, [selectedDay.dateOnly]);

  useEffect(() => {
    if (draftLoaded) void saveDraft();
  }, [draftLoaded, note, photos, selectedPickupWindow, saveDraft]);

  async function choosePhotos() {
    if (photoCount >= MAX_PHOTOS || pickingPhotos || isPreparingPhotos) return;
    Alert.alert("Add return photos", "Choose where to add a photo from.", [
      { text: "Camera", onPress: () => void takePhoto() },
      { text: "Photo library", onPress: () => void pickPhotos() },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function takePhoto() {
    setPickingPhotos(true);
    try {
      await saveDraft({ pickerPending: true });
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        await saveDraft({ pickerPending: false });
        setError(permission.canAskAgain
          ? "Camera permission is needed to add a return photo."
          : "Enable camera permission for Smart Package Hub in your device settings, then try again.");
        return;
      }
      handlePickerResult(await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.6 }));
    } catch {
      await saveDraft({ pickerPending: false });
      setError("Could not open the camera. Please try again.");
    } finally {
      setPickingPhotos(false);
    }
  }

  async function pickPhotos() {
    setPickingPhotos(true);
    try {
      await saveDraft({ pickerPending: true });
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        await saveDraft({ pickerPending: false });
        setError(permission.canAskAgain
          ? "Photo library permission is needed to add a return photo."
          : "Enable photo library permission for Smart Package Hub in your device settings, then try again.");
        return;
      }
      handlePickerResult(await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: MAX_PHOTOS - photoCount,
        quality: 0.6,
      }));
    } catch {
      await saveDraft({ pickerPending: false });
      setError("Could not open your photo library. Please try again.");
    } finally {
      setPickingPhotos(false);
    }
  }

  function finish(photoUploadError?: string, uploadedPhotosList: ReturnPhotoUpload[] = []) {
    const shownUris = new Set(uploadedPhotosList.map((photo) => photo.uri));
    // Drop temps for photos we are not showing on confirmation (e.g. abandoned failures).
    void Promise.all(
      photos
        .filter((photo) => !shownUris.has(photo.uri))
        .map((photo) => deleteTemporaryUploadFile(photo.uri, photo.isTemporaryUploadFile)),
    );
    void clearReturnRequestDraft();
    const temporaryPhotoUris = uploadedPhotosList
      .filter((photo) => photo.isTemporaryUploadFile)
      .map((photo) => photo.uri);
    const pickupDisplay = selectedPickupWindow
      ? formatReturnPickupWindowDisplay({
          pickupWindowStartUtc: selectedPickupWindow.windowStart,
          pickupWindowEndUtc: selectedPickupWindow.windowEnd,
          pickupWindowLabel: selectedPickupWindow.label,
        }) || selectedPickupWindow.label
      : undefined;
    navigation.replace("ReturnRequested", {
      packageLabel,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(pickupDisplay ? { pickupWindowLabel: pickupDisplay } : {}),
      ...(uploadedPhotosList.length ? { photoUris: uploadedPhotosList.map((photo) => photo.uri) } : {}),
      ...(temporaryPhotoUris.length ? { temporaryPhotoUris } : {}),
      ...(photoUploadError ? { photoUploadError } : {}),
    });
  }

  function removePhoto(index: number) {
    setPhotos((current) => {
      const removed = current[index];
      if (removed) void deleteTemporaryUploadFile(removed.uri, removed.isTemporaryUploadFile);
      const next = current.filter((_, itemIndex) => itemIndex !== index).map((item, itemIndex) => ({ ...item, sortOrder: itemIndex }));
      void saveDraft({ photos: next });
      return next;
    });
  }

  async function uploadPhotos(id: string, photosToUpload: ReturnPhotoUpload[]) {
    if (!photosToUpload.length) {
      finish(undefined, uploadedPhotos);
      return;
    }
    setSubmitting(true);
    setError(null);
    const failures: ReturnPhotoUpload[] = [];
    const succeeded: ReturnPhotoUpload[] = [];
    let lastFailureMessage: string | null = null;
    for (const photo of photosToUpload) {
      try {
        await uploadReturnPhoto(id, photo);
        // Keep local URI until confirmation screen unmounts (thumbnails).
        succeeded.push(photo);
      } catch (cause) {
        failures.push(photo);
        if (cause instanceof Error) lastFailureMessage = cause.message;
      }
    }
    const mergedUploaded = (() => {
      const byUri = new Map<string, ReturnPhotoUpload>();
      for (const photo of [...uploadedPhotos, ...succeeded]) byUri.set(photo.uri, photo);
      return [...byUri.values()];
    })();
    setUploadedPhotos(mergedUploaded);
    setSubmitting(false);
    if (failures.length) {
      setFailedPhotos(failures);
      setError(`${failures.length} photo${failures.length === 1 ? "" : "s"} could not be uploaded. ${lastFailureMessage ?? "Retry, or submit your return without them."}`);
      return;
    }
    setFailedPhotos([]);
    finish(undefined, mergedUploaded);
  }

  async function submit() {
    const trimmedNote = note.trim();
    if (trimmedNote.length > MAX_NOTE_LENGTH) {
      setError(`Keep the note to ${MAX_NOTE_LENGTH} characters or fewer.`);
      return;
    }
    if (isPreparingPhotos) {
      setError("Please wait for your photos to finish preparing.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const session = await getResidentSession();
      if (!session) throw new Error("Your session has expired. Please sign in again.");
      const response = selectedPickupWindow
        ? await requestPackageReturn(
            packageId,
            session.residentId,
            "DamagedInside",
            trimmedNote || undefined,
            selectedPickupWindow,
          )
        : await requestPackageReturn(
            packageId,
            session.residentId,
            "DamagedInside",
            trimmedNote || undefined,
          );
      if (!photos.length) { finish(); return; }
      if (!response.id) throw new Error("Return request was created, but its ID was not returned for photo upload.");
      setReturnId(response.id);
      await uploadPhotos(response.id, photos);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to request return.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.select({ ios: "padding", default: undefined })}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.packageCard}>
          <Text style={styles.packageLabel}>Return package</Text>
          <Text style={styles.packageValue} numberOfLines={2}>{packageLabel}</Text>
        </View>

        <View style={styles.pickupSection}>
          <View style={styles.pickupHeader}>
            <Text style={styles.sectionTitle}>Preferred pickup time (optional)</Text>
            {selectedPickupWindow ? (
              <Pressable
                onPress={() => {
                  setSelectedPickupWindow(null);
                  if (error) setError(null);
                }}
                accessibilityRole="button"
                accessibilityLabel="Clear pickup time"
              >
                <Text style={styles.clearPickupText}>Clear</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.pickupHelp}>
            Choose when staff should come to your flat to collect the parcel for return.
          </Text>
          <View style={styles.dayRow}>
            {dayOptions.map((day, index) => {
              const active = index === selectedDayIndex;
              return (
                <Pressable
                  key={day.dateOnly}
                  onPress={() => setSelectedDayIndex(index)}
                  style={[styles.dayTab, active && styles.dayTabActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.dayTabText, active && styles.dayTabTextActive]}>
                    {day.tabLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.windowList}>
            {pickupWindows.map((slot) => {
              const selected =
                selectedPickupWindow?.windowStart === slot.windowStart &&
                selectedPickupWindow?.windowEnd === slot.windowEnd;
              const disabled = slot.isPast && !selected;
              return (
                <Pressable
                  key={`${slot.windowStart}-${slot.windowEnd}`}
                  disabled={disabled}
                  onPress={() => {
                    setSelectedPickupWindow((current) =>
                      current?.windowStart === slot.windowStart &&
                      current?.windowEnd === slot.windowEnd
                        ? null
                        : toReturnPickupWindow(selectedDay, slot),
                    );
                    if (error) setError(null);
                  }}
                  style={[
                    styles.windowRow,
                    disabled && styles.windowRowDisabled,
                    selected && styles.windowRowSelected,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Pickup window ${selectedDay.tabLabel} ${slot.displayRange}`}
                  accessibilityState={{ selected, disabled }}
                >
                  <Text
                    style={[
                      styles.windowLabel,
                      disabled && styles.windowLabelDisabled,
                      selected && styles.windowLabelSelected,
                    ]}
                  >
                    {slot.displayRange}
                  </Text>
                  <Text
                    style={[
                      styles.windowMeta,
                      disabled && styles.windowLabelDisabled,
                      selected && styles.windowMetaSelected,
                    ]}
                  >
                    {selected ? "Selected" : slot.isPast ? "Unavailable" : "Available"}
                  </Text>
                </Pressable>
              );
            })}
            {loadingPickupWindows ? (
              <Text style={styles.pickupSyncing}>Updating society time windows…</Text>
            ) : null}
          </View>
        </View>

        <View style={styles.noteHeader}>
          <Text style={styles.sectionTitle}>Note (optional)</Text>
          <Text style={styles.counter}>{note.length}/{MAX_NOTE_LENGTH}</Text>
        </View>
        <TextInput
          value={note}
          onChangeText={(value) => {
            setNote(value);
            if (error) setError(null);
          }}
          placeholder="Add any useful details for staff"
          placeholderTextColor="#9CA3AF"
          multiline
          maxLength={MAX_NOTE_LENGTH}
          textAlignVertical="top"
          style={styles.noteInput}
          accessibilityLabel="Return note, optional"
        />

        <View style={styles.photoHeader}>
          <Text style={styles.sectionTitle}>Photos (optional, max {MAX_PHOTOS})</Text>
          <Text style={styles.counter}>{photoCount}/{MAX_PHOTOS}</Text>
        </View>
        <View style={styles.photoList}>
          {photos.map((photo, index) => (
            <View key={photo.uri} style={styles.photoTile}>
              <Pressable onPress={() => openPhoto(index)} style={styles.photoPreviewButton} accessibilityRole="button" accessibilityLabel={`View photo ${index + 1} full screen`}>
                <Image source={{ uri: photo.uri }} style={styles.photoPreview} />
              </Pressable>
              <Pressable onPress={() => removePhoto(index)} style={styles.removePhoto} accessibilityRole="button" accessibilityLabel={`Remove photo ${index + 1}`}>
                <Text style={styles.removePhotoText}>×</Text>
              </Pressable>
            </View>
          ))}
          {pendingPhotos.map((photo, index) => (
            <View key={photo.id} style={styles.photoTile} accessibilityLabel={`Photo ${photos.length + index + 1} is being prepared`}>
              <Image source={{ uri: photo.uri }} style={styles.photoPreview} />
              <View style={styles.photoPreparingOverlay} pointerEvents="none">
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.photoPreparingText}>Preparing</Text>
              </View>
            </View>
          ))}
          {photoCount < MAX_PHOTOS ? <Pressable disabled={pickingPhotos || isPreparingPhotos} onPress={() => void choosePhotos()} style={[styles.addPhoto, (pickingPhotos || isPreparingPhotos) && styles.addPhotoDisabled]} accessibilityRole="button" accessibilityLabel="Add return photo"><Text style={styles.addPhotoText}>{pickingPhotos ? "Opening…" : isPreparingPhotos ? "Preparing…" : "+ Add"}</Text></Pressable> : null}
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

        {returnId && failedPhotos.length ? <View style={styles.uploadActions}>
          <Pressable disabled={submitting} onPress={() => void uploadPhotos(returnId, failedPhotos)} style={styles.retryUpload}><Text style={styles.retryUploadText}>Retry photo upload</Text></Pressable>
          <Pressable disabled={submitting} onPress={() => finish("Some photos could not be uploaded.", uploadedPhotos)} style={styles.skipUpload}><Text style={styles.skipUploadText}>Submit without photos</Text></Pressable>
        </View> : null}
        <Pressable
          disabled={submitting || isPreparingPhotos || Boolean(returnId && failedPhotos.length)}
          onPress={() => void submit()}
          style={[styles.submitButton, (submitting || isPreparingPhotos) && styles.submitButtonDisabled]}
          accessibilityRole="button"
        >
          {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Submit return request</Text>}
        </Pressable>
      </ScrollView>
      <Modal visible={Boolean(expandedPhoto)} transparent animationType="fade" onRequestClose={closePhoto}>
        <View style={styles.imageModal}>
          <Pressable style={styles.imageModalBackdrop} onPress={closePhoto} accessibilityRole="button" accessibilityLabel="Close expanded photo" />
          <View style={styles.expandedPhotoViewport} onTouchMove={handlePinchMove} onTouchEnd={handlePinchEnd}>
            {expandedPhoto ? <Image source={{ uri: expandedPhoto.uri }} style={[styles.expandedPhoto, { transform: [{ scale: zoomScale }] }]} resizeMode="contain" accessibilityLabel={`Expanded return photo ${(expandedPhotoIndex ?? 0) + 1}. Pinch to zoom.`} /> : null}
          </View>
          {photos.length > 1 ? <>
            <Pressable onPress={() => moveExpandedPhoto(-1)} style={[styles.photoNavigator, styles.previousPhoto]} accessibilityRole="button" accessibilityLabel="Previous photo">
              <Text style={styles.photoNavigatorText}>‹</Text>
            </Pressable>
            <Pressable onPress={() => moveExpandedPhoto(1)} style={[styles.photoNavigator, styles.nextPhoto]} accessibilityRole="button" accessibilityLabel="Next photo">
              <Text style={styles.photoNavigatorText}>›</Text>
            </Pressable>
          </> : null}
          <Pressable onPress={closePhoto} style={styles.closeExpandedPhoto} accessibilityRole="button" accessibilityLabel="Close expanded photo">
            <Text style={styles.closeExpandedPhotoText}>×</Text>
          </Pressable>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 32 },
  packageCard: { padding: 14, borderRadius: 13, backgroundColor: "#EAF1F8", borderWidth: 1, borderColor: "#D6E2EE" },
  packageLabel: { color: colors.primary, fontSize: 11, fontWeight: "800", letterSpacing: 0.7, textTransform: "uppercase" },
  packageValue: { marginTop: 5, color: colors.text, fontSize: 15, fontWeight: "700" },
  pickupSection: { marginTop: 18 },
  pickupHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  clearPickupText: { color: colors.primary, fontSize: 11, fontWeight: "800" },
  pickupHelp: { marginTop: 5, color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  dayRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  dayTab: { flex: 1, borderRadius: 11, borderWidth: 1, borderColor: "#E5E7EB", backgroundColor: colors.surface, paddingVertical: 9, alignItems: "center" },
  dayTabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayTabText: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
  dayTabTextActive: { color: "#FFFFFF" },
  windowList: { marginTop: 9, gap: 7 },
  windowRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 11, borderWidth: 1, borderColor: "#E5E7EB", backgroundColor: colors.surface, paddingHorizontal: 13, paddingVertical: 11 },
  windowRowSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  windowRowDisabled: { backgroundColor: "#F9FAFB", borderColor: "#F3F4F6" },
  windowLabel: { fontSize: 13, fontWeight: "700", color: colors.primary },
  windowLabelSelected: { color: "#FFFFFF" },
  windowLabelDisabled: { color: "#9CA3AF" },
  windowMeta: { fontSize: 11, fontWeight: "600", color: colors.textMuted },
  windowMetaSelected: { color: "rgba(255,255,255,0.8)" },
  pickupSyncing: { color: colors.textMuted, fontSize: 11 },
  sectionTitle: { color: colors.primary, fontSize: 11, fontWeight: "800", letterSpacing: 1.1, textTransform: "uppercase" },
  noteHeader: { marginTop: 20, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  counter: { color: colors.textMuted, fontSize: 11, fontVariant: ["tabular-nums"] },
  noteInput: { minHeight: 108, marginTop: 9, padding: 12, borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 11, backgroundColor: colors.surface, color: colors.text, fontSize: 13, lineHeight: 19 },
  photoHeader: { marginTop: 20, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  photoList: { marginTop: 9, flexDirection: "row", flexWrap: "wrap", gap: 9 },
  addPhoto: { width: 88, height: 88, borderRadius: 11, borderWidth: 1, borderStyle: "dashed", borderColor: "#9CB6CE", alignItems: "center", justifyContent: "center", backgroundColor: "#F7FAFC" },
  addPhotoDisabled: { opacity: 0.55 },
  addPhotoText: { color: colors.primary, fontSize: 13, fontWeight: "800" },
  photoTile: { width: 88, height: 88, borderRadius: 11, overflow: "hidden", backgroundColor: "#E8EDF2" },
  photoPreviewButton: { width: "100%", height: "100%" },
  photoPreview: { width: "100%", height: "100%" },
  photoPreparingOverlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: "rgba(15, 23, 42, 0.58)" },
  photoPreparingText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  removePhoto: { position: "absolute", top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(15, 23, 42, 0.78)", alignItems: "center", justifyContent: "center" },
  removePhotoText: { color: "#fff", fontSize: 19, lineHeight: 20 },
  error: { marginTop: 8, color: "#B91C1C", fontSize: 12, lineHeight: 17 },
  uploadActions: { flexDirection: "row", gap: 9, marginTop: 12 },
  retryUpload: { flex: 1, minHeight: 42, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
  retryUploadText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  skipUpload: { flex: 1, minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: "#9CB6CE", alignItems: "center", justifyContent: "center" },
  skipUploadText: { color: colors.primary, fontSize: 12, fontWeight: "800" },
  submitButton: { minHeight: 48, marginTop: 20, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
  submitButtonDisabled: { opacity: 0.7 },
  submitText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  imageModal: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0, 0, 0, 0.92)" },
  imageModalBackdrop: { ...StyleSheet.absoluteFill },
  expandedPhotoViewport: { width: "100%", height: "82%", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  expandedPhoto: { width: "100%", height: "100%" },
  photoNavigator: { position: "absolute", top: "50%", width: 44, height: 44, marginTop: -22, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255, 255, 255, 0.22)" },
  previousPhoto: { left: 16 },
  nextPhoto: { right: 16 },
  photoNavigatorText: { color: "#FFFFFF", fontSize: 38, fontWeight: "300", lineHeight: 40 },
  closeExpandedPhoto: { position: "absolute", top: Platform.select({ ios: 54, default: 24 }), right: 20, width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255, 255, 255, 0.22)" },
  closeExpandedPhotoText: { color: "#FFFFFF", fontSize: 30, lineHeight: 32 },
});

