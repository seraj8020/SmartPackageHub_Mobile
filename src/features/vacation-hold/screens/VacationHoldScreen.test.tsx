import "@/test/nativeMocks";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { VacationHoldScreen } from "@/features/vacation-hold/screens/VacationHoldScreen";
import { renderWithProviders, residentSession, stubFetch } from "@/test/testUtils";

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockNavigation = {
  goBack: mockGoBack,
  canGoBack: () => true,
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
  };
});

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getResidentSession: jest.fn(),
}));

jest.mock("@/features/vacation-hold/services/vacationHoldApi", () => ({
  getVacationHold: jest.fn(),
  saveVacationHold: jest.fn(),
  cancelVacationHold: jest.fn(),
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");
const holdApi = jest.requireMock("@/features/vacation-hold/services/vacationHoldApi");

describe("VacationHoldScreen", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    sessionApi.getResidentSession.mockResolvedValue(residentSession);
    holdApi.getVacationHold.mockResolvedValue(null);
  });

  it("shows inactive hold and save errors", async () => {
    renderWithProviders(<VacationHoldScreen />);
    await waitFor(
      () =>
        expect(screen.getByText("No active vacation hold. Packages can use door delivery as usual.")).toBeTruthy(),
      { timeout: 8000 },
    );
    fireEvent.press(screen.getByText("Save hold"));
    await waitFor(() => expect(screen.getByText("Pick both a start date and an end date.")).toBeTruthy());
    fireEvent.press(screen.getByText("← Back"));
    expect(mockGoBack).toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText("Start date date picker"));
    fireEvent.press(screen.getByLabelText("Mock date picker"));
    fireEvent.press(screen.getByText("Save hold"));
    await waitFor(() => expect(screen.getByText("Pick both a start date and an end date.")).toBeTruthy());
  });

  it("shows an active hold and cancel error path", async () => {
    holdApi.getVacationHold.mockResolvedValue({
      isActive: true,
      startDate: "2026-12-22",
      endDate: "2026-12-30",
      towerWing: "A",
      flatNumber: "101",
    });
    holdApi.cancelVacationHold.mockRejectedValue(new Error("Unable to cancel vacation hold."));
    renderWithProviders(<VacationHoldScreen />);
    await waitFor(() => expect(screen.getByText(/Active/)).toBeTruthy(), { timeout: 8000 });
    fireEvent.press(screen.getByText("Cancel hold"));
    await waitFor(() => expect(screen.getByText("Unable to cancel vacation hold.")).toBeTruthy());
  });

  it("shows a load error", async () => {
    holdApi.getVacationHold.mockRejectedValue(new Error("Unable to load vacation hold."));
    renderWithProviders(<VacationHoldScreen />);
    await waitFor(() => expect(screen.getByText("Unable to load vacation hold.")).toBeTruthy(), { timeout: 8000 });
  });
});
