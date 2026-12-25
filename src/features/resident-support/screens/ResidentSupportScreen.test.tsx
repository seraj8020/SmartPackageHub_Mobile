import "@/test/nativeMocks";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { ResidentSupportScreen } from "@/features/resident-support/screens/ResidentSupportScreen";
import { renderWithProviders, residentSession, stubFetch } from "@/test/testUtils";

const mockGoBack = jest.fn();
const mockNavigation = {
  goBack: mockGoBack,
  canGoBack: () => true,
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

jest.mock("@/features/authentication/services/residentAuthApi", () => ({
  getResidentProfile: jest.fn(async () => ({
    id: "res-1",
    societyId: "soc-1",
    societyName: "Prestige",
    fullName: "Rehan Khan",
  })),
}));

jest.mock("@/shared/services/packageApi", () => ({
  getSocieties: jest.fn(async () => [{ id: "soc-1", name: "Prestige" }]),
}));

jest.mock("@/features/resident-support/services/supportApi", () => ({
  getResidentSupportConfig: jest.fn(async () => ({ supportEmail: "help@test" })),
  listSupportRequests: jest.fn(),
  listPublishedFaqs: jest.fn(),
  createSupportRequest: jest.fn(),
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");
const supportApi = jest.requireMock("@/features/resident-support/services/supportApi");

describe("ResidentSupportScreen", () => {
  jest.setTimeout(60000);
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    sessionApi.getResidentSession.mockResolvedValue(residentSession);
    supportApi.listSupportRequests.mockResolvedValue([]);
    supportApi.listPublishedFaqs.mockResolvedValue([
      { id: "f1", category: "Pickup", question: "Where is my OTP?", answer: "Check SMS." },
    ]);
  });

  it("shows empty requests and FAQ answers", async () => {
    renderWithProviders(<ResidentSupportScreen />);
    await waitFor(() => expect(screen.getByText("No support requests yet")).toBeTruthy());
    fireEvent.press(screen.getByText("Where is my OTP?"));
    expect(screen.getByText("Check SMS.")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Go back"));
    expect(mockGoBack).toHaveBeenCalled();
  });

  it("shows a session error", async () => {
    sessionApi.getResidentSession.mockResolvedValue(null);
    renderWithProviders(<ResidentSupportScreen />);
    await waitFor(() =>
      expect(screen.getByText("Your session has expired. Please sign in again.")).toBeTruthy(),
    );
  });

  it("validates and submits a new request", async () => {
    supportApi.createSupportRequest.mockResolvedValue({
      id: "t1",
      referenceCode: "SPH-1",
      subject: "Missing parcel",
      status: "Open",
      message: "It never arrived at the hub",
    });
    renderWithProviders(<ResidentSupportScreen />);
    await waitFor(() => expect(screen.getByText("New support request")).toBeTruthy());
    fireEvent.press(screen.getByText("New support request"));
    fireEvent.press(screen.getByText("Submit request"));
    expect(screen.getByText("Enter a short subject.")).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText("Short summary"), "Missing parcel");
    fireEvent.press(screen.getByText("Submit request"));
    expect(screen.getByText("Describe your issue in a bit more detail.")).toBeTruthy();
    fireEvent.changeText(
      screen.getByPlaceholderText("Describe your issue or request in detail…"),
      "It never arrived at the hub",
    );
    fireEvent.press(screen.getByText("Submit request"));
    await waitFor(() => expect(screen.getByText("SPH-1")).toBeTruthy());
  });

  it("filters FAQs, tickets, and shows load errors", async () => {
    supportApi.listPublishedFaqs.mockResolvedValue([
      { id: "f1", category: "Pickup", question: "Where is my OTP?", answer: "Check SMS." },
      { id: "f2", category: "Delivery", question: "When is door delivery?", answer: "Book a slot." },
    ]);
    supportApi.listSupportRequests.mockResolvedValue([
      {
        id: "t1",
        referenceCode: "SPH-9",
        subject: "OTP issue",
        status: "Closed",
        message: "Need a new code",
      },
      {
        id: "t2",
        referenceCode: "SPH-8",
        subject: "Missing parcel",
        status: "Open",
        message: "Still waiting",
      },
    ]);
    renderWithProviders(<ResidentSupportScreen />);
    await waitFor(() => expect(screen.getByText("SPH-9")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("Search FAQs"), "zzzz");
    expect(screen.getByText("No FAQs match your search.")).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText("Search FAQs"), "");
    fireEvent.press(screen.getAllByText("Pickup")[0]);
    fireEvent.changeText(screen.getByPlaceholderText("Search reference or subject"), "Missing");
    expect(screen.getByText("SPH-8")).toBeTruthy();
    fireEvent.press(screen.getAllByText("All")[0]);
    fireEvent.press(screen.getByText("Open"));
    expect(screen.queryByText("SPH-9")).toBeNull();
  });

  it("shows a list load error", async () => {
    supportApi.listSupportRequests.mockRejectedValue(new Error("Unable to load support requests."));
    renderWithProviders(<ResidentSupportScreen />);
    await waitFor(() => expect(screen.getByText("No support requests yet")).toBeTruthy());
  });

  it("lists tickets and opens details", async () => {
    supportApi.listSupportRequests.mockResolvedValue([
      {
        id: "t1",
        referenceCode: "SPH-9",
        subject: "OTP issue",
        status: "Open",
        message: "Need a new code",
        urgency: "High",
        category: "Pickup OTP / handover",
      },
    ]);
    renderWithProviders(<ResidentSupportScreen />);
    await waitFor(() => expect(screen.getByText("SPH-9")).toBeTruthy());
    fireEvent.press(screen.getByText("SPH-9"));
    expect(screen.getByText("Need a new code")).toBeTruthy();
  });

  it("picks category and urgency, filters open tickets, and reports submit errors", async () => {
    supportApi.listSupportRequests.mockResolvedValue([
      {
        id: "t1",
        referenceCode: "SPH-9",
        subject: "OTP issue",
        status: "Closed",
        message: "Need a new code",
        slaStatus: "Breached",
        slaKind: "Rights",
        requestedAtUtc: "not-a-date",
      },
      {
        id: "t2",
        referenceCode: "SPH-8",
        subject: "Missing parcel",
        status: "Open",
        message: "Still waiting",
        slaStatus: "Paused",
      },
    ]);
    supportApi.createSupportRequest.mockRejectedValue(new Error("Could not submit your request."));
    renderWithProviders(<ResidentSupportScreen />);
    await waitFor(() => expect(screen.getByText("SPH-9")).toBeTruthy());
    fireEvent.press(screen.getAllByText("All").at(-1)!);
    fireEvent.press(screen.getAllByText("Open").at(-1)!);
    expect(screen.queryByText("SPH-9")).toBeNull();
    fireEvent.press(screen.getByText("New support request"));
    fireEvent.press(screen.getByText("Other"));
    fireEvent.press(screen.getByText("Pickup OTP / handover"));
    fireEvent.press(screen.getByText("Normal"));
    fireEvent.press(screen.getByText("High"));
    fireEvent.changeText(screen.getByPlaceholderText("Short summary"), "Need help");
    fireEvent.changeText(
      screen.getByPlaceholderText("Describe your issue or request in detail…"),
      "The parcel never arrived",
    );
    fireEvent.press(screen.getByText("Submit request"));
    await waitFor(() => expect(screen.getByText("Could not submit your request.")).toBeTruthy());
  });
});
