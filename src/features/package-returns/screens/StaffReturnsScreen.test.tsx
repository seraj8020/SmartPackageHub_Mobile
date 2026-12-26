import "@/test/nativeMocks";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { StaffReturnsScreen } from "@/features/package-returns/screens/StaffReturnsScreen";
import { renderWithProviders, staffSession, stubFetch } from "@/test/testUtils";

jest.mock("@react-navigation/native", () => {
  const actual = jest.requireActual("@react-navigation/native");
  return {
    ...actual,
    useFocusEffect: (cb: () => void | (() => void)) => {
      const React = require("react");
      React.useEffect(() => cb(), [cb]);
    },
  };
});

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getStaffSession: jest.fn(),
}));

jest.mock("@/features/package-returns/services/packageReturnApi", () => ({
  getSocietyPackageReturns: jest.fn(),
  markPackageReturnReceived: jest.fn(),
  assignPackageReturnShelf: jest.fn(),
}));

jest.mock("@/features/shelf-management/hooks/useShelfPicker", () => ({
  useShelfPicker: () => ({
    visible: [{ code: "R-1-1", row: "R", isFull: false, remaining: 1, isColdStorage: false }],
    options: [{ code: "R-1-1" }],
    rows: ["R"],
    loading: false,
    error: null,
    storageFilter: "ambient",
    setStorageFilter: jest.fn(),
    preferTower: jest.fn(),
    preferStorage: jest.fn(),
    reload: jest.fn(),
    markAssigned: jest.fn(),
  }),
}));

jest.mock("@/shared/services/apiClient", () => ({
  API: "http://test.local/api/v2",
  authTokenHeader: jest.fn(async () => ({})),
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");
const returnsApi = jest.requireMock("@/features/package-returns/services/packageReturnApi");

const requested = {
  id: "ret-1",
  residentId: "res-1",
  packageId: "pkg-1",
  residentName: "Asha",
  unit: "A-101",
  pkgNumber: "PKG001",
  courierPartner: "Amazon",
  reason: "DamagedInside",
  status: "ReturnRequested",
  photos: [],
  requestedAtUtc: "2026-12-20T10:00:00Z",
};

describe("StaffReturnsScreen", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    sessionApi.getStaffSession.mockResolvedValue(staffSession);
    returnsApi.getSocietyPackageReturns.mockResolvedValue([]);
  });

  it("shows empty and error states", async () => {
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText("No returns waiting")).toBeTruthy());
    returnsApi.getSocietyPackageReturns.mockRejectedValue(new Error("Unable to load return requests."));
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText("Couldn’t load returns")).toBeTruthy());
  });

  it("lists a return, marks received, and opens details", async () => {
    returnsApi.getSocietyPackageReturns.mockResolvedValue([requested]);
    returnsApi.markPackageReturnReceived.mockResolvedValue(undefined);
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText("Asha · A-101")).toBeTruthy());
    fireEvent.press(screen.getByText("Mark received"));
    await waitFor(() => expect(returnsApi.markPackageReturnReceived).toHaveBeenCalledWith("ret-1"));
    fireEvent.press(screen.getByLabelText("View return request for Asha"));
    expect(screen.getByText("Return request")).toBeTruthy();
    expect(screen.getByText("No package photos attached.")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Back to returns"));
    expect(screen.getByText("Returns")).toBeTruthy();
  });

  it("shows session and mark-received errors", async () => {
    sessionApi.getStaffSession.mockResolvedValue(null);
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() =>
      expect(screen.getByText("Staff session has expired. Please sign in again.")).toBeTruthy(),
    );
    sessionApi.getStaffSession.mockRejectedValue(new Error("nope"));
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText("Unable to read staff session.")).toBeTruthy());
    sessionApi.getStaffSession.mockResolvedValue(staffSession);
    returnsApi.getSocietyPackageReturns.mockResolvedValue([requested]);
    returnsApi.markPackageReturnReceived.mockRejectedValue(new Error("Unable to mark this return as received."));
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText("Mark received")).toBeTruthy());
    fireEvent.press(screen.getByText("Mark received"));
    await waitFor(() =>
      expect(screen.getByText("Unable to mark this return as received.")).toBeTruthy(),
    );
  });

  it("assigns a return shelf and shows photos plus notes", async () => {
    const received = {
      ...requested,
      status: "ReturnReceived",
      note: "Torn corner",
      hubIntakeDamageNote: "Cracked lid",
      photos: [
        { id: "ph1", sortOrder: 0 },
        { id: "ph2", sortOrder: 1 },
      ],
    };
    returnsApi.getSocietyPackageReturns.mockResolvedValue([received]);
    returnsApi.assignPackageReturnShelf.mockResolvedValue({ shelfCode: "R-1-1" });
    renderWithProviders(<StaffReturnsScreen embedded onReturnsChanged={jest.fn()} />);
    await waitFor(() => expect(screen.getByText("Assign shelf")).toBeTruthy());
    fireEvent.press(screen.getByText("Assign shelf"));
    await waitFor(() => expect(screen.getByText("Return shelf")).toBeTruthy());
    fireEvent.press(screen.getByText("Confirm shelf assignment"));
    await waitFor(() => expect(returnsApi.assignPackageReturnShelf).toHaveBeenCalledWith("ret-1", "R-1-1"));
  });

  it("opens photo details for a received return", async () => {
    returnsApi.getSocietyPackageReturns.mockResolvedValue([
      {
        ...requested,
        status: "ReturnReceived",
        note: "Torn corner",
        photos: [{ id: "ph1", sortOrder: 0 }],
      },
    ]);
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText("Assign shelf")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("View return request for Asha"));
    expect(screen.getByText("Torn corner")).toBeTruthy();
    expect(screen.getByText("PACKAGE PHOTOS")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Back to returns"));
  });

  it("surfaces shelf assignment errors", async () => {
    returnsApi.getSocietyPackageReturns.mockResolvedValue([{ ...requested, status: "ReturnReceived" }]);
    returnsApi.assignPackageReturnShelf.mockRejectedValue(new Error("Unable to assign a return shelf."));
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText("Assign shelf")).toBeTruthy());
    fireEvent.press(screen.getByText("Assign shelf"));
    fireEvent.press(screen.getByText("Confirm shelf assignment"));
    await waitFor(() => expect(screen.getAllByText("Unable to assign a return shelf.").length).toBeGreaterThan(0));
  });

  it("retries after a load error and reports a missing society", async () => {
    returnsApi.getSocietyPackageReturns.mockRejectedValue(new Error("Unable to load return requests."));
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText("Try again")).toBeTruthy());
    returnsApi.getSocietyPackageReturns.mockResolvedValue([]);
    fireEvent.press(screen.getByText("Try again"));
    await waitFor(() => expect(screen.getByText("No returns waiting")).toBeTruthy());

    sessionApi.getStaffSession.mockResolvedValue({
      ...staffSession,
      primarySocietyId: undefined,
      societyIds: [],
    });
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() =>
      expect(screen.getByText("No society is linked to this staff account.")).toBeTruthy(),
    );
  });

  it("opens, zooms, and pages return photos", async () => {
    returnsApi.getSocietyPackageReturns.mockResolvedValue([
      {
        ...requested,
        status: "ReturnReceived",
        note: "Torn corner",
        hubIntakeDamageNote: "Cracked lid",
        shelfCode: "R-1-1",
        photos: [
          { id: "ph1", sortOrder: 0 },
          { id: "ph2", sortOrder: 1 },
        ],
      },
    ]);
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText("Assign shelf")).toBeTruthy());
    fireEvent.press(screen.getByText("Assign shelf"));
    fireEvent.press(screen.getByText("Hide shelf picker"));
    fireEvent.press(screen.getByLabelText("View return request for Asha"));
    expect(screen.getByText("Cracked lid")).toBeTruthy();
    expect(screen.getByText("Shelf R-1-1")).toBeTruthy();
    const photos = screen.getAllByLabelText("Package return photo");
    fireEvent(photos[0], "load");
    fireEvent(photos[1], "load");
    await waitFor(() => expect(screen.getAllByLabelText("Open package photo").length).toBeGreaterThan(0));
    fireEvent.press(screen.getAllByLabelText("Open package photo")[0]);
    expect(screen.getByLabelText("Zoomable package return photo")).toBeTruthy();
    fireEvent(screen.getByLabelText("Zoomable package return photo"), "load", {
      nativeEvent: { source: { width: 120, height: 80 } },
    });
    fireEvent.press(screen.getByLabelText("Next package photo"));
    fireEvent.press(screen.getByLabelText("Previous package photo"));
    fireEvent.press(screen.getByLabelText("Close photo viewer"));
    fireEvent.press(screen.getByLabelText("Back to returns"));
  });

  it("falls back when a return photo fails to load", async () => {
    returnsApi.getSocietyPackageReturns.mockResolvedValue([
      {
        ...requested,
        status: "ReturnReceived",
        photos: [{ id: "ph1", sortOrder: 0 }],
        hasHubIntakeDamage: true,
      },
    ]);
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText("Assign shelf")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("View return request for Asha"));
    fireEvent(screen.getByLabelText("Package return photo"), "error");
    expect(screen.getByText("IMG")).toBeTruthy();
    expect(screen.getByText("Damage reported at intake")).toBeTruthy();
  });

  it("highlights scheduled flat pickup time on queue cards and detail view", async () => {
    returnsApi.getSocietyPackageReturns.mockResolvedValue([
      {
        ...requested,
        pickupWindowStartUtc: "2026-12-27T09:00:00Z",
        pickupWindowEndUtc: "2026-12-27T12:00:00Z",
        pickupWindowLabel: "27 Dec, 9 AM - 12 PM",
      },
    ]);
    renderWithProviders(<StaffReturnsScreen />);
    await waitFor(() => expect(screen.getByText(/1 scheduled flat pickup/)).toBeTruthy());
    expect(screen.getByText(/Pickup: .*9 AM – 12 PM/)).toBeTruthy();

    fireEvent.press(screen.getByLabelText("View return request for Asha"));
    expect(screen.getByText("SCHEDULED PICKUP TIME")).toBeTruthy();
    expect(screen.getByText(/Collect return parcel from flat A-101/)).toBeTruthy();
  });
});
