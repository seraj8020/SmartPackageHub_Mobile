import "@/test/nativeMocks";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useRef } from "react";
import NetInfo from "@react-native-community/netinfo";
import * as FileSystem from "expo-file-system/legacy";
import { useResidentMatching } from "@/features/package-intake/hooks/useResidentMatching";
import { useLabelScanner } from "@/features/package-intake/hooks/useLabelScanner";
import { usePackageIntake } from "@/features/package-intake/hooks/usePackageIntake";
import { stubFetch } from "@/test/testUtils";

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { appOwnership: null },
}));

jest.mock("@react-navigation/native", () => ({
  useIsFocused: () => true,
}));

jest.mock("@/features/package-intake/services/intakeApi", () => ({
  matchResident: jest.fn(async () => ({ status: "missing", matches: [] })),
  searchResidents: jest.fn(async () => []),
  getIntakeCarriers: jest.fn(async () => []),
  getMarketplaceReturnPolicies: jest.fn(async () => []),
  confirmIntake: jest.fn(),
  linkParcelPhoto: jest.fn(),
  uploadDamagePhoto: jest.fn(),
  uploadParcelPhoto: jest.fn(),
}));

jest.mock("@/features/package-intake/services/labelOcr", () => ({
  recognizeLabelFromUri: jest.fn(async () => ({ text: "" })),
}));

jest.mock("@/features/package-intake/services/intakeQueueDb", () => ({
  enqueueIntake: jest.fn(),
}));

jest.mock("@/features/package-intake/services/intakeQueueSync", () => ({
  flushIntakeQueue: jest.fn(),
}));

jest.mock("@/features/package-intake/services/intakeCacheSync", () => ({
  syncStaffCacheAfterIntake: jest.fn(),
}));

jest.mock("@/shared/utils/createClientId", () => ({
  createClientId: () => "client-1",
}));

jest.mock("@/shared/utils/compressImageForUpload", () => ({
  compressImageIfNeeded: jest.fn(async (uri: string) => uri),
}));

const intakeApi = jest.requireMock("@/features/package-intake/services/intakeApi");
const ocrApi = jest.requireMock("@/features/package-intake/services/labelOcr");
const queueDb = jest.requireMock("@/features/package-intake/services/intakeQueueDb");

const fakeCamera = {
  takePictureAsync: jest.fn(async () => ({ uri: "file://parcel.jpg" })),
};

async function keepCameraReady(result: { current: { cameraRef: { current: unknown }; cameraOn: boolean; onCameraReady: () => void; reading: boolean; cameraRestarting: boolean } }) {
  await waitFor(
    () => {
      result.current.cameraRef.current = fakeCamera as never;
      if (result.current.cameraOn) result.current.onCameraReady();
      expect(result.current.reading || result.current.cameraRestarting).toBe(false);
    },
    { timeout: 18000, interval: 60 },
  );
}

describe("intake hooks", () => {
  jest.setTimeout(60000);
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    intakeApi.matchResident.mockResolvedValue({ status: "missing", matches: [] });
    intakeApi.searchResidents.mockResolvedValue([]);
    (NetInfo.fetch as jest.Mock).mockResolvedValue({ isConnected: true, isInternetReachable: true });
  });

  it("matches residents from tower and flat", async () => {
    const { result } = renderHook(() => {
      const alive = useRef(true);
      const manualPick = useRef(false);
      return useResidentMatching({
        alive,
        manualPick,
        societyId: "soc-1",
        tower: "A",
        flat: "101",
        name: "Asha",
      });
    });
    await waitFor(() => expect(result.current.match.status).toBe("missing"));
  });

  it("covers matched, ambiguous, error, search, and manual pick", async () => {
    intakeApi.matchResident.mockResolvedValueOnce({
      status: "matched",
      matches: [{ id: "r1", name: "Asha", unit: "A-101", isActive: true }],
    });
    const matched = renderHook(() => {
      const alive = useRef(true);
      const manualPick = useRef(false);
      return useResidentMatching({
        alive,
        manualPick,
        societyId: "soc-1",
        tower: "A",
        flat: "101",
        name: "Asha",
      });
    });
    await waitFor(() => expect(matched.result.current.match.status).toBe("matched"));

    intakeApi.matchResident.mockResolvedValueOnce({
      status: "ambiguous",
      matches: [
        { id: "r1", name: "Asha", unit: "A-101", isActive: true },
        { id: "r2", name: "Asha R", unit: "A-102", isActive: true },
      ],
    });
    const ambiguous = renderHook(() => {
      const alive = useRef(true);
      const manualPick = useRef(false);
      return useResidentMatching({
        alive,
        manualPick,
        societyId: "soc-1",
        tower: "B",
        flat: "202",
        name: "",
      });
    });
    await waitFor(() => expect(ambiguous.result.current.match.status).toBe("ambiguous"));

    intakeApi.matchResident.mockRejectedValueOnce(new Error("Directory lookup failed"));
    const failed = renderHook(() => {
      const alive = useRef(true);
      const manualPick = useRef(false);
      return useResidentMatching({
        alive,
        manualPick,
        societyId: "soc-1",
        tower: "C",
        flat: "303",
        name: "",
      });
    });
    await waitFor(() => expect(failed.result.current.match.status).toBe("error"));

    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({ isConnected: false });
    const offline = renderHook(() => {
      const alive = useRef(true);
      const manualPick = useRef(false);
      return useResidentMatching({
        alive,
        manualPick,
        societyId: "soc-1",
        tower: "D",
        flat: "404",
        name: "",
      });
    });
    await waitFor(() => expect(offline.result.current.match.status).toBe("missing"));

    intakeApi.searchResidents.mockResolvedValue([{ id: "r1", name: "Asha", unit: "A-101", isActive: true }]);
    act(() => {
      matched.result.current.setQuery("as");
    });
    await waitFor(() => expect(matched.result.current.searchHits).toHaveLength(1));
    act(() => {
      matched.result.current.selectResident({ id: "r1", name: "Asha", unit: "A-101", isActive: true });
      matched.result.current.resetMatching();
    });
    expect(matched.result.current.match.status).toBe("idle");
  });

  it("starts the scanner, locks a barcode, and resets", () => {
    const { result } = renderHook(() => useLabelScanner({ flowFocused: true }));
    expect(result.current.cameraOn).toBe(false);
    act(() => {
      result.current.startCamera();
    });
    expect(result.current.cameraOn).toBe(true);
    act(() => {
      result.current.onCameraReady();
      result.current.onBarcodeScanned({ data: "AWB9999", type: "code128" } as never);
      result.current.setCourierEdited("Amazon");
      result.current.setAwbEdited("AWB9999");
      result.current.setNameEdited("Asha");
      result.current.setTowerEdited("A");
      result.current.setFlatEdited("101");
      result.current.setWeightEdited("1");
      result.current.setLengthEdited("2");
      result.current.setWidthEdited("3");
      result.current.setHeightEdited("4");
      result.current.applyResidentFields({
        id: "r1",
        name: "Asha",
        unit: "A-101",
        tower: "Tower A",
        flatNumber: "101",
        isActive: true,
      });
      result.current.resumeScanning();
      result.current.stopCamera();
      result.current.resetScanner({ keepCamera: true });
      result.current.resetScanner();
    });
    expect(result.current.cameraOn).toBe(false);
  });

  it("reads a label with OCR and hydrates empty resident fields", async () => {
    ocrApi.recognizeLabelFromUri.mockResolvedValue({
      available: true,
      text: "AMAZON AWB1234567890 ASHA TOWER A FLAT 101 1.2 KG 10 x 8 x 4",
      elapsedMs: 20,
      parsed: {
        courier: "Amazon",
        awb: "AWB1234567890",
        recipientName: "Asha",
        tower: "A",
        flatNumber: "101",
        weightKg: "1.2",
        lengthCm: "10",
        widthCm: "8",
        heightCm: "4",
      },
    });
    const { result } = renderHook(() => useLabelScanner({ flowFocused: true }));
    act(() => {
      result.current.startCamera();
      result.current.cameraRef.current = fakeCamera as never;
      result.current.onCameraReady();
    });
    act(() => {
      result.current.onBarcodeScanned({ data: "AWB1", type: "code128" } as never);
      result.current.onBarcodeScanned({ data: "xy", type: "code128" } as never);
      result.current.rereadLabel();
    });
    await keepCameraReady(result);
    await waitFor(() => expect(result.current.courier).toBe("Amazon"));
    act(() => {
      result.current.hydrateEmptyFieldsFromResident({
        id: "r1",
        name: "Asha",
        unit: "A-101",
        tower: "Tower A",
        flatNumber: "101",
        isActive: true,
      });
      result.current.setAwbEdited("");
      result.current.resetScanner({ keepCamera: true });
    });
    expect(result.current.cameraOn).toBe(true);
  });

  it("covers OCR missing module, empty text, and capture errors", async () => {
    const { result } = renderHook(() => useLabelScanner({ flowFocused: true }));
    act(() => {
      result.current.rereadLabel();
    });
    expect(result.current.error).toMatch(/Open the camera first/);
    act(() => {
      result.current.startCamera();
      result.current.cameraRef.current = fakeCamera as never;
      result.current.onCameraReady();
    });
    ocrApi.recognizeLabelFromUri.mockResolvedValueOnce({ available: false, text: "", elapsedMs: 1, parsed: {} });
    act(() => {
      result.current.rereadLabel();
    });
    await keepCameraReady(result);
    await waitFor(() => expect(result.current.error).toMatch(/OCR native module missing/));
    ocrApi.recognizeLabelFromUri.mockResolvedValueOnce({
      available: true,
      text: "",
      elapsedMs: 1,
      parsed: {},
    });
    act(() => {
      result.current.cameraRef.current = fakeCamera as never;
      result.current.onCameraReady();
      result.current.rereadLabel();
    });
    await keepCameraReady(result);
    await waitFor(() => expect(result.current.error).toMatch(/OCR returned no text/));
    fakeCamera.takePictureAsync.mockResolvedValueOnce({ uri: "" });
    act(() => {
      result.current.cameraRef.current = fakeCamera as never;
      result.current.onCameraReady();
      result.current.rereadLabel();
    });
    await keepCameraReady(result);
    await waitFor(() => expect(result.current.error).toMatch(/Could not capture label frame/));
  });

  it("validates intake confirm and can reset", async () => {
    const { result } = renderHook(() =>
      usePackageIntake({
        societyId: "soc-1",
        staffUserId: "staff-1",
        defaultStaffName: "hub.staff",
        flowFocused: true,
      }),
    );
    await waitFor(() => expect(result.current.staffName).toBeTruthy());
    await act(async () => {
      await result.current.confirm();
    });
    expect(result.current.error).toMatch(/Courier is required/);
    act(() => {
      result.current.setCourierEdited("Amazon");
      result.current.setIsCod(true);
      result.current.setCodAmount("");
    });
    await act(async () => {
      await result.current.confirm();
    });
    expect(result.current.error).toMatch(/COD amount/);
    await act(async () => {
      await result.current.snapParcelPhoto();
      await result.current.markDamaged();
    });
    act(() => {
      result.current.chooseResident({ id: "r1", name: "Asha", unit: "A-101", isActive: true });
      result.current.reset();
    });
  });

  it("snaps photos, confirms intake, and queues offline work", async () => {
    (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValue("YmFzZTY0");
    intakeApi.confirmIntake.mockResolvedValue({
      intakeId: "in-1",
      packageId: "pkg-1",
      pkgNumber: "PKG001",
      photoStored: false,
    });
    intakeApi.uploadParcelPhoto.mockResolvedValue(undefined);
    intakeApi.linkParcelPhoto.mockResolvedValue(undefined);
    const { result } = renderHook(() =>
      usePackageIntake({
        societyId: "soc-1",
        staffUserId: "staff-1",
        defaultStaffName: "hub.staff",
        flowFocused: true,
      }),
    );
    await waitFor(() => expect(result.current.staffName).toBeTruthy());
    act(() => {
      result.current.startCamera();
      result.current.cameraRef.current = fakeCamera as never;
      result.current.onCameraReady();
      result.current.setCourierEdited("Amazon");
      result.current.setAwbEdited("AWB12345");
      result.current.setFlatEdited("101");
      result.current.setNameEdited("Asha");
      result.current.setTowerEdited("A");
    });
    await act(async () => {
      const snap = result.current.snapParcelPhoto();
      await keepCameraReady(result);
      await snap;
    });
    await act(async () => {
      const damage = result.current.markDamaged();
      await keepCameraReady(result);
      await damage;
    });
    act(() => {
      result.current.setDamageNote("dented");
      result.current.setCategory("Parcel");
      result.current.setIsColdStorage(true);
    });
    await act(async () => {
      const confirm = result.current.confirm();
      await keepCameraReady(result);
      await confirm;
    });
    await waitFor(() => expect(result.current.receipt?.pkgNumber).toBe("PKG001"));
  });

  it("queues intake when offline and reports hub rejections", async () => {
    (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValue("YmFzZTY0");
    queueDb.enqueueIntake.mockResolvedValue({ pkgNumber: "PKGQ", queuedOffline: true });
    const offline = renderHook(() =>
      usePackageIntake({
        societyId: "soc-1",
        staffUserId: "staff-1",
        defaultStaffName: "hub.staff",
        flowFocused: true,
      }),
    );
    await waitFor(() => expect(offline.result.current.staffName).toBeTruthy());
    act(() => {
      offline.result.current.startCamera();
      offline.result.current.cameraRef.current = fakeCamera as never;
      offline.result.current.onCameraReady();
      offline.result.current.setCourierEdited("Amazon");
      offline.result.current.setAwbEdited("AWB99999");
      offline.result.current.setFlatEdited("102");
    });
    (NetInfo.fetch as jest.Mock).mockResolvedValue({ isConnected: false, isInternetReachable: false });
    await act(async () => {
      const offlineConfirm = offline.result.current.confirm();
      await keepCameraReady(offline.result);
      await offlineConfirm;
    });
    await waitFor(() => expect(offline.result.current.receipt?.queuedOffline).toBe(true));

    (NetInfo.fetch as jest.Mock).mockResolvedValue({ isConnected: true, isInternetReachable: true });
    intakeApi.uploadParcelPhoto.mockRejectedValue(new Error("Network request failed"));
    const flake = renderHook(() =>
      usePackageIntake({
        societyId: "soc-1",
        staffUserId: "staff-1",
        defaultStaffName: "hub.staff",
        flowFocused: true,
      }),
    );
    await waitFor(() => expect(flake.result.current.staffName).toBeTruthy());
    act(() => {
      flake.result.current.startCamera();
      flake.result.current.cameraRef.current = fakeCamera as never;
      flake.result.current.onCameraReady();
      flake.result.current.setCourierEdited("Amazon");
      flake.result.current.setAwbEdited("AWB88888");
      flake.result.current.setFlatEdited("103");
    });
    await act(async () => {
      const flakeConfirm = flake.result.current.confirm();
      await keepCameraReady(flake.result);
      await flakeConfirm;
    });
    await waitFor(() => expect(flake.result.current.error).toMatch(/Saved offline/));

    intakeApi.uploadParcelPhoto.mockResolvedValue(undefined);
    intakeApi.confirmIntake.mockRejectedValue(new Error("Duplicate AWB"));
    const rejected = renderHook(() =>
      usePackageIntake({
        societyId: "soc-1",
        staffUserId: "staff-1",
        defaultStaffName: "hub.staff",
        flowFocused: true,
      }),
    );
    await waitFor(() => expect(rejected.result.current.staffName).toBeTruthy());
    act(() => {
      rejected.result.current.startCamera();
      rejected.result.current.cameraRef.current = fakeCamera as never;
      rejected.result.current.onCameraReady();
      rejected.result.current.setCourierEdited("Amazon");
      rejected.result.current.setAwbEdited("AWB77777");
      rejected.result.current.setFlatEdited("104");
    });
    await act(async () => {
      const rejectedConfirm = rejected.result.current.confirm();
      await keepCameraReady(rejected.result);
      await rejectedConfirm;
    });
    await waitFor(() => expect(rejected.result.current.error).toBe("Duplicate AWB"));
  });

  it("covers scanner idle, duplicate barcode, and unfocused OCR guards", async () => {
    const idle = renderHook(() => useLabelScanner({ flowFocused: false }));
    act(() => {
      idle.result.current.startCamera();
      idle.result.current.onBarcodeScanned({ data: "AWB12345", type: "code128" } as never);
    });
    const focused = renderHook(() => useLabelScanner({ flowFocused: true }));
    act(() => {
      focused.result.current.startCamera();
      focused.result.current.onCameraReady();
      focused.result.current.onBarcodeScanned({ data: "AWB12345", type: "code128" } as never);
      focused.result.current.onBarcodeScanned({ data: "AWB12345", type: "code128" } as never);
      focused.result.current.rereadLabel();
    });
    await waitFor(() =>
      expect(focused.result.current.error).toMatch(/Camera is not ready yet|Open the camera first/),
    );
  });

  it("reports incomplete OCR parses and low-confidence reads", async () => {
    ocrApi.recognizeLabelFromUri.mockResolvedValue({
      available: true,
      text: "UNREADABLE LABEL TEXT WITHOUT STRUCTURE",
      elapsedMs: 12,
      parsed: {},
    });
    const { result } = renderHook(() => useLabelScanner({ flowFocused: true }));
    act(() => {
      result.current.startCamera();
      result.current.cameraRef.current = fakeCamera as never;
      result.current.onCameraReady();
    });
    act(() => {
      result.current.cameraRef.current = fakeCamera as never;
      result.current.onCameraReady();
      result.current.rereadLabel();
    });
    await keepCameraReady(result);
    await waitFor(() => expect(result.current.status).toMatch(/parse incomplete/));

    ocrApi.recognizeLabelFromUri.mockResolvedValue({
      available: true,
      text: "AMZ",
      elapsedMs: 8,
      parsed: { courier: "Amazon" },
    });
    act(() => {
      result.current.cameraRef.current = fakeCamera as never;
      result.current.onCameraReady();
      result.current.rereadLabel();
    });
    await keepCameraReady(result);
    await waitFor(() => expect(result.current.status).toMatch(/Low OCR confidence/));
  });
});
