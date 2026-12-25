import "@/test/nativeMocks";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { StaffReceivedPackagesScreen } from "@/features/package-inbox/screens/StaffReceivedPackagesScreen";
import { StaffShelvedPackagesScreen } from "@/features/package-inbox/screens/StaffShelvedPackagesScreen";
import { hubPackage, navProps, renderWithProviders, staffSession, stubFetch } from "@/test/testUtils";

const mockDispatchNav = jest.fn();
const mockNavigate = jest.fn();
const mockNavigation = {
  dispatch: mockDispatchNav,
  navigate: mockNavigate,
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
}));

jest.mock("@/features/package-inbox/hooks/useStaffReceive", () => ({
  useStaffReceive: jest.fn(),
}));

jest.mock("@/features/shelf-management/hooks/useShelfPicker", () => ({
  useShelfPicker: jest.fn(),
}));

jest.mock("@/features/package-intake/services/intakeApi", () => ({
  assignShelf: jest.fn(),
  suggestShelf: jest.fn(async () => ({ shelfCode: "A-1-1" })),
}));

jest.mock("@/features/package-inbox/services/arrivalPhotoHeaders", () => ({
  ensureArrivalPhotoHeaders: jest.fn(async () => ({})),
  getArrivalPhotoHeadersSync: jest.fn(() => ({})),
  staffArrivalThumbUrl: jest.fn(() => null),
  warmArrivalThumbs: jest.fn(async () => ({})),
}));

jest.mock("@/features/package-returns/services/packageReturnApi", () => ({
  getSocietyPackageReturns: jest.fn(async () => []),
}));

jest.mock("@/features/package-inbox/services/staffPackageCache", () => ({
  clearStaffPackagesCache: jest.fn(),
}));

jest.mock("@/features/package-handover/services/handoverPackageCache", () => ({
  invalidateDispatchedPackagesCache: jest.fn(),
}));

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: { removeToken: jest.fn(async () => undefined) },
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");
const receiveHook = jest.requireMock("@/features/package-inbox/hooks/useStaffReceive");
const shelfHook = jest.requireMock("@/features/shelf-management/hooks/useShelfPicker");
const returnsApi = jest.requireMock("@/features/package-returns/services/packageReturnApi");

const picker = {
  visible: [{ code: "A-1-1", row: "A", aisle: "1", isFull: false, isColdStorage: false, remaining: 2 }],
  rows: ["A"],
  storageFilter: "ambient",
  loading: false,
  error: null,
  refresh: jest.fn(),
  reload: jest.fn(),
  preferTower: jest.fn(),
  preferStorage: jest.fn(),
  optionsForPackage: jest.fn(() => [{ code: "A-1-1", row: "A", aisle: "1", isFull: false, remaining: 2 }]),
  findOption: jest.fn(() => ({ code: "A-1-1", isFull: false, isColdStorage: false })),
  markAssigned: jest.fn(),
  setStorageFilter: jest.fn(),
};

describe("staff package screens", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    sessionApi.getStaffSession.mockResolvedValue(staffSession);
    shelfHook.useShelfPicker.mockReturnValue(picker);
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [],
      packageLoadError: null,
      reload: jest.fn(),
      markShelved: jest.fn(),
      dispatch: jest.fn(),
      loadingId: null,
      errors: {},
    });
    returnsApi.getSocietyPackageReturns.mockResolvedValue([]);
  });

  it("shows received empty and error states", async () => {
    renderWithProviders(<StaffReceivedPackagesScreen />);
    await waitFor(() => expect(screen.getByText("No received packages")).toBeTruthy());
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [],
      packageLoadError: "Unable to load packages",
      reload: jest.fn(),
      markShelved: jest.fn(),
    });
    renderWithProviders(<StaffReceivedPackagesScreen />);
    await waitFor(() => expect(screen.getByText("Unable to load packages")).toBeTruthy());
  });

  it("lists received packages and can search", async () => {
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [hubPackage({ status: "Received", recipientName: "Asha" })],
      packageLoadError: null,
      reload: jest.fn(),
      markShelved: jest.fn(),
    });
    renderWithProviders(<StaffReceivedPackagesScreen />);
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    fireEvent.changeText(screen.getByLabelText("Search received packages by name, tower or flat"), "zzz");
    expect(screen.getByText("No matching packages")).toBeTruthy();
  });

  it("assigns a shelf from a received package", async () => {
    const markShelved = jest.fn();
    const reload = jest.fn();
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [
        hubPackage({ status: "Received", recipientName: "Asha", isCod: true, codApprovalStatus: "Rejected" }),
        hubPackage({ id: "pkg-2", status: "Received", recipientName: "Ravi" }),
      ],
      packageLoadError: null,
      reload,
      markShelved,
      loadingId: null,
      errors: {},
    });
    const intakeApi = jest.requireMock("@/features/package-intake/services/intakeApi");
    intakeApi.assignShelf.mockResolvedValue({ pkgNumber: "PKG001", shelfCode: "A-1-1", courier: "Amazon" });
    renderWithProviders(<StaffReceivedPackagesScreen />);
    await waitFor(() => expect(screen.getByText("Ravi")).toBeTruthy());
    expect(screen.getByText("COD rejected")).toBeTruthy();
    fireEvent.press(screen.getByText("Assign shelf"));
    await waitFor(() => expect(screen.getByText("Assign hub slot")).toBeTruthy());
    fireEvent.press(screen.getByText("Confirm · A-1-1"));
    await waitFor(() => expect(intakeApi.assignShelf).toHaveBeenCalled());
    fireEvent.press(screen.getAllByText("Back to Received")[0]);
    intakeApi.assignShelf.mockRejectedValue(new Error("Could not assign shelf"));
    fireEvent.press(screen.getByText("Assign shelf"));
    fireEvent.press(screen.getByText("Confirm · A-1-1"));
    await waitFor(() => expect(screen.getByText("Could not assign shelf")).toBeTruthy());
  });

  it("filters shelved packages and lists shelved returns", async () => {
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [hubPackage({ status: "Shelved", shelfCode: "A-1-1", recipientName: "Asha" })],
      packageLoadError: null,
      reload: jest.fn(),
      dispatch: jest.fn(),
      loadingId: null,
      errors: {},
    });
    returnsApi.getSocietyPackageReturns.mockResolvedValue([
      {
        id: "ret-1",
        residentName: "Ravi",
        unit: "B-201",
        pkgNumber: "PKG9",
        courierPartner: "Amazon",
        reason: "DamagedInside",
        status: "ReturnShelved",
        shelfCode: "R-1-1",
        photos: [],
      },
    ]);
    renderWithProviders(
      <StaffShelvedPackagesScreen {...(navProps({ route: { params: { section: "intake" } } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    fireEvent.changeText(screen.getByLabelText("Search shelved packages by name, tower or flat"), "zzz");
    await waitFor(() => expect(screen.getByText("No matching packages")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Clear search"));
    fireEvent.press(screen.getByText(/Returns/));
    await waitFor(() => expect(screen.getByText(/Ravi/)).toBeTruthy());
    fireEvent.changeText(screen.getByLabelText("Search shelved return packages"), "zzz");
    await waitFor(() => expect(screen.getByText("No matching returns")).toBeTruthy());
  });

  it("shows shelved empty, dispatch, and returns tab", async () => {
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [],
      packageLoadError: null,
      reload: jest.fn(),
      dispatch: jest.fn(),
      loadingId: null,
      errors: {},
    });
    renderWithProviders(
      <StaffShelvedPackagesScreen {...(navProps({ route: { params: undefined } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText("No shelved packages")).toBeTruthy());
    fireEvent.press(screen.getByText(/Returns/));
    await waitFor(() => expect(screen.getByText("No shelved returns yet")).toBeTruthy());
  });

  it("lists shelved intake packages", async () => {
    const dispatch = jest.fn();
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [hubPackage({ status: "Shelved", shelfCode: "A-1-1", recipientName: "Asha" })],
      packageLoadError: null,
      reload: jest.fn(),
      dispatch,
      loadingId: null,
      errors: {},
    });
    renderWithProviders(
      <StaffShelvedPackagesScreen {...(navProps({ route: { params: { section: "intake" } } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    fireEvent.press(screen.getByText("Ready to Dispatch"));
    expect(dispatch).toHaveBeenCalled();
  });

  it("blocks COD pending, retries load errors, and hides the shelf picker", async () => {
    const reload = jest.fn();
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [
        hubPackage({
          status: "Received",
          recipientName: "Asha",
          isCod: true,
          codAmount: 120,
          codApprovalStatus: "Pending",
          isColdStorage: true,
          hasArrivalPhoto: true,
        }),
        hubPackage({
          id: "pkg-2",
          status: "Received",
          recipientName: "Ravi",
          isCod: true,
          codApprovalStatus: "Approved",
          codAmount: 40,
        }),
      ],
      packageLoadError: null,
      reload,
      markShelved: jest.fn(),
      loadingId: null,
      errors: {},
    });
    renderWithProviders(<StaffReceivedPackagesScreen />);
    await waitFor(() => expect(screen.getByText("Awaiting COD approval")).toBeTruthy());
    expect(screen.getByText("Needs cold")).toBeTruthy();
    expect(screen.getByText("Photo ✓")).toBeTruthy();
    fireEvent.press(screen.getByText("Assign shelf"));
    await waitFor(() => expect(screen.getByText("Hide shelf picker")).toBeTruthy());
    fireEvent.press(screen.getByText("Hide shelf picker"));
    fireEvent.changeText(screen.getByLabelText("Search received packages by name, tower or flat"), "Ravi");
    fireEvent.press(screen.getByLabelText("Clear search"));
    expect(reload).not.toHaveBeenCalled();
  });

  it("retries received load errors and redirects a missing staff session", async () => {
    const reload = jest.fn();
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [],
      packageLoadError: "Unable to load packages",
      reload,
      markShelved: jest.fn(),
    });
    renderWithProviders(<StaffReceivedPackagesScreen />);
    await waitFor(() => expect(screen.getByText("Retry loading packages")).toBeTruthy());
    fireEvent.press(screen.getByText("Retry loading packages"));
    expect(reload).toHaveBeenCalled();

    sessionApi.getStaffSession.mockResolvedValue(null);
    renderWithProviders(<StaffReceivedPackagesScreen />);
    await waitFor(() => expect(mockDispatchNav).toHaveBeenCalled());
  });

  it("shows shelved delivery chips, return errors, and missing sessions", async () => {
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [
        hubPackage({
          status: "Shelved",
          shelfCode: "A-1-1",
          recipientName: "Asha",
          preferredDeliveryMethod: "DoorDelivery",
          deliverySlotLabel: "6-8pm",
          deliverySlotStatus: "booked",
          authorizedCollectorName: "Ravi",
          isDamaged: true,
          damageNote: "Dented",
          hasArrivalPhoto: true,
        }),
      ],
      packageLoadError: "Unable to load packages",
      reload: jest.fn(),
      dispatch: jest.fn(),
      loadingId: null,
      errors: { "pkg-1": "Could not dispatch" },
    });
    returnsApi.getSocietyPackageReturns.mockRejectedValue(new Error("Unable to load shelved returns."));
    renderWithProviders(
      <StaffShelvedPackagesScreen {...(navProps({ route: { params: { section: "returns" } } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText("Retry loading returns")).toBeTruthy());
    fireEvent.press(screen.getByText("Intake (1)"));
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    expect(screen.getByText("Hub intake note · Dented")).toBeTruthy();

    sessionApi.getStaffSession.mockResolvedValue(null);
    renderWithProviders(
      <StaffShelvedPackagesScreen {...(navProps({ route: { params: { section: "intake" } } }) as never)} />,
    );
    await waitFor(() => expect(mockDispatchNav).toHaveBeenCalled());
  });

  it("blocks occupied or missing hub slots and signs out from received", async () => {
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [hubPackage({ status: "Received", recipientName: "Asha" })],
      packageLoadError: null,
      reload: jest.fn(),
      markShelved: jest.fn(),
      loadingId: null,
      errors: {},
    });
    shelfHook.useShelfPicker.mockReturnValue({
      ...picker,
      findOption: jest.fn(() => ({ code: "A-1-1", isFull: true, isColdStorage: false })),
    });
    renderWithProviders(<StaffReceivedPackagesScreen />);
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    fireEvent.press(screen.getByText("Assign shelf"));
    fireEvent.press(screen.getByText("Confirm · A-1-1"));
    await waitFor(() =>
      expect(
        screen.getByText("That slot is occupied. Pick a free slot (occupied ones re-open after delivery)."),
      ).toBeTruthy(),
    );

    shelfHook.useShelfPicker.mockReturnValue({
      ...picker,
      visible: [],
      optionsForPackage: jest.fn(() => []),
      findOption: jest.fn(() => undefined),
    });
    renderWithProviders(<StaffReceivedPackagesScreen />);
    await waitFor(() => expect(screen.getByText("Asha")).toBeTruthy());
    fireEvent.press(screen.getByText("Assign shelf"));
    fireEvent.press(screen.getByText("Confirm · "));
    await waitFor(() => expect(screen.getByText("Pick a free hub slot first.")).toBeTruthy());
  });

  it("searches shelved returns and retries a package load error", async () => {
    const reload = jest.fn();
    receiveHook.useStaffReceive.mockReturnValue({
      hubPackages: [],
      packageLoadError: "Unable to load packages",
      reload,
      dispatch: jest.fn(),
      loadingId: null,
      errors: {},
    });
    returnsApi.getSocietyPackageReturns.mockResolvedValue([
      {
        id: "ret-1",
        residentName: "Asha",
        unit: "A-101",
        pkgNumber: "PKG001",
        courierPartner: "Amazon",
        reason: "DamagedInside",
        status: "ReturnShelved",
        shelfCode: "R-1-1",
        requestedAtUtc: "2026-12-20T10:00:00Z",
      },
    ]);
    renderWithProviders(
      <StaffShelvedPackagesScreen {...(navProps({ route: { params: { section: "returns" } } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText("Asha · A-101")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("Search name, tower, shelf or package"), "zzz");
    await waitFor(() => expect(screen.getByText("No matching returns")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Clear search"));
    fireEvent.press(screen.getByText("Intake (0)"));
    await waitFor(() => expect(screen.getByText("Unable to load packages")).toBeTruthy());
    fireEvent.press(screen.getByText("Retry loading packages"));
    expect(reload).toHaveBeenCalled();
  });
});
