import { useCallback, useEffect, useRef, useState } from "react";
import type { CameraView, BarcodeScanningResult } from "expo-camera";
import { useIsFocused } from "@react-navigation/native";
import type { ResidentMatch } from "@/features/package-intake/services/intakeApi";
import { recognizeLabelFromUri } from "@/features/package-intake/services/labelOcr";
import { resolveCourierForDropdown } from "@/features/package-intake/utils/matchOcrCourier";

type EditedFlags = {
  courier: boolean;
  awb: boolean;
  name: boolean;
  tower: boolean;
  flat: boolean;
  weight: boolean;
  length: boolean;
  width: boolean;
  height: boolean;
};

const emptyEdited = (): EditedFlags => ({
  courier: false,
  awb: false,
  name: false,
  tower: false,
  flat: false,
  weight: false,
  length: false,
  width: false,
  height: false,
});

function isExpoGo(): boolean {
  try {
    // Nested under expo — resolve at runtime so Expo Go detection still works.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require("expo-constants").default as {
      appOwnership?: string | null;
    };
    return Constants.appOwnership === "expo";
  } catch {
    return false;
  }
}

function normalizeResidentTower(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .trim()
    .replace(/^(tower|twr|block|blk)\s*/i, "")
    .trim()
    .toUpperCase();
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function useLabelScanner(options?: {
  /**
   * Focus of the whole Scan flow (parent stack screen).
   * Prefer this over nested camera/details focus so OCR is not cancelled
   * when staff continues to package details.
   */
  flowFocused?: boolean;
  /** Admin-configured courier names for the society so OCR snaps to the dropdown value. */
  carriers?: readonly string[];
}) {
  const routeFocused = useIsFocused();
  const isFocused = options?.flowFocused ?? routeFocused;
  const carriersRef = useRef<readonly string[]>(options?.carriers ?? []);
  carriersRef.current = options?.carriers ?? [];
  const cameraRef = useRef<CameraView | null>(null);
  const barcodeRef = useRef("");
  const rawTextRef = useRef("");
  const photoIdRef = useRef<string | null>(null);
  /** Local file URI for the arrival/parcel frame (uploaded on confirm). */
  const photoUriRef = useRef<string | null>(null);
  const edited = useRef<EditedFlags>(emptyEdited());
  const ocrBusy = useRef(false);
  const ocrSession = useRef(0);
  const lastScanAt = useRef(0);
  const ocrSupported = useRef<boolean | null>(isExpoGo() ? false : null);

  // Match web: camera stays off until staff taps Open camera.
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  /** True while hard-restarting after a still (keeps UI from flashing Open camera). */
  const [cameraRestarting, setCameraRestarting] = useState(false);
  const cameraReadyRef = useRef(false);
  const [cameraEpoch, setCameraEpoch] = useState(0);
  const [scanningEnabled, setScanningEnabled] = useState(false);
  /** Next barcode scan should overwrite AWB (after Clear AWB / Scan barcode again). */
  const forceAwbFromScan = useRef(false);
  /** True only while the shutter still is in progress (blocks preview overlay). */
  const [reading, setReading] = useState(false);
  /** True while ML Kit is parsing the saved label file (camera stays live). */
  const [ocrRunning, setOcrRunning] = useState(false);
  const [status, setStatus] = useState("Open the camera to scan a shipping label");
  const [confidence, setConfidence] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [photoState, setPhotoState] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);

  const [courier, setCourier] = useState("");
  const [awb, setAwb] = useState("");
  const [name, setName] = useState("");
  const [tower, setTower] = useState("");
  const [flat, setFlat] = useState("");
  const [weight, setWeight] = useState("");
  const [length, setLength] = useState("");
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [packageDetailsHint, setPackageDetailsHint] = useState(false);

  const wasFocused = useRef(isFocused);

  // Leaving the Scan flow (Home / Shelf / …) turns the camera off.
  // Must use parent flow focus — not nested camera/details — or OCR L×W×H is cancelled
  // when staff taps Continue to package details.
  useEffect(() => {
    if (isFocused) return;
    ocrSession.current += 1;
    ocrBusy.current = false;
    setReading(false);
    cameraReadyRef.current = false;
    setCameraOn(false);
    setCameraReady(false);
    setScanningEnabled(false);
    setStatus("Open the camera to scan a shipping label");
  }, [isFocused]);

  // Remount only when returning to the Scan flow with camera already on (Android barcode rebind).
  // Do NOT remount on cameraOn toggle — startCamera already bumps once; double remount
  // blacks out the preview on some Samsung devices.
  useEffect(() => {
    const gainedFocus = isFocused && !wasFocused.current;
    wasFocused.current = isFocused;
    if (!gainedFocus || !cameraOn) return;
    cameraReadyRef.current = false;
    setCameraReady(false);
    setCameraEpoch((value) => value + 1);
  }, [isFocused, cameraOn]);

  // If OCR finished before the society's carrier list arrived, snap the unedited
  // OCR courier onto the matching Admin-configured dropdown option once loaded.
  useEffect(() => {
    if (edited.current.courier) return;
    const configured = options?.carriers ?? [];
    if (configured.length === 0) return;
    const currentAwb = barcodeRef.current || awb;
    if (!rawTextRef.current && !courier.trim() && !currentAwb.trim()) return;
    const resolved = resolveCourierForDropdown({
      ocrText: rawTextRef.current,
      parsedCourier: courier,
      awb: currentAwb,
      carriers: configured,
    });
    if (resolved && resolved !== courier) {
      setCourier(resolved);
    }
  }, [options?.carriers, courier, awb]);

  const setCourierEdited = useCallback((value: string) => {
    // Clearing courier lets a fresh OCR read fill it again.
    edited.current.courier = value.trim().length > 0;
    setCourier(value);
  }, []);
  const setAwbEdited = useCallback((value: string) => {
    const next = value.toUpperCase();
    // Empty field = staff wants a fresh barcode fill — do not treat as a locked edit.
    edited.current.awb = next.trim().length > 0;
    if (!next.trim()) forceAwbFromScan.current = true;
    setAwb(next);
  }, []);
  const setNameEdited = useCallback((value: string) => {
    edited.current.name = true;
    setName(value);
  }, []);
  const setWeightEdited = useCallback((value: string) => {
    edited.current.weight = true;
    setWeight(value);
  }, []);
  const setLengthEdited = useCallback((value: string) => {
    edited.current.length = true;
    setLength(value);
  }, []);
  const setWidthEdited = useCallback((value: string) => {
    edited.current.width = true;
    setWidth(value);
  }, []);
  const setHeightEdited = useCallback((value: string) => {
    edited.current.height = true;
    setHeight(value);
  }, []);
  const setTowerEdited = useCallback((value: string) => {
    edited.current.tower = true;
    setTower(value.toUpperCase());
  }, []);
  const setFlatEdited = useCallback((value: string) => {
    edited.current.flat = true;
    setFlat(value.toUpperCase());
  }, []);

  function applyResidentFields(resident: ResidentMatch) {
    const resolvedName = (resident.name || resident.unit || "").trim();
    if (resolvedName) {
      edited.current.name = true;
      setName(resolvedName);
    }
    if (resident.tower) {
      edited.current.tower = true;
      setTower(normalizeResidentTower(resident.tower));
    }
    if (resident.flatNumber) {
      edited.current.flat = true;
      setFlat(String(resident.flatNumber));
    }
  }

  /** When OCR missed tower/flat but directory matched by name, fill blanks only. */
  const hydrateEmptyFieldsFromResident = useCallback((resident: ResidentMatch) => {
    if (resident.name) {
      setName((prev) => (edited.current.name || prev.trim() ? prev : resident.name!));
    }
    if (resident.tower) {
      setTower((prev) =>
        edited.current.tower || prev.trim() ? prev : normalizeResidentTower(resident.tower),
      );
    }
    if (resident.flatNumber) {
      setFlat((prev) =>
        edited.current.flat || prev.trim() ? prev : String(resident.flatNumber),
      );
    }
  }, []);

  function bumpCamera() {
    cameraReadyRef.current = false;
    setCameraReady(false);
    setCameraEpoch((value) => value + 1);
  }

  function markCameraReady() {
    cameraReadyRef.current = true;
    setCameraReady(true);
  }

  function delay(ms: number) {
    return new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  async function waitForCameraReady(ms = 5000): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < ms) {
      if (cameraReadyRef.current && cameraRef.current) return true;
      await delay(80);
    }
    return Boolean(cameraReadyRef.current && cameraRef.current);
  }

  /**
   * Android often keeps the camera HAL locked after takePictureAsync.
   * Key remount alone is not enough — fully unmount, wait, then reopen.
   */
  async function hardRestartCamera(): Promise<boolean> {
    setCameraRestarting(true);
    try {
      cameraReadyRef.current = false;
      setCameraReady(false);
      setCameraOn(false);
      await delay(450);
      setCameraOn(true);
      setCameraEpoch((value) => value + 1);
      if (await waitForCameraReady(7000)) return true;

      cameraReadyRef.current = false;
      setCameraReady(false);
      setCameraOn(false);
      await delay(600);
      setCameraOn(true);
      setCameraEpoch((value) => value + 1);
      return waitForCameraReady(7000);
    } finally {
      setCameraRestarting(false);
    }
  }

  /** Restore live preview after a still capture. */
  async function recoverAfterStill() {
    await hardRestartCamera();
  }

  function cancelOcr(message?: string) {
    ocrSession.current += 1;
    ocrBusy.current = false;
    setReading(false);
    setOcrRunning(false);
    if (message) setError(message);
  }

  async function runOcrFromCamera(reason: string) {
    if (ocrBusy.current) return;

    // Expo Go has no ML Kit — skip capture so barcode scanning keeps working.
    if (ocrSupported.current === false || isExpoGo()) {
      ocrSupported.current = false;
      setReading(false);
      setConfidence(null);
      setStatus("Barcode locked · fill fields manually (OCR needs development build)");
      setError(
        "OCR is unavailable in Expo Go. Barcode AWB is filled — enter courier/name/tower/flat, or use a development build for OCR.",
      );
      return;
    }

    const camera = cameraRef.current;
    if (!camera || !cameraReady) {
      setError("Camera is not ready yet. Tap Scan barcode again, then retry OCR.");
      setScanningEnabled(true);
      bumpCamera();
      return;
    }

    const session = ocrSession.current;
    ocrBusy.current = true;
    // Overlay covers shutter + hardware restart only (not ML Kit).
    setReading(true);
    setStatus(reason);
    setError(null);
    let labelUri: string | null = null;
    try {
      // Local-only still for on-device ML Kit (never uploaded). Higher quality
      // preserves small thermal print near barcodes such as "COURIER: Delhivery".
      const photo = await withTimeout(
        camera.takePictureAsync({
          quality: 0.85,
          skipProcessing: true,
          shutterSound: false,
        }),
        8000,
        "Label capture timed out. Tap Scan barcode again, then Re-read label.",
      );
      if (session !== ocrSession.current) return;
      if (!photo?.uri) {
        setError("Could not capture label frame.");
        setScanningEnabled(true);
        return;
      }
      labelUri = photo.uri;
    } catch (err) {
      if (session !== ocrSession.current) return;
      setError(err instanceof Error ? err.message : "OCR failed");
      setStatus("OCR failed · tap Scan barcode again or Re-read label");
    } finally {
      // Must fully release the camera HAL before Snap parcel can work.
      setStatus("Restarting camera…");
      const live = await hardRestartCamera();
      setReading(false);
      if (!live && session === ocrSession.current) {
        setError("Camera did not restart. Tap Open camera, then Snap parcel.");
        setStatus("Camera needs reopen");
      }
    }

    if (!labelUri || session !== ocrSession.current) {
      if (session === ocrSession.current) {
        ocrBusy.current = false;
        setOcrRunning(false);
      }
      return;
    }

    // OCR on the saved file — camera is already live for Snap parcel.
    setOcrRunning(true);
    setStatus("Reading label text… · camera live — snap parcel now");
    try {
      // Emulator + Play Services often need >60s on first ML Kit Text Recognition use.
      const ocr = await withTimeout(
        recognizeLabelFromUri(labelUri),
        180000,
        "OCR timed out. Keep the label in frame and tap Re-read label.",
      );
      if (session !== ocrSession.current) return;
      setElapsedMs(ocr.elapsedMs);
      if (!ocr.available) {
        setStatus("Barcode locked · fill fields or rebuild app for OCR");
        setConfidence(null);
        setError(
          "OCR native module missing in this install. Rebuild the app on your phone with: npx expo run:android — then open camera and tap Re-read label. Barcode AWB is still filled.",
        );
        return;
      }
      ocrSupported.current = true;
      rawTextRef.current = ocr.text;
      const { parsed } = ocr;
      const resolvedCourier = resolveCourierForDropdown({
        ocrText: ocr.text,
        parsedCourier: parsed.courier,
        awb: barcodeRef.current || parsed.awb,
        carriers: carriersRef.current,
      });
      console.log(
        `[labelOcr] courier match: parsed=${parsed.courier} resolved=${resolvedCourier} carriers=[${carriersRef.current.join(", ")}]`,
      );
      if (!edited.current.courier && resolvedCourier) setCourier(resolvedCourier);
      if (!edited.current.awb && parsed.awb) {
        setAwb((prev) => {
          if (!prev.trim()) return parsed.awb!;
          if (/_/.test(prev) || /_V$/i.test(prev)) return parsed.awb!;
          if (/^\d{7,15}$/.test(parsed.awb!) && !/^\d{7,15}$/.test(prev.trim())) {
            return parsed.awb!;
          }
          return prev;
        });
      }
      if (!edited.current.name && parsed.recipientName) setName(parsed.recipientName);
      if (!edited.current.tower && parsed.tower) setTower(parsed.tower);
      if (!edited.current.flat && parsed.flatNumber) setFlat(parsed.flatNumber);
      if (!edited.current.weight && parsed.weightKg) setWeight(parsed.weightKg);
      if (!edited.current.length && parsed.lengthCm) setLength(parsed.lengthCm);
      if (!edited.current.width && parsed.widthCm) setWidth(parsed.widthCm);
      if (!edited.current.height && parsed.heightCm) setHeight(parsed.heightCm);
      if (parsed.weightKg || parsed.lengthCm || parsed.widthCm || parsed.heightCm) {
        setPackageDetailsHint(true);
      }
      const filled = [
        resolvedCourier,
        parsed.awb,
        parsed.recipientName,
        parsed.tower,
        parsed.flatNumber,
        parsed.weightKg,
        parsed.lengthCm,
      ].filter(Boolean).length;
      const score = ocr.text.length < 20 ? 30 : Math.min(95, 40 + filled * 12);
      setConfidence(score);
      if (!ocr.text) {
        setError("OCR returned no text. Hold the label steady in the blue frame and tap Re-read label.");
        setStatus("No text found in frame");
      } else if (filled === 0) {
        setError(
          `OCR read ${ocr.text.length} chars but could not parse name/tower/flat. Check the label is upright in frame.`,
        );
        setStatus("Label text read · parse incomplete");
      } else {
        setStatus(
          score < 45
            ? "Low OCR confidence — verify fields before confirm"
            : "Label read · verify fields",
        );
      }
      setPhotoState(`OCR ${ocr.elapsedMs}ms · ${ocr.text.length} chars`);
    } catch (err) {
      if (session !== ocrSession.current) return;
      setError(err instanceof Error ? err.message : "OCR failed");
      setStatus("OCR failed · tap Scan barcode again or Re-read label");
    } finally {
      if (session === ocrSession.current) {
        ocrBusy.current = false;
        setOcrRunning(false);
      }
    }
  }

  function onBarcodeScanned(result: BarcodeScanningResult) {
    if (!isFocused || !scanningEnabled || reading) return;
    const now = Date.now();
    if (now - lastScanAt.current < 1200) return;
    const data = (result.data ?? "").trim();
    if (data.length < 4) return;
    lastScanAt.current = now;
    barcodeRef.current = data;
    // Allow overwrite when staff cleared AWB or tapped Scan barcode again.
    if (!edited.current.awb || forceAwbFromScan.current) {
      setAwb(data.toUpperCase());
      edited.current.awb = false;
      forceAwbFromScan.current = false;
    }
    // Lock barcode only — do not auto-capture / OCR. takePictureAsync was
    // freezing the live preview on device; staff taps Re-read label for OCR.
    setScanningEnabled(false);
    setError(null);
    setStatus("Barcode locked · tap Scan barcode again to replace AWB, or Re-read label");
  }

  function rereadLabel() {
    if (ocrSupported.current === false || isExpoGo()) {
      setError(
        "OCR needs a development build (npx expo run:android). Barcode scanning still works in Expo Go.",
      );
      return;
    }
    if (!cameraOn) {
      setError("Open the camera first, then tap Re-read label (OCR).");
      return;
    }
    setScanningEnabled(false);
    void runOcrFromCamera("Re-reading label…");
  }

  function resumeScanning() {
    // Clear stuck OCR / still so "Reading…" cannot block the next barcode.
    cancelOcr();
    forceAwbFromScan.current = true;
    edited.current.awb = false;
    setError(null);
    setScanningEnabled(true);
    setStatus("Point at the tracking barcode · next scan fills AWB");
    // Remount recovers Android barcode listener after a lock; ready-gate avoids black preview.
    bumpCamera();
  }

  function stopCamera() {
    // Drop any in-flight OCR so "Reading…" cannot block the next package.
    cancelOcr();
    cameraReadyRef.current = false;
    setCameraOn(false);
    setCameraReady(false);
    setScanningEnabled(false);
    setStatus("Camera stopped · Open camera to scan again");
  }

  function startCamera() {
    cancelOcr();
    forceAwbFromScan.current = false;
    setCameraOn(true);
    setScanningEnabled(true);
    setError(null);
    setStatus("Point at the tracking barcode");
    bumpCamera();
  }

  /**
   * Clears label fields.
   * keepCamera: true after "Scan another package" so bulk intake stays in flow.
   * keepCamera: false for Clear / first open / leaving the tab.
   */
  function resetScanner(options?: { keepCamera?: boolean }) {
    cancelOcr();
    barcodeRef.current = "";
    rawTextRef.current = "";
    photoIdRef.current = null;
    photoUriRef.current = null;
    edited.current = emptyEdited();
    lastScanAt.current = 0;
    forceAwbFromScan.current = false;
    setCourier("");
    setAwb("");
    setName("");
    setTower("");
    setFlat("");
    setWeight("");
    setLength("");
    setWidth("");
    setHeight("");
    setPackageDetailsHint(false);
    setConfidence(null);
    setElapsedMs(null);
    setError(null);
    setPhotoState(null);

    if (options?.keepCamera) {
      setCameraOn(true);
      setScanningEnabled(true);
      setStatus("Point at the tracking barcode");
      bumpCamera();
      return;
    }

    cameraReadyRef.current = false;
    setCameraOn(false);
    setCameraReady(false);
    setScanningEnabled(false);
    setStatus("Open the camera to scan a shipping label");
  }

  const canScan = isFocused && cameraOn && scanningEnabled && !reading;

  return {
    cameraRef,
    barcodeRef,
    rawTextRef,
    photoIdRef,
    photoUriRef,
    cameraOn,
    cameraReady,
    cameraRestarting,
    cameraEpoch,
    scanningEnabled: canScan,
    reading,
    ocrRunning,
    status,
    confidence,
    error,
    photoState,
    elapsedMs,
    courier,
    awb,
    name,
    tower,
    flat,
    weight,
    length,
    width,
    height,
    packageDetailsHint,
    setError,
    setCourierEdited,
    setAwbEdited,
    setNameEdited,
    setTowerEdited,
    setFlatEdited,
    setWeightEdited,
    setLengthEdited,
    setWidthEdited,
    setHeightEdited,
    applyResidentFields,
    hydrateEmptyFieldsFromResident,
    onBarcodeScanned,
    onCameraReady: markCameraReady,
    waitForCameraReady,
    recoverAfterStill,
    rereadLabel,
    resumeScanning,
    stopCamera,
    startCamera,
    resetScanner,
  };
}
