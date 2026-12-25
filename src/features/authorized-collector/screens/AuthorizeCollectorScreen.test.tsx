import "@/test/nativeMocks";
import { Alert } from "react-native";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AuthorizeCollectorScreen } from "@/features/authorized-collector/screens/AuthorizeCollectorScreen";
import { hubPackage, navProps, renderWithProviders, residentSession, stubFetch } from "@/test/testUtils";

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getResidentSession: jest.fn(),
}));

jest.mock("@/shared/services/packageApi", () => ({
  getResidentPackageDetail: jest.fn(),
}));

jest.mock("@/features/authorized-collector/services/packageConnectApi", () => ({
  authorizePackageCollector: jest.fn(),
  revokePackageCollector: jest.fn(),
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");
const packageApi = jest.requireMock("@/shared/services/packageApi");
const connectApi = jest.requireMock("@/features/authorized-collector/services/packageConnectApi");

describe("AuthorizeCollectorScreen", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    sessionApi.getResidentSession.mockResolvedValue(residentSession);
    packageApi.getResidentPackageDetail.mockResolvedValue(hubPackage());
    connectApi.authorizePackageCollector.mockResolvedValue(undefined);
    connectApi.revokePackageCollector.mockResolvedValue(undefined);
  });

  it("validates collector name and authorizes", async () => {
    const props = navProps({ route: { params: { pkg: hubPackage({ courierAwb: "AWB1" }) } } });
    renderWithProviders(<AuthorizeCollectorScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("No authorized collector yet.")).toBeTruthy());
    fireEvent.press(screen.getByText("Authorize collector"));
    expect(screen.getByText("Enter the collector's full name.")).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText("e.g. Rahul Sharma"), "Rahul Sharma");
    packageApi.getResidentPackageDetail.mockResolvedValue(
      hubPackage({ authorizedCollectorName: "Rahul Sharma" }),
    );
    fireEvent.press(screen.getByText("Authorize collector"));
    await waitFor(() => expect(screen.getByText(/Rahul Sharma can collect/)).toBeTruthy());
    fireEvent.press(screen.getByText("← Back to package"));
    expect(props.navigation.goBack).toHaveBeenCalled();
  });

  it("shows a session error", async () => {
    sessionApi.getResidentSession.mockResolvedValue(null);
    renderWithProviders(
      <AuthorizeCollectorScreen {...(navProps({ route: { params: { pkg: hubPackage() } } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText("Please sign in again.")).toBeTruthy());
  });

  it("revokes an existing collector", async () => {
    packageApi.getResidentPackageDetail.mockResolvedValue(
      hubPackage({ authorizedCollectorName: "Asha", authorizedCollectorPhone: "999" }),
    );
    renderWithProviders(
      <AuthorizeCollectorScreen {...(navProps({ route: { params: { pkg: hubPackage() } } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText(/Active: Asha/)).toBeTruthy());
    packageApi.getResidentPackageDetail.mockResolvedValue(hubPackage());
    fireEvent.press(screen.getByText("Revoke collector"));
    await waitFor(() => expect(screen.getByText("Authorized collector removed.")).toBeTruthy());
  });

  it("validates phone and reports authorize errors", async () => {
    const props = navProps({ route: { params: { pkg: hubPackage({ courierAwb: "AWB1" }) } } });
    renderWithProviders(<AuthorizeCollectorScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("No authorized collector yet.")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("e.g. Rahul Sharma"), "Rahul");
    fireEvent.changeText(screen.getByPlaceholderText("Mobile number"), "9876543210");
    connectApi.authorizePackageCollector.mockRejectedValue(new Error("Unable to authorize collector."));
    fireEvent.press(screen.getByText("Authorize collector"));
    await waitFor(() => expect(screen.getByText("Unable to authorize collector.")).toBeTruthy());
    fireEvent.press(screen.getByText("← Back to package"));
    expect(props.navigation.goBack).toHaveBeenCalled();
  });
});
