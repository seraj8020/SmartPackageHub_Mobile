import "@/test/nativeMocks";
import { Alert } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { StaffHomeScreen } from "@/features/package-intake/screens/StaffHomeScreen";
import { StaffScanScreen } from "@/features/package-intake/screens/StaffScanScreen";
import { StaffScanCameraScreen } from "@/features/package-intake/screens/StaffScanCameraScreen";
import { StaffScanDetailsScreen } from "@/features/package-intake/screens/StaffScanDetailsScreen";
import { StaffTabPlaceholderScreen } from "@/features/package-intake/screens/StaffTabPlaceholderScreen";
import { PackageIntakeScreen } from "@/features/package-intake/screens/PackageIntakeScreen";
import { StaffScanPlaceholderScreen } from "@/features/package-intake/screens/StaffScanPlaceholderScreen";
import { renderWithProviders, staffSession, stubFetch } from "@/test/testUtils";

const mockNavigate = jest.fn();
const mockDispatch = jest.fn();
const mockGoBack = jest.fn();
const mockCanGoBack = jest.fn(() => false);
const mockParentNav = {
  canGoBack: () => true,
  goBack: jest.fn(),
  navigate: mockNavigate,
};
const mockNavigation = {
  navigate: mockNavigate,
  dispatch: mockDispatch,
  goBack: mockGoBack,
  canGoBack: mockCanGoBack,
  getParent: () => mockParentNav,
};

jest.mock("@react-navigation/native", () => {
  const actual = jest.requireActual("@react-navigation/native");
  return {
    ...actual,
    useNavigation: () => mockNavigation,
    useFocusEffect: (cb: () => void | (() => void)) => {
      const React = require("react");
      React.useEffect(() => cb(), [cb]);
    },
    useIsFocused: () => true,
  };
});

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getStaffSession: jest.fn(),
  clearStaffSession: jest.fn(async () => undefined),
}));

jest.mock("@/shared/services/packageApi", () => ({
  getSocieties: jest.fn(async () => [{ id: "soc-1", name: "Prestige" }]),
  getSocietyPackages: jest.fn(async () => []),
  getSocietyDispatchedPackages: jest.fn(async () => []),
  getSocietyDeliveredPackages: jest.fn(async () => []),
  clearSocietiesCache: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/staffPackageCache", () => ({
  getCachedStaffPackages: jest.fn(() => null),
  isStaffPackagesCacheFresh: jest.fn(() => false),
  setCachedStaffPackages: jest.fn(),
  subscribeToStaffPackages: jest.fn(() => jest.fn()),
  clearStaffPackagesCache: jest.fn(),
}));

jest.mock("@/features/package-handover/services/handoverPackageCache", () => ({
  invalidateDispatchedPackagesCache: jest.fn(),
}));

jest.mock("@/features/package-returns/services/packageReturnApi", () => ({
  getSocietyPackageReturns: jest.fn(async () => []),
}));

jest.mock("@/features/package-inbox/services/arrivalPhotoHeaders", () => ({
  clearArrivalPhotoHeadersCache: jest.fn(),
}));

jest.mock("@/features/shelf-management/services/shelfInventoryApi", () => ({
  clearShelfInventoryCache: jest.fn(),
}));

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: { removeToken: jest.fn(async () => undefined) },
}));

jest.mock("@/features/package-intake/services/intakeQueueSync", () => ({
  startIntakeQueueSync: jest.fn(),
  subscribeIntakeQueue: jest.fn(() => jest.fn()),
  flushIntakeQueue: jest.fn(async () => ({ lastError: null })),
}));

jest.mock("@/features/package-intake/services/intakeQueueDb", () => ({
  getLatestIntakeQueueError: jest.fn(async () => null),
}));

const mockIntake = {
  cameraRef: { current: null },
  cameraOn: false,
  cameraRestarting: false,
  cameraEpoch: 0,
  scanningEnabled: true,
  reading: false,
  status: "Ready",
  confidence: null,
  photoState: null,
  onBarcodeScanned: jest.fn(),
  onCameraReady: jest.fn(),
  startCamera: jest.fn(),
  rereadLabel: jest.fn(),
  ocrRunning: false,
  resumeScanning: jest.fn(),
  parcelPhotoReady: false,
  damaged: false,
  damageNote: "",
  staffName: "hub.staff",
  snapParcelPhoto: jest.fn(async () => undefined),
  markDamaged: jest.fn(async () => undefined),
  setDamageNote: jest.fn(),
  setStaffName: jest.fn(),
  error: null,
  weight: "",
  length: "",
  width: "",
  height: "",
  setDetailsOpen: jest.fn(),
  stopCamera: jest.fn(),
  reset: jest.fn(),
  receipt: null,
  courier: "Amazon",
  carriers: ["Amazon", "Blue Dart Express", "Delhivery"],
  carriersLoading: false,
  refreshCarriers: jest.fn(async () => undefined),
  sellerName: "Flipkart",
  setSellerName: jest.fn(),
  returnPolicies: [],
  returnPoliciesLoading: false,
  refreshReturnPolicies: jest.fn(async () => undefined),
  vacationHoldCheck: {
    hasActiveHold: false,
    blocked: false,
    remainingDays: 0,
    returnWindowDays: 7,
    isNonReturnable: false,
    reason: null,
  },
  damageState: null,
  awb: "AWB1",
  name: "Rehan",
  tower: "A",
  flat: "101",
  setCourierEdited: jest.fn(),
  setAwbEdited: jest.fn(),
  setNameEdited: jest.fn(),
  setTowerEdited: jest.fn(),
  setFlatEdited: jest.fn(),
  detailsOpen: false,
  category: "Parcel",
  isColdStorage: false,
  isCod: false,
  codAmount: "",
  setWeight: jest.fn(),
  setLength: jest.fn(),
  setWidth: jest.fn(),
  setHeight: jest.fn(),
  setCategory: jest.fn(),
  setIsColdStorage: jest.fn(),
  setIsCod: jest.fn(),
  setCodAmount: jest.fn(),
  match: { status: "idle" },
  chooseResident: jest.fn(),
  query: "",
  searching: false,
  searchHits: [],
  setQuery: jest.fn(),
  canConfirm: true,
  busy: false,
  confirm: jest.fn(async () => undefined),
  cameraReady: true,
};

jest.mock("@/features/package-intake/context/PackageIntakeSessionContext", () => ({
  PackageIntakeSessionProvider: ({ children }: { children: React.ReactNode }) => children,
  usePackageIntakeSession: () => mockIntake,
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");

describe("staff intake screens", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    sessionApi.getStaffSession.mockResolvedValue(staffSession);
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  });

  it("renders staff home tiles", async () => {
    renderWithProviders(<StaffHomeScreen />);
    await waitFor(() => expect(screen.getByText("Received")).toBeTruthy());
    expect(screen.getByText("Scan")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Settings"));
    expect(Alert.alert).toHaveBeenCalled();
    fireEvent.press(screen.getByText("Received"));
    expect(mockNavigate).toHaveBeenCalledWith("Inbox");
    fireEvent.press(screen.getByText("On shelf"));
    expect(mockNavigate).toHaveBeenCalledWith("Shelf");
    fireEvent.press(screen.getByText("Out for delivery"));
    expect(mockNavigate).toHaveBeenCalledWith("Route");
    fireEvent.press(screen.getByText("Handover"));
    expect(mockNavigate).toHaveBeenCalledWith("Hand");
    fireEvent.press(screen.getByText("Returns"));
    expect(mockNavigate).toHaveBeenCalledWith("Returns");
    fireEvent.press(screen.getByText("Shelf map"));
    expect(mockNavigate).toHaveBeenCalledWith("Map");
    fireEvent.press(screen.getByText("Delivered today"));
    expect(mockNavigate).toHaveBeenCalledWith("Done");
    fireEvent.press(screen.getByText("Scan"));
    expect(mockNavigate).toHaveBeenCalledWith("Scan");
  });

  it("redirects staff home when signed out", async () => {
    sessionApi.getStaffSession.mockResolvedValue(null);
    renderWithProviders(<StaffHomeScreen />);
    await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
  });

  it("shows scan loading then camera flow", async () => {
    sessionApi.getStaffSession.mockResolvedValue(null);
    const { unmount } = renderWithProviders(<StaffScanScreen />);
    expect(screen.getByText("Loading session…")).toBeTruthy();
    unmount();
    sessionApi.getStaffSession.mockResolvedValue(staffSession);
    renderWithProviders(
      <NavigationContainer>
        <StaffScanScreen />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Scan package")).toBeTruthy());
  });

  it("renders camera and details screens from the intake session", () => {
    renderWithProviders(<StaffScanCameraScreen />);
    expect(screen.getByText("Continue to package details")).toBeTruthy();
    fireEvent.press(screen.getByText("Scan barcode again"));
    expect(mockIntake.resumeScanning).toHaveBeenCalled();
    renderWithProviders(<StaffScanDetailsScreen />);
    expect(screen.getByText("Confirm intake · Received")).toBeTruthy();
    fireEvent.press(screen.getByText("Confirm intake · Received"));
    expect(mockIntake.confirm).toHaveBeenCalled();
    fireEvent.press(screen.getByText("Back to camera"));
    expect(mockNavigate).toHaveBeenCalledWith("ScanCamera");
    fireEvent.press(screen.getByText("Clear and rescan"));
    expect(mockIntake.reset).toHaveBeenCalled();
  });

  it("lists all active admin-configured sellers/marketplaces in the scan intake dropdown", () => {
    mockIntake.returnPolicies = [
      { id: "p1", sellerName: "Flipkart", category: null, returnWindowDays: 7, isNonReturnable: false, notes: null, isActive: true },
      { id: "p2", sellerName: "Flipkart", category: "Apparel & Accessories", returnWindowDays: 10, isNonReturnable: false, notes: null, isActive: true },
      { id: "p3", sellerName: "Amazon.in", category: "Smartphones & Electronics", returnWindowDays: 7, isNonReturnable: false, notes: null, isActive: true },
      { id: "p4", sellerName: "Meesho", category: null, returnWindowDays: 7, isNonReturnable: false, notes: null, isActive: true },
      { id: "p5", sellerName: "DisabledStore", category: "DisabledCat", returnWindowDays: 7, isNonReturnable: false, notes: null, isActive: false },
    ] as never;
    mockIntake.detailsOpen = true;
    renderWithProviders(<StaffScanDetailsScreen />);
    fireEvent.press(screen.getByLabelText("Courier"));
    expect(screen.getByText("Blue Dart Express")).toBeTruthy();
    fireEvent.press(screen.getByText("Blue Dart Express"));
    expect(mockIntake.setCourierEdited).toHaveBeenCalledWith("Blue Dart Express");

    fireEvent.press(screen.getByLabelText("Seller / Marketplace"));
    expect(screen.getByText("Amazon.in")).toBeTruthy();
    expect(screen.getByText("Meesho")).toBeTruthy();
    expect(screen.queryByText("DisabledStore")).toBeNull();
    fireEvent.press(screen.getByText("Amazon.in"));
    expect(mockIntake.setSellerName).toHaveBeenCalledWith("Amazon.in");

    fireEvent.press(screen.getByLabelText("Category"));
    expect(screen.getByText("Apparel & Accessories")).toBeTruthy();
    expect(screen.queryByText("DisabledCat")).toBeNull();
    fireEvent.press(screen.getByText("Apparel & Accessories"));
    expect(mockIntake.setCategory).toHaveBeenCalledWith("Apparel & Accessories");
    mockIntake.detailsOpen = false;
    mockIntake.returnPolicies = [];
  });

  it("shows refusal alert banner on scan details when vacation hold blocks parcel intake", () => {
    mockIntake.canConfirm = false;
    mockIntake.vacationHoldCheck = {
      hasActiveHold: true,
      blocked: true,
      remainingDays: 8,
      returnWindowDays: 7,
      isNonReturnable: false,
      reason:
        "Do not accept parcel: resident is on vacation hold for 8 more days (until 2027-01-03), which meets or exceeds Flipkart's 7-day return window.",
    };
    renderWithProviders(<StaffScanDetailsScreen />);
    expect(screen.getByText("Do not accept parcel")).toBeTruthy();
    expect(screen.getByText(/8 more days/)).toBeTruthy();
    mockIntake.canConfirm = true;
    mockIntake.vacationHoldCheck = {
      hasActiveHold: false,
      blocked: false,
      remainingDays: 0,
      returnWindowDays: 7,
      isNonReturnable: false,
      reason: null,
    };
  });

  it("shows camera extras, errors, and a saved intake receipt", async () => {
    mockIntake.weight = "1";
    mockIntake.length = "2";
    mockIntake.width = "3";
    mockIntake.height = "4";
    mockIntake.error = "Scan failed";
    mockIntake.cameraOn = true;
    mockIntake.parcelPhotoReady = false;
    renderWithProviders(<StaffScanCameraScreen />);
    expect(screen.getByText("OCR package size")).toBeTruthy();
    expect(screen.getByText("Scan failed")).toBeTruthy();
    fireEvent.press(screen.getByText("Stop camera"));
    expect(mockIntake.stopCamera).toHaveBeenCalled();
    fireEvent.press(screen.getByText("Continue to package details"));
    await waitFor(() => expect(mockIntake.snapParcelPhoto).toHaveBeenCalled());
    fireEvent.press(screen.getByLabelText("Go back"));
    mockIntake.weight = "";
    mockIntake.length = "";
    mockIntake.width = "";
    mockIntake.height = "";
    mockIntake.error = null;
    mockIntake.cameraOn = false;

    mockIntake.receipt = { pkgNumber: "PKG001", shelfCode: "A-1-1", pickupOtp: "482363" };
    mockIntake.damaged = true;
    mockIntake.damageNote = "dented";
    mockIntake.parcelPhotoReady = true;
    mockIntake.detailsOpen = true;
    mockIntake.match = { status: "matched", resident: { id: "r1", name: "Asha", unit: "A-101", isActive: true } };
    renderWithProviders(<StaffScanDetailsScreen />);
    expect(screen.getByText("Intake saved")).toBeTruthy();
    fireEvent.press(screen.getByText("Scan another package"));
    expect(mockIntake.reset).toHaveBeenCalled();
    mockIntake.receipt = null;
    mockIntake.damaged = false;
    mockIntake.parcelPhotoReady = false;
    mockIntake.detailsOpen = false;
    mockIntake.match = { status: "idle" };
  });

  it("renders placeholders and re-exported intake screen", async () => {
    renderWithProviders(<StaffTabPlaceholderScreen title="Soon" body="Later" />);
    expect(screen.getByText("Soon")).toBeTruthy();
    sessionApi.getStaffSession.mockResolvedValue(staffSession);
    renderWithProviders(
      <NavigationContainer>
        <PackageIntakeScreen />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Scan package")).toBeTruthy());
    expect(StaffScanPlaceholderScreen).toBe(PackageIntakeScreen);
  });

  it("loads staff home counts from cache and signs out", async () => {
    const cache = jest.requireMock("@/features/package-inbox/services/staffPackageCache");
    const returnsApi = jest.requireMock("@/features/package-returns/services/packageReturnApi");
    const packageApi = jest.requireMock("@/shared/services/packageApi");
    cache.getCachedStaffPackages.mockReturnValue([
      { id: "p1", status: "Received" },
      { id: "p2", status: "Shelved", tower: "A" },
    ]);
    cache.isStaffPackagesCacheFresh.mockReturnValue(true);
    packageApi.getSocietyDeliveredPackages.mockResolvedValue([
      { id: "p3", status: "Delivered", deliveredAt: new Date().toISOString() },
    ]);
    returnsApi.getSocietyPackageReturns.mockResolvedValue([
      { id: "r1", status: "ReturnRequested" },
      { id: "r2", status: "ReturnShelved", shelfCode: "R-1-1" },
    ]);
    jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.text === "Sign out")?.onPress?.();
    });
    renderWithProviders(<StaffHomeScreen />);
    await waitFor(() => expect(screen.getByText("Received")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Settings"));
    await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
  });
});
