import "@/test/nativeMocks";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { StaffDoneScreen, StaffHandoverScreen } from "@/features/package-handover/screens/HandoverScreens";
import { RunnerRouteScreen } from "@/features/package-handover/screens/RunnerRouteScreen";
import { SignaturePad, strokesToSvgBase64 } from "@/features/package-handover/components/SignaturePad";
import { hubPackage, renderWithProviders, staffSession, stubFetch } from "@/test/testUtils";

const mockNavigate = jest.fn();
const mockDispatchNav = jest.fn();
const mockNavigation = {
  navigate: mockNavigate,
  dispatch: mockDispatchNav,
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
  };
});

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getStaffSession: jest.fn(),
}));

jest.mock("@/shared/services/packageApi", () => ({
  getSocietyDispatchedPackages: jest.fn(),
  getSocietyDeliveredPackages: jest.fn(),
  getSocietyPackages: jest.fn(),
  getSocieties: jest.fn(async () => [{ id: "soc-1", name: "Prestige" }]),
  generatePackagePickupOtp: jest.fn(),
  markPackageDelivered: jest.fn(),
  reShelveAfterFailedDelivery: jest.fn(),
  startTowerRoute: jest.fn(),
  markTowerFloorArrival: jest.fn(),
}));

jest.mock("@/features/package-handover/services/handoverPackageCache", () => ({
  DISPATCHED_PACKAGES_CACHE_TTL_MS: 60_000,
  getCachedDispatchedPackages: jest.fn(() => null),
  isDispatchedPackagesCacheFresh: jest.fn(() => false),
  removeCachedDispatchedPackage: jest.fn(),
  setCachedDispatchedPackages: jest.fn(),
  subscribeToDispatchedPackages: jest.fn(() => jest.fn()),
  upsertCachedDispatchedPackage: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/arrivalPhotoHeaders", () => ({
  ensureArrivalPhotoHeaders: jest.fn(async () => ({})),
  getArrivalPhotoHeadersSync: jest.fn(() => ({})),
  staffArrivalThumbUrl: jest.fn(() => null),
  warmArrivalThumbs: jest.fn(async () => ({})),
}));

jest.mock("@/features/package-inbox/services/staffPackageCache", () => ({
  getCachedStaffPackages: jest.fn(() => null),
  isStaffPackagesCacheFresh: jest.fn(() => false),
  setCachedStaffPackages: jest.fn(),
  updateCachedStaffPackage: jest.fn(),
}));

jest.mock("@/features/vacation-hold/services/vacationHoldApi", () => ({
  getVacationHold: jest.fn(async () => null),
}));

jest.mock("@/shared/utils/compressImageForUpload", () => ({
  compressImageToBase64: jest.fn(async () => ({ base64: "abc" })),
}));

jest.mock("@/features/shelf-management/hooks/useShelfPicker", () => ({
  useShelfPicker: () => ({
    visible: [{ code: "A-1-1", row: "A", isFull: false, isColdStorage: false, remaining: 1 }],
    rows: ["A"],
    loading: false,
    error: null,
    storageFilter: "ambient",
    setStorageFilter: jest.fn(),
    preferTower: jest.fn(),
    preferStorage: jest.fn(),
    markAssigned: jest.fn(),
    reload: jest.fn(),
  }),
}));

const packageApi = jest.requireMock("@/shared/services/packageApi");
const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");

describe("handover, done, and runner screens", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    sessionApi.getStaffSession.mockResolvedValue(staffSession);
    packageApi.getSocietyDispatchedPackages.mockResolvedValue([]);
    packageApi.getSocietyDeliveredPackages.mockResolvedValue([]);
    packageApi.getSocietyPackages.mockResolvedValue([]);
    jest.requireMock("@/features/vacation-hold/services/vacationHoldApi").getVacationHold.mockResolvedValue(null);
  });

  it("shows handover empty and error states", async () => {
    renderWithProviders(<StaffHandoverScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("No packages awaiting handover")).toBeTruthy());
    packageApi.getSocietyDispatchedPackages.mockRejectedValue(new Error("Unable to load dispatched packages."));
    renderWithProviders(<StaffHandoverScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("Unable to load dispatched packages.")).toBeTruthy());
  });

  it("opens handover form from a dispatched package", async () => {
    packageApi.getSocietyDispatchedPackages.mockResolvedValue([
      hubPackage({ status: "Dispatched", recipientName: "Asha" }),
    ]);
    packageApi.generatePackagePickupOtp.mockResolvedValue({ pickupOtp: "482363", smsQueued: true });
    packageApi.markPackageDelivered.mockRejectedValue(new Error("Unable to verify OTP and deliver package."));
    renderWithProviders(<StaffHandoverScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    fireEvent.press(screen.getByText("Asha"));
    expect(screen.getByText("Save & deliver")).toBeTruthy();
    fireEvent.press(screen.getByText("Save & deliver"));
    await waitFor(() => expect(screen.getByText("Enter the complete 6-digit resident OTP.")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("000 000"), "482363");
    fireEvent.press(screen.getByText("Save & deliver"));
    await waitFor(() => expect(screen.getByText("Unable to verify OTP and deliver package.")).toBeTruthy());
    fireEvent.press(screen.getByText("← All packages"));
    await waitFor(() => expect(screen.getByText("Dispatched packages")).toBeTruthy());
  });

  it("shows done empty, error, and delivered rows", async () => {
    renderWithProviders(<StaffDoneScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("No delivered packages")).toBeTruthy());
    packageApi.getSocietyDeliveredPackages.mockRejectedValue(new Error("Unable to load delivered packages."));
    renderWithProviders(<StaffDoneScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("Unable to load delivered packages.")).toBeTruthy());
    packageApi.getSocietyDeliveredPackages.mockResolvedValue([
      hubPackage({ status: "Delivered", recipientName: "Asha Rao", deliveredAt: "2026-12-20T10:00:00Z" }),
    ]);
    renderWithProviders(<StaffDoneScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("Asha Rao")).toBeTruthy());
  });

  it("shows runner empty, error, and a startable batch", async () => {
    renderWithProviders(<RunnerRouteScreen />);
    await waitFor(() => expect(screen.getByText("No route batches available")).toBeTruthy());
    packageApi.getSocietyPackages.mockRejectedValue(new Error("Unable to load shelved packages."));
    renderWithProviders(<RunnerRouteScreen />);
    await waitFor(() => expect(screen.getByText("Unable to load shelved packages.")).toBeTruthy());
    packageApi.getSocietyPackages.mockResolvedValue([
      hubPackage({ status: "Shelved", tower: "A", flat: "101", recipientName: "Asha" }),
    ]);
    packageApi.startTowerRoute.mockResolvedValue({ dispatchedCount: 1, packageIds: ["pkg-1"] });
    renderWithProviders(<RunnerRouteScreen />);
    await waitFor(() => expect(screen.getByText("Start route")).toBeTruthy());
    fireEvent.press(screen.getByText("Start route"));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("Hand"));
  });

  it("searches handover packages and reports a missing society", async () => {
    renderWithProviders(<StaffHandoverScreen societyId="" />);
    await waitFor(() =>
      expect(screen.getByText("No society is associated with this staff account.")).toBeTruthy(),
    );
    packageApi.getSocietyDispatchedPackages.mockResolvedValue([
      hubPackage({ status: "Dispatched", recipientName: "Asha", tracking: "TRK123" }),
    ]);
    renderWithProviders(<StaffHandoverScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("Search resident, AWB, or flat number"), "zzz");
    expect(screen.getByText("No matching packages")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Clear search"));
  });

  it("generates an OTP, delivers, captures a photo, and reshelves", async () => {
    packageApi.getSocietyDispatchedPackages.mockResolvedValue([
      hubPackage({
        status: "Dispatched",
        recipientName: "Asha",
        preferredDeliveryMethod: "CounterPickup",
        deliverySlotLabel: "6-8pm",
        deliverySlotStatus: "booked",
        authorizedCollectorName: "Ravi",
        authorizedCollectorPhone: "999",
        shelfCode: "A-1-1",
      }),
    ]);
    packageApi.generatePackagePickupOtp.mockResolvedValue({ pickupOtp: "482363", smsQueued: false });
    packageApi.markPackageDelivered.mockResolvedValue(undefined);
    packageApi.reShelveAfterFailedDelivery.mockResolvedValue({ shelfCode: "A-1-1" });
    renderWithProviders(<StaffHandoverScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    fireEvent.press(screen.getByText("Asha"));
    fireEvent.press(screen.getByText("Lost OTP, Generate new OTP & SMS"));
    await waitFor(() => expect(screen.getByText("NEW RESIDENT OTP")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Capture proof of delivery photo"));
    fireEvent.press(screen.getByLabelText("Capture proof of delivery photo"));
    await waitFor(() => expect(screen.getByLabelText("Proof of delivery photo")).toBeTruthy());
    fireEvent.press(screen.getByText("Remove"));
    fireEvent.changeText(screen.getByPlaceholderText("Resident name"), "Ravi");
    fireEvent.changeText(screen.getByPlaceholderText("e.g. Left with reception"), "Left at door");
    fireEvent.changeText(screen.getByPlaceholderText("000 000"), "482363");
    fireEvent.press(screen.getByText("Save & deliver"));
    await waitFor(() => expect(packageApi.markPackageDelivered).toHaveBeenCalled());
  });

  it("returns an undelivered package to a shelf", async () => {
    packageApi.getSocietyDispatchedPackages.mockResolvedValue([
      hubPackage({ status: "Dispatched", recipientName: "Asha", shelfCode: "A-1-1" }),
    ]);
    packageApi.reShelveAfterFailedDelivery.mockResolvedValue({ shelfCode: "A-1-1", message: "Back on shelf" });
    renderWithProviders(<StaffHandoverScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    fireEvent.press(screen.getByText("Asha"));
    fireEvent.press(screen.getByText("Resident not available — return to shelf"));
    await waitFor(() => expect(screen.getByText(/Confirm return to/)).toBeTruthy());
    fireEvent.press(screen.getByText(/Confirm return to/));
    await waitFor(() => expect(packageApi.reShelveAfterFailedDelivery).toHaveBeenCalled());
  });

  it("blocks vacation-hold packages and marks runner arrival", async () => {
    const holdApi = jest.requireMock("@/features/vacation-hold/services/vacationHoldApi");
    holdApi.getVacationHold.mockResolvedValue({
      isActive: true,
      startDate: "2020-01-01T00:00:00Z",
      endDate: "2099-01-01T00:00:00Z",
    });
    packageApi.getSocietyDispatchedPackages.mockResolvedValue([
      hubPackage({ status: "Dispatched", recipientName: "Asha", residentId: "res-1" }),
    ]);
    renderWithProviders(<StaffHandoverScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("Vacation hold active")).toBeTruthy());

    packageApi.getSocietyPackages.mockResolvedValue([
      hubPackage({ status: "Shelved", tower: "A", floor: 1, flat: "101", recipientName: "Asha" }),
      hubPackage({ id: "pkg-2", status: "Shelved", tower: "B", floor: 2, flat: "201", recipientName: "Ravi" }),
    ]);
    packageApi.getSocietyDispatchedPackages.mockResolvedValue([
      hubPackage({ status: "Dispatched", tower: "A", floor: 1, flat: "101" }),
    ]);
    packageApi.markTowerFloorArrival.mockResolvedValue({ message: "Arrival logged" });
    packageApi.startTowerRoute.mockRejectedValue(new Error("Unable to start route."));
    renderWithProviders(<RunnerRouteScreen />);
    await waitFor(() => expect(screen.getByText("Start route")).toBeTruthy());
    fireEvent.press(screen.getByText("Floor 1"));
    fireEvent.press(screen.getByText("All floors"));
    fireEvent.press(screen.getByText("Start route"));
    await waitFor(() => expect(screen.getByText("Unable to start route.")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Mark arrived at selected tower and floor"));
    await waitFor(() => expect(screen.getByText("Arrival logged")).toBeTruthy());
    packageApi.markTowerFloorArrival.mockRejectedValue(new Error("Unable to mark arrival."));
    await waitFor(() =>
      expect(screen.getByLabelText("Mark arrived at selected tower and floor")).toBeTruthy(),
    );
    fireEvent.press(screen.getByLabelText("Mark arrived at selected tower and floor"));
    await waitFor(() => expect(screen.getByText("Unable to mark arrival.")).toBeTruthy());
  });

  it("encodes signatures and renders the pad", () => {
    expect(strokesToSvgBase64([], 10, 10)).toBeNull();
    expect(strokesToSvgBase64([[{ x: 1, y: 2 }]], 20, 20)).toBeTruthy();
    renderWithProviders(<SignaturePad onChange={jest.fn()} />);
    expect(screen.getByText("Resident signs here")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Clear signature"));
  });

  it("reports OTP generate failures, invalid OTP delivery, and done society errors", async () => {
    const holdApi = jest.requireMock("@/features/vacation-hold/services/vacationHoldApi");
    holdApi.getVacationHold.mockResolvedValue(null);
    packageApi.getSocietyDispatchedPackages.mockResolvedValue([
      hubPackage({ status: "Dispatched", recipientName: "Asha", hasArrivalPhoto: true }),
    ]);
    packageApi.generatePackagePickupOtp.mockRejectedValue(new Error("Unable to generate a new pickup code."));
    renderWithProviders(<StaffHandoverScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    fireEvent.press(screen.getByText("Asha"));
    fireEvent.press(screen.getByText("Lost OTP, Generate new OTP & SMS"));
    await waitFor(() => expect(screen.getByText("Unable to generate a new pickup code.")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("000 000"), "482363");
    packageApi.markPackageDelivered.mockRejectedValue(new Error("invalid, expired, or already-used otp"));
    fireEvent.press(screen.getByText("Save & deliver"));
    await waitFor(() =>
      expect(
        screen.getByText("Invalid or expired code. Generate a new pickup OTP, enter that 6-digit code, then try again."),
      ).toBeTruthy(),
    );

    renderWithProviders(<StaffDoneScreen societyId="" />);
    await waitFor(() =>
      expect(screen.getByText("No society is associated with this staff account.")).toBeTruthy(),
    );
  });

  it("draws a signature stroke and encodes fallback SVG", () => {
    const original = global.btoa;
    // @ts-expect-error test fallback encoding
    global.btoa = undefined;
    expect(strokesToSvgBase64([[{ x: 1, y: 2 }, { x: 3, y: 4 }]], 20, 20)).toBeTruthy();
    global.btoa = original;
  });

  it("allows vacation-hold collector pickup and reports reshelve errors", async () => {
    const holdApi = jest.requireMock("@/features/vacation-hold/services/vacationHoldApi");
    holdApi.getVacationHold.mockResolvedValue({
      isActive: true,
      startDate: "2020-01-01T00:00:00Z",
      endDate: "2099-01-01T00:00:00Z",
    });
    packageApi.getSocietyDispatchedPackages.mockResolvedValue([
      hubPackage({
        status: "Dispatched",
        recipientName: "Asha",
        residentId: "res-1",
        authorizedCollectorName: "Ravi",
        preferredDeliveryMethod: "DoorDelivery",
        deliverySlotLabel: "6-8pm",
        deliverySlotStatus: "booked",
      }),
    ]);
    packageApi.reShelveAfterFailedDelivery.mockRejectedValue(new Error("Unable to return package to shelf."));
    renderWithProviders(<StaffHandoverScreen societyId="soc-1" />);
    await waitFor(() => expect(screen.getByText("Vacation hold — authorized collector OK")).toBeTruthy());
    fireEvent.press(screen.getByText("Asha"));
    fireEvent.press(screen.getByText("Counter pickup"));
    fireEvent.press(screen.getByText("Resident not available — return to shelf"));
    await waitFor(() => expect(screen.getByText(/Confirm return to/)).toBeTruthy());
    fireEvent.press(screen.getByText(/Confirm return to/));
    await waitFor(() => expect(screen.getByText("Unable to return package to shelf.")).toBeTruthy());
  });

  it("reports a missing runner society", async () => {
    sessionApi.getStaffSession.mockResolvedValue({
      ...staffSession,
      primarySocietyId: undefined,
      societyIds: [],
    });
    renderWithProviders(<RunnerRouteScreen />);
    await waitFor(() =>
      expect(screen.getByText("Society session is missing. Sign in again.")).toBeTruthy(),
    );
  });
});
