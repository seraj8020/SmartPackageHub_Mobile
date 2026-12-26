import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  ActivityIndicator,
  Dimensions,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { GestureHandlerRootView, PanGestureHandler, PinchGestureHandler, State as GestureState } from "react-native-gesture-handler";
import { useFocusEffect } from "@react-navigation/native";
import { getStaffSession } from "@/features/authentication/services/sessionStorage";
import type { StaffPackageReturn } from "@/features/package-returns/models/packageReturn.types";
import {
  assignPackageReturnShelf,
  getSocietyPackageReturns,
  markPackageReturnReceived,
} from "@/features/package-returns/services/packageReturnApi";
import { markStaffReturnRead } from "@/features/package-returns/services/staffReturnReadStorage";
import { formatReturnPickupWindowDisplay } from "@/features/package-returns/utils/returnPickupWindows";
import { formatPackageReturnReason } from "@/features/package-returns/utils/returnReasonLabels";
import { ShelfAssignmentForm } from "@/features/package-intake/components/ShelfAssignmentForm";
import { useShelfPicker } from "@/features/shelf-management/hooks/useShelfPicker";
import { API, authTokenHeader } from "@/shared/services/apiClient";
import { colors } from "@/shared/theme/colors";
import { formatDisplayTimestamp } from "@/shared/utils/formatDisplayTimestamp";

function ZoomablePackagePhoto({ uri, headers }: { uri: string; headers: Record<string, string> }) {
  const savedScale = useRef(new Animated.Value(1)).current;
  const savedScaleValue = useRef(1);
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const savedOffset = useRef({ x: 0, y: 0 });
  const pinchStart = useRef({ scale: 1, x: 0, y: 0, focalX: 0, focalY: 0, active: false });
  const panStart = useRef({ x: 0, y: 0 });
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const panRef = useRef(null);
  const pinchRef = useRef(null);

  function boundedOffset(x: number, y: number, scale: number) {
    const limitX = (width * Math.max(0, scale - 1)) / 2;
    const limitY = (height * Math.max(0, scale - 1)) / 2;
    return {
      x: Math.max(-limitX, Math.min(limitX, x)),
      y: Math.max(-limitY, Math.min(limitY, y)),
    };
  }

  function setOffset(x: number, y: number, scale: number) {
    const next = boundedOffset(x, y, scale);
    savedOffset.current = next;
    translateX.setValue(next.x);
    translateY.setValue(next.y);
  }

  function onPinchGestureEvent(event: { nativeEvent: { scale: number; focalX: number; focalY: number } }) {
    const { scale: gestureScale, focalX, focalY } = event.nativeEvent;
    if (!pinchStart.current.active) {
      pinchStart.current = {
        scale: savedScaleValue.current,
        x: savedOffset.current.x,
        y: savedOffset.current.y,
        focalX,
        focalY,
        active: true,
      };
    }
    const nextScale = Math.max(1, Math.min(4, pinchStart.current.scale * gestureScale));
    const relativeScale = nextScale / pinchStart.current.scale;
    const focalFromCenterX = pinchStart.current.focalX - width / 2;
    const focalFromCenterY = pinchStart.current.focalY - height / 2;
    const x = focalX - width / 2 - (focalFromCenterX - pinchStart.current.x) * relativeScale;
    const y = focalY - height / 2 - (focalFromCenterY - pinchStart.current.y) * relativeScale;
    savedScaleValue.current = nextScale;
    savedScale.setValue(nextScale);
    setOffset(x, y, nextScale);
  }

  function onPinchStateChange(event: { nativeEvent: { state: number; focalX?: number; focalY?: number } }) {
    if (event.nativeEvent.state === GestureState.BEGAN) {
      pinchStart.current = {
        scale: savedScaleValue.current,
        x: savedOffset.current.x,
        y: savedOffset.current.y,
        focalX: width / 2,
        focalY: height / 2,
        active: false,
      };
      return;
    }
  }

  function onPanGestureEvent(event: { nativeEvent: { translationX: number; translationY: number } }) {
    if (savedScaleValue.current <= 1) return;
    setOffset(
      panStart.current.x + event.nativeEvent.translationX,
      panStart.current.y + event.nativeEvent.translationY,
      savedScaleValue.current,
    );
  }

  function onPanStateChange(event: { nativeEvent: { state: number } }) {
    if (event.nativeEvent.state === GestureState.BEGAN) {
      panStart.current = { ...savedOffset.current };
    }
  }

  const maxWidth = Math.max(1, Math.min(520, Dimensions.get("window").width - 32));
  const maxHeight = Math.max(1, Dimensions.get("window").height - 150);
  const fit = imageSize
    ? Math.min(maxWidth / imageSize.width, maxHeight / imageSize.height, 1)
    : 1;
  const width = imageSize ? imageSize.width * fit : maxWidth;
  const height = imageSize ? imageSize.height * fit : maxHeight;

  return (
    <PanGestureHandler
      ref={panRef}
      minDist={8}
      maxPointers={1}
      simultaneousHandlers={pinchRef}
      onGestureEvent={onPanGestureEvent}
      onHandlerStateChange={onPanStateChange}
    >
      <Animated.View>
        <PinchGestureHandler
          ref={pinchRef}
          simultaneousHandlers={panRef}
          onGestureEvent={onPinchGestureEvent}
          onHandlerStateChange={onPinchStateChange}
        >
          <Animated.View style={[styles.zoomPhotoFrame, { width, height }]}>
            <Animated.Image
              source={{ uri, headers }}
              style={[styles.zoomPhoto, { transform: [
                { translateX },
                { translateY },
                { scale: savedScale },
              ] }]}
              resizeMode="contain"
              onLoad={({ nativeEvent }) => setImageSize({
                width: nativeEvent.source.width,
                height: nativeEvent.source.height,
              })}
              accessibilityLabel="Zoomable package return photo"
            />
          </Animated.View>
        </PinchGestureHandler>
      </Animated.View>
    </PanGestureHandler>
  );
}

function statusOf(request: StaffPackageReturn): string {
  return request.status.replace(/^Return/, "").replace(/([a-z])([A-Z])/g, "$1 $2") || "Requested";
}

/** Pending hub work — once shelved, the package moves to On shelf → Returns. */
function isPendingReturnWork(request: StaffPackageReturn): boolean {
  const status = (request.status ?? "").trim().toLowerCase();
  return status === "returnrequested" || status === "returnreceived";
}

type StaffReturnsScreenProps = {
  embedded?: boolean;
  onReturnsChanged?: () => void;
};

export function StaffReturnsScreen({ embedded = false, onReturnsChanged }: StaffReturnsScreenProps) {
  const [societyId, setSocietyId] = useState("");
  const [staffUserId, setStaffUserId] = useState("");
  const [returns, setReturns] = useState<StaffPackageReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<StaffPackageReturn | null>(null);
  const [shelfTarget, setShelfTarget] = useState<StaffPackageReturn | null>(null);
  const [zoomedPhotoId, setZoomedPhotoId] = useState<string | null>(null);
  const [photoHeaders, setPhotoHeaders] = useState<Record<string, string>>({});
  const [loadedPhotos, setLoadedPhotos] = useState<Record<string, boolean>>({});
  const [failedPhotos, setFailedPhotos] = useState<Record<string, boolean>>({});
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedShelfCode, setSelectedShelfCode] = useState("");
  const [selectedShelfRow, setSelectedShelfRow] = useState("");
  const shelfPicker = useShelfPicker(societyId, "return");
  const availableShelves = shelfPicker.visible.filter((option) => !option.isFull);
  const zoomedPhoto = selected?.photos.find((photo) => photo.id === zoomedPhotoId);
  const viewablePhotos = selected?.photos.filter((photo) => loadedPhotos[photo.id] && !failedPhotos[photo.id]) ?? [];
  const zoomedPhotoIndex = viewablePhotos.findIndex((photo) => photo.id === zoomedPhotoId);

  function changeZoomedPhoto(direction: -1 | 1) {
    if (zoomedPhotoIndex < 0 || viewablePhotos.length < 2) return;
    const nextIndex = (zoomedPhotoIndex + direction + viewablePhotos.length) % viewablePhotos.length;
    setZoomedPhotoId(viewablePhotos[nextIndex].id);
  }

  useEffect(() => {
    void authTokenHeader().then(setPhotoHeaders).catch(() => setPhotoHeaders({}));
  }, []);

  useEffect(() => {
    if (!shelfTarget || shelfPicker.loading) return;
    const current = availableShelves.find((option) => option.code === selectedShelfCode);
    const next = current ?? availableShelves[0];
    setSelectedShelfCode(next?.code ?? "");
    setSelectedShelfRow(next?.row ?? shelfPicker.rows[0] ?? "");
  }, [shelfTarget?.id, shelfPicker.loading, shelfPicker.visible, shelfPicker.rows, selectedShelfCode]);

  async function assignShelf(request: StaffPackageReturn) {
    if (request.status !== "ReturnReceived" || actionBusy) return;
    if (!availableShelves.some((option) => option.code === selectedShelfCode)) {
      setActionError("Select an available return shelf for this resident's tower and storage type.");
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      const result = await assignPackageReturnShelf(request.id, selectedShelfCode);
      const updated: StaffPackageReturn = {
        ...request,
        status: "ReturnShelved",
        shelfCode: result.shelfCode || selectedShelfCode,
      };
      shelfPicker.markAssigned(selectedShelfCode);
      shelfPicker.reload();
      // Shelved returns leave this queue and appear under On shelf → Returns.
      setReturns((current) => current.filter((item) => item.id !== updated.id));
      setSelected((current) => (current?.id === updated.id ? null : current));
      setShelfTarget(null);
      onReturnsChanged?.();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to assign a return shelf.";
      setActionError(message);
      try {
        const fresh = (await getSocietyPackageReturns(societyId)).filter(isPendingReturnWork);
        setReturns(fresh);
        setShelfTarget(fresh.find((item) => item.id === request.id) ?? null);
      } catch { /* Keep the action error visible. */ }
    } finally {
      setActionBusy(false);
    }
  }

  async function markReceived(request: StaffPackageReturn) {
    if (request.status !== "ReturnRequested" || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await markPackageReturnReceived(request.id);
      const updated = { ...request, status: "ReturnReceived" };
      setReturns((current) => current.map((item) => item.id === updated.id ? updated : item));
        setSelected((current) => current?.id === updated.id ? updated : current);
      onReturnsChanged?.();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to mark this return as received.";
      setActionError(message);
      try {
        const fresh = (await getSocietyPackageReturns(societyId)).filter(isPendingReturnWork);
        setReturns(fresh);
        setSelected((current) => current ? fresh.find((item) => item.id === current.id) ?? current : current);
      } catch { /* Keep the action error visible. */ }
    } finally {
      setActionBusy(false);
    }
  }

  function openShelfAssignment(request: StaffPackageReturn) {
    if (shelfTarget?.id === request.id) {
      setShelfTarget(null);
      return;
    }
    setSelectedShelfCode("");
    setActionError(null);
    shelfPicker.preferTower(request.towerWing);
    shelfPicker.preferStorage(request.isColdStorage);
    shelfPicker.reload();
    setShelfTarget(request);
  }

  const load = useCallback(async (id: string) => {
    if (!id) {
      setLoading(false);
      setError("No society is linked to this staff account.");
      return;
    }
    setError(null);
    try {
      const rows = await getSocietyPackageReturns(id);
      setReturns(rows.filter(isPendingReturnWork));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load return requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void getStaffSession().then((session) => {
      if (!active) return;
      if (!session) {
        setError("Staff session has expired. Please sign in again.");
        setLoading(false);
        return;
      }
      const id = session.primarySocietyId ?? session.societyIds[0] ?? "";
      setSocietyId(id);
      setStaffUserId(session.userId ?? "");
      void load(id);
    }).catch(() => {
      if (active) {
        setError("Unable to read staff session.");
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [load]));

  const scheduledPickupsCount = returns.filter(
    (item) =>
      (item.status ?? "").trim().toLowerCase() === "returnrequested" &&
      Boolean(formatReturnPickupWindowDisplay(item)),
  ).length;

  if (selected) {
    const selectedPickupLabel = formatReturnPickupWindowDisplay(selected);
    return (
      <View style={styles.root}>
        <View style={styles.header}>
          <Pressable onPress={() => { setSelected(null); setShelfTarget(null); }} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to returns">
            <Ionicons name="arrow-back" size={19} color="#fff" />
            <Text style={styles.backText}>Return packages</Text>
          </Pressable>
          <Text style={styles.title}>Return request</Text>
          <Text style={styles.subtitle}>{selected.residentName || "Resident"}{selected.unit ? ` · ${selected.unit}` : ""}</Text>
        </View>
        <ScrollView contentContainerStyle={styles.detailContent}>
          {selectedPickupLabel ? (
            <View style={styles.pickupDetailCard}>
              <View style={styles.pickupDetailHead}>
                <Ionicons name="time-outline" size={16} color="#0369A1" />
                <Text style={styles.pickupDetailEyebrow}>SCHEDULED PICKUP TIME</Text>
              </View>
              <Text style={styles.pickupDetailValue}>{selectedPickupLabel}</Text>
              <Text style={styles.pickupDetailHint}>
                Collect return parcel from {selected.unit ? `flat ${selected.unit}` : "resident's flat"} during this window.
              </Text>
            </View>
          ) : null}
          <View style={styles.detailCard}>
            <View style={styles.detailTop}>
              <Text style={styles.sectionTitle}>Reason</Text>
              <View style={styles.statusLocation}>
                <Text style={styles.statusBadge}>{statusOf(selected)}</Text>
                {selected.shelfCode ? <Text style={styles.shelfChip}>Shelf {selected.shelfCode}</Text> : null}
              </View>
            </View>
            <Text style={styles.reason}>{formatPackageReturnReason(selected.reason)}</Text>
            {selected.note ? <Text style={styles.note}>{selected.note}</Text> : null}
          </View>
          <Text style={styles.sectionLabel}>PACKAGE PHOTOS</Text>
          {selected.photos.length > 0 ? (
            <View style={styles.photos}>
              {selected.photos.map((photo) => (
                <View key={photo.id} style={styles.photoFrame}>
                  {failedPhotos[photo.id] ? (
                    <View style={styles.photoFallback}><Text style={styles.photoFallbackText}>IMG</Text></View>
                  ) : (
                    <Image
                      source={{
                        uri: `${API}/residents/${encodeURIComponent(selected.residentId)}/packages/${encodeURIComponent(selected.packageId)}/return-photos/${encodeURIComponent(photo.id)}`,
                        headers: photoHeaders,
                      }}
                      style={styles.photo}
                      resizeMode="cover"
                      onLoad={() => setLoadedPhotos((previous) => ({ ...previous, [photo.id]: true }))}
                      onError={() => {
                        setLoadedPhotos((previous) => ({ ...previous, [photo.id]: false }));
                        setFailedPhotos((previous) => ({ ...previous, [photo.id]: true }));
                      }}
                      accessibilityLabel="Package return photo"
                    />
                  )}
                  {loadedPhotos[photo.id] && !failedPhotos[photo.id] ? (
                    <Pressable
                      style={styles.photoTapTarget}
                      onPress={() => setZoomedPhotoId(photo.id)}
                      accessibilityRole="button"
                      accessibilityLabel="Open package photo"
                    />
                  ) : null}
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.noPhotos}>No package photos attached.</Text>
          )}
          <Modal
            visible={Boolean(zoomedPhoto)}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setZoomedPhotoId(null)}
          >
            <GestureHandlerRootView style={styles.photoViewerRoot}>
              <BlurView intensity={85} tint="dark" style={StyleSheet.absoluteFill} />
              <Pressable style={StyleSheet.absoluteFill} onPress={() => setZoomedPhotoId(null)} accessibilityLabel="Close package photo" />
              <View pointerEvents="box-none" style={styles.photoViewerOverlay}>
                <Pressable style={styles.photoViewerClose} onPress={() => setZoomedPhotoId(null)} accessibilityRole="button" accessibilityLabel="Close photo viewer">
                  <Ionicons name="close" size={27} color="#fff" />
                </Pressable>
                {zoomedPhoto && (
                  <ZoomablePackagePhoto
                    key={zoomedPhoto.id}
                    uri={`${API}/residents/${encodeURIComponent(selected.residentId)}/packages/${encodeURIComponent(selected.packageId)}/return-photos/${encodeURIComponent(zoomedPhoto.id)}`}
                    headers={photoHeaders}
                  />
                )}
                {viewablePhotos.length > 1 ? (
                  <>
                    <Pressable
                      style={[styles.photoViewerArrow, styles.photoViewerArrowLeft]}
                      onPress={() => changeZoomedPhoto(-1)}
                      accessibilityRole="button"
                      accessibilityLabel="Previous package photo"
                    >
                      <Ionicons name="chevron-back" size={30} color="#fff" />
                    </Pressable>
                    <Pressable
                      style={[styles.photoViewerArrow, styles.photoViewerArrowRight]}
                      onPress={() => changeZoomedPhoto(1)}
                      accessibilityRole="button"
                      accessibilityLabel="Next package photo"
                    >
                      <Ionicons name="chevron-forward" size={30} color="#fff" />
                    </Pressable>
                  </>
                ) : null}
                <Text pointerEvents="none" style={styles.photoViewerHint}>Pinch to zoom · Drag to move · Tap outside to close</Text>
              </View>
            </GestureHandlerRootView>
          </Modal>
          <Text style={styles.sectionLabel}>HUB INTAKE DAMAGE (IF ANY)</Text>
          <View style={styles.detailCard}>
            <Text style={styles.reason}>{selected.hubIntakeDamageNote || (selected.hasHubIntakeDamage ? "Damage reported at intake" : "None for this package")}</Text>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {!embedded ? <View style={styles.header}>
        <Text style={styles.eyebrow}>STAFF RETURNS QUEUE</Text>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Returns</Text>
          <Text style={styles.count}>{returns.length} open</Text>
        </View>
        <Text style={styles.subtitle}>Receive at hub · assign return shelf</Text>
      </View> : null}
      {loading && returns.length === 0 ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
      ) : error && returns.length === 0 ? (
        <View style={styles.stateBox}>
          <Ionicons name="cloud-offline-outline" size={25} color="#9CA3AF" />
          <Text style={styles.stateTitle}>Couldn’t load returns</Text>
          <Text style={styles.stateBody}>{error}</Text>
          <Pressable onPress={() => { setLoading(true); void load(societyId); }} style={styles.retry}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={returns}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(societyId); }} />}
          ListHeaderComponent={
            <View>
              <View style={styles.listHeader}>
                <Text style={embedded ? styles.embeddedCount : styles.eyebrow}>
                  {embedded ? `Return packages (${returns.length})` : "STAFF RETURNS QUEUE"}
                </Text>
                {!embedded ? <Text style={styles.count}>{returns.length} open</Text> : null}
              </View>
              {scheduledPickupsCount > 0 ? (
                <View style={styles.pickupAlertBanner} accessibilityRole="alert">
                  <Ionicons name="notifications-outline" size={15} color="#0369A1" />
                  <Text style={styles.pickupAlertText}>
                    {scheduledPickupsCount} scheduled flat pickup{scheduledPickupsCount === 1 ? "" : "s"} — collect during the resident’s chosen time period.
                  </Text>
                </View>
              ) : null}
              {actionError ? <Text style={styles.errorInline}>{actionError}</Text> : null}
            </View>
          }
          ListEmptyComponent={
            <View style={styles.stateBox}>
              <Ionicons name="return-down-back-outline" size={25} color="#9CA3AF" />
              <Text style={styles.stateTitle}>No returns waiting</Text>
              <Text style={styles.stateBody}>
                New resident requests appear here. After you assign a shelf, they move to On shelf → Returns.
              </Text>
              {error ? <Text style={styles.errorInline}>{error}</Text> : null}
            </View>
          }
          renderItem={({ item }) => {
            const pickupLabel = formatReturnPickupWindowDisplay(item);
            return (
            <View style={styles.card}>
              <Pressable style={styles.cardDetails} onPress={() => {
                setShelfTarget(null);
                setActionError(null);
                setSelected(item);
                if (staffUserId && societyId) {
                  void markStaffReturnRead(staffUserId, societyId, item.id);
                }
              }} accessibilityRole="button" accessibilityLabel={`View return request for ${item.residentName || "resident"}`}>
                <View style={styles.cardHead}>
                  <View style={styles.residentBlock}>
                    <Text style={styles.resident} numberOfLines={1}>{item.residentName || "Resident"}{item.unit ? ` · ${item.unit}` : ""}</Text>
                    <Text style={styles.packageLine} numberOfLines={1}>{item.pkgNumber || item.packageId} · {item.courierPartner || "Courier"}</Text>
                  </View>
                  <View style={styles.cardStatusColumn}>
                    <Text style={styles.statusBadge}>{statusOf(item)}</Text>
                    {item.shelfCode ? <Text style={styles.shelfChip}>Shelf {item.shelfCode}</Text> : null}
                  </View>
                </View>
                {pickupLabel ? (
                  <View style={styles.pickupPill}>
                    <Ionicons name="time-outline" size={13} color="#0369A1" />
                    <Text style={styles.pickupPillText}>Pickup: {pickupLabel}</Text>
                  </View>
                ) : null}
                <Text style={styles.reasonLine} numberOfLines={1}>{formatPackageReturnReason(item.reason)}</Text>
                <View style={styles.cardFoot}>
                  <Text style={styles.requested}>{item.requestedAtUtc ? `Requested ${formatDisplayTimestamp(item.requestedAtUtc)}` : "Request time unavailable"}</Text>
                  <View style={styles.detailsCue}>
                    <Text style={styles.detailsCueText}>View details</Text>
                    <Ionicons name="chevron-forward" size={15} color="#718096" />
                  </View>
                </View>
              </Pressable>
              {item.status === "ReturnRequested" || item.status === "ReturnReceived" ? (
                <View style={styles.cardActions}>
                  {item.status === "ReturnRequested" ? (
                  <Pressable style={styles.receiveButton} onPress={() => void markReceived(item)} disabled={actionBusy} accessibilityRole="button" accessibilityLabel={`Mark ${item.residentName || "resident"}'s return received`}>
                    <Text style={styles.receiveButtonText}>Mark received</Text>
                  </Pressable>
                  ) : (
                    <Pressable style={styles.receiveButton} onPress={() => openShelfAssignment(item)} disabled={actionBusy} accessibilityRole="button" accessibilityLabel={`Choose a shelf for ${item.residentName || "resident"}'s return`}>
                      <Text style={styles.receiveButtonText}>{shelfTarget?.id === item.id ? "Hide shelf picker" : "Assign shelf"}</Text>
                    </Pressable>
                  )}
                </View>
              ) : null}
              {shelfTarget?.id === item.id ? (
                <View style={styles.inlineShelfPicker}>
                  {shelfPicker.loading ? (
                    <ActivityIndicator color={colors.primary} style={styles.shelfLoading} />
                  ) : shelfPicker.error ? (
                    <View style={styles.shelfMessage}>
                      <Text style={styles.errorInline}>{shelfPicker.error}</Text>
                      <Pressable onPress={shelfPicker.reload}><Text style={styles.shelfRetry}>Retry</Text></Pressable>
                    </View>
                  ) : shelfPicker.visible.length === 0 ? (
                    <Text style={styles.shelfEmpty}>
                      {shelfPicker.options.length === 0
                        ? "No return shelves configured. Ask admin to add shelves with purpose Return."
                        : shelfPicker.storageFilter === "cold"
                          ? "No available cold return shelves for this society."
                          : item.towerWing
                            ? `No available return shelves for tower ${item.towerWing}.`
                            : "No available ambient return shelves configured for this society."}
                    </Text>
                  ) : (
                    <>
                      <ShelfAssignmentForm
                        title="Return shelf"
                        shelf={selectedShelfCode}
                        row={selectedShelfRow}
                        suggested=""
                        storageFilter={shelfPicker.storageFilter}
                        rows={shelfPicker.rows}
                        options={shelfPicker.visible}
                        loading={false}
                        loadError={null}
                        onStorageFilterChange={shelfPicker.setStorageFilter}
                        onRowChange={setSelectedShelfRow}
                        onShelfChange={(code) => { setSelectedShelfCode(code); setActionError(null); }}
                        onRetryLoad={shelfPicker.reload}
                      />
                      <Pressable
                        style={[styles.receiveButton, styles.assignShelfButton, (actionBusy || !selectedShelfCode) && styles.assignButtonDisabled]}
                        onPress={() => void assignShelf(item)}
                        disabled={actionBusy || !selectedShelfCode}
                        accessibilityRole="button"
                      >
                        {actionBusy ? <ActivityIndicator color="#fff" /> : <Text style={styles.receiveButtonText}>Confirm shelf assignment</Text>}
                      </Pressable>
                    </>
                  )}
                  {actionError ? <Text style={styles.errorInline}>{actionError}</Text> : null}
                </View>
              ) : null}
            </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: { backgroundColor: colors.primary, paddingHorizontal: 14, paddingTop: 0, paddingBottom: 13 },
  eyebrow: { color: "rgba(255,255,255,0.64)", fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 5 },
  title: { color: "#fff", fontSize: 18, fontWeight: "800" },
  count: { color: colors.primary, backgroundColor: "#CFFAFE", overflow: "hidden", borderRadius: 12, paddingHorizontal: 9, paddingVertical: 3, fontSize: 10, fontWeight: "800" },
  subtitle: { color: "rgba(255,255,255,0.68)", fontSize: 12, marginTop: 5 },
  list: { padding: 14, paddingBottom: 30, flexGrow: 1 },
  detailContent: { paddingBottom: 28 },
  card: { backgroundColor: colors.surface, borderColor: "#E1E6EC", borderWidth: 1, borderRadius: 14, padding: 13, marginBottom: 10 },
  cardDetails: { flex: 1 },
  cardHead: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  residentBlock: { flex: 1, minWidth: 0 },
  resident: { color: colors.primary, fontSize: 14, fontWeight: "800" },
  packageLine: { color: "#718096", fontSize: 10, marginTop: 5 },
  statusBadge: { alignSelf: "flex-start", color: "#C81E4B", backgroundColor: "#FFF1F2", borderColor: "#FECDD3", borderWidth: 1, overflow: "hidden", borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4, fontSize: 9, fontWeight: "800" },
  cardStatusColumn: { alignItems: "flex-end", gap: 5 },
  shelfChip: { color: colors.primary, backgroundColor: "#E0F2FE", borderColor: "#BAE6FD", borderWidth: 1, borderRadius: 12, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 3, fontSize: 9, fontWeight: "800" },
  pickupAlertBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F0F9FF", borderColor: "#BAE6FD", borderWidth: 1, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9, marginBottom: 10 },
  pickupAlertText: { flex: 1, color: "#0369A1", fontSize: 11, fontWeight: "700", lineHeight: 16 },
  pickupPill: { marginTop: 9, flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", backgroundColor: "#F0F9FF", borderColor: "#BAE6FD", borderWidth: 1, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 },
  pickupPillText: { color: "#0369A1", fontSize: 11, fontWeight: "800" },
  pickupDetailCard: { backgroundColor: "#F0F9FF", borderWidth: 1, borderColor: "#BAE6FD", borderRadius: 14, padding: 14, marginHorizontal: 14, marginTop: 14 },
  pickupDetailHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  pickupDetailEyebrow: { color: "#0369A1", fontSize: 10, fontWeight: "900", letterSpacing: 0.9 },
  pickupDetailValue: { color: colors.primary, fontSize: 15, fontWeight: "800", marginTop: 6 },
  pickupDetailHint: { color: "#075985", fontSize: 12, marginTop: 4, lineHeight: 17 },
  reasonLine: { color: "#526174", fontSize: 11, marginTop: 9 },
  cardFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  detailsCue: { flexDirection: "row", alignItems: "center", gap: 2 },
  detailsCueText: { color: colors.primary, fontSize: 10, fontWeight: "800" },
  cardActions: { flexDirection: "row", gap: 8, marginTop: 10 },
  receiveButton: { flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  inlineShelfPicker: { marginTop: 12, borderTopWidth: 1, borderTopColor: "#E1E6EC", paddingTop: 12 },
  assignShelfButton: { marginTop: 10 },
  receiveButtonText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  requested: { color: "#718096", fontSize: 10 },
  stateBox: { alignItems: "center", justifyContent: "center", paddingHorizontal: 28, paddingVertical: 44 },
  stateTitle: { marginTop: 9, fontSize: 14, fontWeight: "800", color: "#4B5563" },
  stateBody: { marginTop: 5, fontSize: 12, color: "#8792A2", textAlign: "center", lineHeight: 18 },
  retry: { marginTop: 13, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: colors.primary, borderRadius: 9 },
  retryText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  errorInline: { color: colors.danger, marginTop: 9, fontSize: 11, textAlign: "center" },
  back: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 13 },
  backText: { color: "rgba(255,255,255,0.85)", fontSize: 12 },
  detailCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: "#E1E6EC", borderRadius: 14, padding: 14, marginHorizontal: 14, marginTop: 14 },
  statusLocation: { alignItems: "flex-end", gap: 4 },
  shelfLoading: { marginTop: 18 },
  shelfMessage: { marginTop: 10 },
  shelfRetry: { color: colors.primary, fontWeight: "800", fontSize: 12, marginTop: 8 },
  shelfEmpty: { color: "#718096", fontSize: 12, marginTop: 10 },
  assignButtonDisabled: { opacity: 0.65 },
  detailTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sectionTitle: { fontSize: 14, color: colors.primary, fontWeight: "800" },
  reason: { color: "#65758B", fontSize: 12, marginTop: 10 },
  note: { color: "#65758B", fontSize: 12, marginTop: 8 },
  sectionLabel: { color: colors.primary, fontWeight: "900", fontSize: 10, letterSpacing: 1, marginTop: 19, marginHorizontal: 18 },
  listHeader: { paddingBottom: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  embeddedCount: { fontSize: 11, fontWeight: "800", color: colors.primary },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginHorizontal: 14, marginTop: 10 },
  photoFrame: { width: 86, height: 86, borderRadius: 10, overflow: "hidden", backgroundColor: "#E8EDF2", position: "relative" },
  photoTapTarget: { ...StyleSheet.absoluteFill },
  photo: { width: "100%", height: "100%" },
  photoViewerRoot: { flex: 1, backgroundColor: "rgba(0,0,0,0.28)" },
  photoViewerOverlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  photoViewerClose: { position: "absolute", zIndex: 2, top: 38, right: 18, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(30,30,30,0.72)" },
  photoViewerArrow: { position: "absolute", zIndex: 2, top: "50%", width: 48, height: 48, marginTop: -24, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(30,30,30,0.72)" },
  photoViewerArrowLeft: { left: 14 },
  photoViewerArrowRight: { right: 14 },
  photoViewerHint: { position: "absolute", bottom: 28, color: "#fff", backgroundColor: "rgba(30,30,30,0.72)", overflow: "hidden", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, fontSize: 12 },
  zoomPhotoFrame: { alignItems: "center", justifyContent: "center", overflow: "visible" },
  zoomPhoto: { width: "100%", height: "100%" },
  photoFallback: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#E8EDF2" },
  photoFallbackText: { color: "#64748B", fontSize: 10, fontWeight: "800" },
  noPhotos: { color: "#718096", fontSize: 11, marginHorizontal: 18, marginTop: 8 },
});
