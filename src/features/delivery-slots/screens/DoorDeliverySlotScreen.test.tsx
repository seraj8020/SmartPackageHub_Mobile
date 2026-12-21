import "@/test/nativeMocks";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { DoorDeliverySlotScreen } from "@/features/delivery-slots/screens/DoorDeliverySlotScreen";
import { hubPackage, navProps, renderWithProviders, residentSession, stubFetch } from "@/test/testUtils";

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getResidentSession: jest.fn(),
}));

jest.mock("@/features/delivery-slots/services/deliverySlotApi", () => ({
  getDeliverySlotAvailability: jest.fn(),
  bookDeliverySlot: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/residentPackageCache", () => ({
  upsertCachedResidentPackage: jest.fn(),
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");
const slotApi = jest.requireMock("@/features/delivery-slots/services/deliverySlotApi");

describe("DoorDeliverySlotScreen", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    sessionApi.getResidentSession.mockResolvedValue(residentSession);
    slotApi.getDeliverySlotAvailability.mockResolvedValue({
      windows: [
        {
          label: "6-8pm",
          windowStart: "2026-12-21T12:30:00Z",
          windowEnd: "2026-12-21T14:30:00Z",
          remaining: 3,
          isFull: false,
          isPast: false,
          isDefaultWindow: false,
        },
        {
          label: "Default window",
          windowStart: "2026-12-21T10:00:00Z",
          windowEnd: "2026-12-21T12:00:00Z",
          remaining: 0,
          isFull: false,
          isPast: false,
          isDefaultWindow: true,
        },
      ],
    });
    slotApi.bookDeliverySlot.mockResolvedValue({ status: "booked", message: "Saved" });
  });

  it("shows a missing session error", async () => {
    sessionApi.getResidentSession.mockResolvedValue(null);
    const props = navProps({ route: { params: { pkg: hubPackage() } } });
    renderWithProviders(<DoorDeliverySlotScreen {...(props as never)} />);
    await waitFor(() =>
      expect(screen.getByText("Resident session is missing. Sign in again.")).toBeTruthy(),
    );
  });

  it("books a door slot and can switch to counter pickup", async () => {
    const props = navProps({ route: { params: { pkg: hubPackage({ courierAwb: "AWB1" }) } } });
    renderWithProviders(<DoorDeliverySlotScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("6-8pm")).toBeTruthy());
    fireEvent.press(screen.getByText("Counter pickup"));
    expect(screen.getByText("Confirm counter pickup")).toBeTruthy();
    fireEvent.press(screen.getByText("Door delivery"));
    await waitFor(() => expect(screen.getByText("6-8pm")).toBeTruthy());
    fireEvent.press(screen.getByText("Book door slot"));
    await waitFor(() => expect(props.navigation.goBack).toHaveBeenCalled());
  });

  it("shows availability errors", async () => {
    slotApi.getDeliverySlotAvailability.mockRejectedValue(new Error("Unable to load slot availability."));
    renderWithProviders(
      <DoorDeliverySlotScreen {...(navProps({ route: { params: { pkg: hubPackage() } } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText("Unable to load slot availability.")).toBeTruthy());
  });

  it("saves a door note and reports booking errors", async () => {
    slotApi.bookDeliverySlot.mockRejectedValue(new Error("Unable to save delivery preference."));
    renderWithProviders(
      <DoorDeliverySlotScreen {...(navProps({ route: { params: { pkg: hubPackage() } } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText("6-8pm")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("Call before arriving"), "Leave at door");
    fireEvent.press(screen.getByText("Book door slot"));
    await waitFor(() => expect(screen.getByText("Unable to save delivery preference.")).toBeTruthy());
  });
});
