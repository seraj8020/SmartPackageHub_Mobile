import "@/test/nativeMocks";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { LaunchScreen } from "@/features/authentication/screens/LaunchScreen";
import { ResidentLaunchScreen } from "@/features/authentication/screens/ResidentLaunchScreen";
import { StaffLaunchScreen } from "@/features/authentication/screens/StaffLaunchScreen";
import { ResidentOtpLoginScreen } from "@/features/authentication/screens/ResidentOtpLoginScreen";
import { StaffLoginScreen } from "@/features/authentication/screens/StaffLoginScreen";
import { ResidentRegistrationScreen } from "@/features/authentication/screens/ResidentRegistrationScreen";
import { ConsentTermsModal } from "@/features/authentication/components/ConsentTermsModal";
import { AuthMarketingShell } from "@/features/authentication/components/AuthMarketingShell";
import { navProps, renderWithProviders, stubFetch } from "@/test/testUtils";

const RegisterStack = createNativeStackNavigator();

function renderRegistration(props: ReturnType<typeof navProps>) {
  function RegisterRoute() {
    return <ResidentRegistrationScreen {...(props as never)} />;
  }
  return renderWithProviders(
    <NavigationContainer>
      <RegisterStack.Navigator>
        <RegisterStack.Screen name="Register" component={RegisterRoute} options={{ title: "Register" }} />
      </RegisterStack.Navigator>
    </NavigationContainer>,
  );
}

jest.mock("@/features/authentication/services/residentAuthApi", () => ({
  requestResidentLoginOtp: jest.fn(),
  verifyResidentLoginOtp: jest.fn(),
  registerResident: jest.fn(),
}));

jest.mock("@/features/authentication/services/staffAuthApi", () => ({
  loginStaff: jest.fn(),
}));

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  clearStaffSession: jest.fn(async () => undefined),
  clearResidentSession: jest.fn(async () => undefined),
  setResidentSession: jest.fn(async () => undefined),
  setStaffSession: jest.fn(async () => undefined),
}));

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: {
    setToken: jest.fn(async () => undefined),
    getToken: jest.fn(async () => null),
    removeToken: jest.fn(async () => undefined),
    clearMemoryCache: jest.fn(),
  },
}));

jest.mock("@/features/authentication/services/consentApi", () => ({
  fetchConsentNotice: jest.fn(async () => ({
    noticeVersion: "v1",
    policyVersion: "v1",
    privacyPolicyUrl: "https://example.test/privacy",
  })),
}));

jest.mock("@/shared/services/packageApi", () => ({
  getSocieties: jest.fn(),
}));

const authApi = jest.requireMock("@/features/authentication/services/residentAuthApi");
const staffApi = jest.requireMock("@/features/authentication/services/staffAuthApi");
const packageApi = jest.requireMock("@/shared/services/packageApi");

describe("authentication screens", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
    delete process.env.APP_VARIANT;
  });

  it("routes from launch to resident and staff login", () => {
    const props = navProps();
    renderWithProviders(<LaunchScreen {...(props as never)} />);
    fireEvent.press(screen.getByText("Resident login"));
    expect(props.navigation.navigate).toHaveBeenCalledWith("ResidentLogin");
    fireEvent.press(screen.getByText("Staff login"));
    expect(props.navigation.navigate).toHaveBeenCalledWith("StaffLogin");
  });

  it("shows only resident login in the resident app", () => {
    process.env.EXPO_PUBLIC_APP_VARIANT = "resident";
    const props = navProps();
    renderWithProviders(<LaunchScreen {...(props as never)} />);
    expect(screen.getByText("Resident login")).toBeTruthy();
    expect(screen.queryByText("Staff login")).toBeNull();
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
  });

  it("shows only staff login in the staff app", () => {
    process.env.EXPO_PUBLIC_APP_VARIANT = "staff";
    const props = navProps();
    renderWithProviders(<LaunchScreen {...(props as never)} />);
    expect(screen.getByText("Staff login")).toBeTruthy();
    expect(screen.queryByText("Resident login")).toBeNull();
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
  });

  it("routes from the resident-only launch screen", () => {
    const props = navProps();
    renderWithProviders(<ResidentLaunchScreen {...(props as never)} />);
    fireEvent.press(screen.getByText("Resident login"));
    expect(props.navigation.navigate).toHaveBeenCalledWith("ResidentLogin");
    expect(screen.queryByText("Staff login")).toBeNull();
  });

  it("routes from the staff-only launch screen", () => {
    const props = navProps();
    renderWithProviders(<StaffLaunchScreen {...(props as never)} />);
    fireEvent.press(screen.getByText("Staff login"));
    expect(props.navigation.navigate).toHaveBeenCalledWith("StaffLogin");
    expect(screen.queryByText("Resident login")).toBeNull();
  });

  it("validates staff login and shows API errors", async () => {
    staffApi.loginStaff.mockRejectedValue(new Error("Invalid username or password."));
    const props = navProps();
    renderWithProviders(<StaffLoginScreen {...(props as never)} />);
    fireEvent.press(screen.getByText("Continue"));
    expect(screen.getByText("Enter username and password.")).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText("Username"), "staff");
    fireEvent.changeText(screen.getByPlaceholderText("Password"), "secret");
    fireEvent.press(screen.getByText("Continue"));
    await waitFor(() => expect(screen.getByText("Invalid username or password.")).toBeTruthy());
    fireEvent.press(screen.getByText("Back to launch"));
    expect(props.navigation.navigate).toHaveBeenCalledWith("Launch");
  });

  it("signs staff in successfully", async () => {
    staffApi.loginStaff.mockResolvedValue({
      token: "t",
      userId: "u1",
      username: "staff",
      role: "Staff",
      societyIds: ["soc-1"],
      primarySocietyId: "soc-1",
    });
    const props = navProps();
    renderWithProviders(<StaffLoginScreen {...(props as never)} />);
    fireEvent.changeText(screen.getByPlaceholderText("Username"), "staff");
    fireEvent.changeText(screen.getByPlaceholderText("Password"), "secret");
    fireEvent.press(screen.getByText("Continue"));
    await waitFor(() => expect(props.navigation.dispatch).toHaveBeenCalled());
  });

  it("requests and verifies a resident OTP", async () => {
    authApi.requestResidentLoginOtp.mockResolvedValue("123456");
    authApi.verifyResidentLoginOtp.mockResolvedValue({
      token: "tok",
      residentId: "res-1",
      societyId: "soc-1",
      fullName: "Rehan",
      phoneNumber: "9876543210",
    });
    const props = navProps();
    renderWithProviders(<ResidentOtpLoginScreen {...(props as never)} />);
    fireEvent.changeText(screen.getByPlaceholderText("Enter mobile number"), "9876543210");
    fireEvent.press(screen.getByText("Continue"));
    await waitFor(() => expect(screen.getByText(/Dev\/test code/)).toBeTruthy());
    fireEvent.press(screen.getByText("Verify and open inbox"));
    await waitFor(() => expect(props.navigation.dispatch).toHaveBeenCalled());
    fireEvent.press(screen.getByText("Register"));
    expect(props.navigation.navigate).toHaveBeenCalledWith("ResidentRegister");
  });

  it("shows OTP send errors", async () => {
    authApi.requestResidentLoginOtp.mockRejectedValue(new Error("Unable to send code."));
    renderWithProviders(<ResidentOtpLoginScreen {...(navProps() as never)} />);
    fireEvent.changeText(screen.getByPlaceholderText("Enter mobile number"), "9876543210");
    fireEvent.press(screen.getByText("Continue"));
    await waitFor(() => expect(screen.getByText("Unable to send code.")).toBeTruthy());
  });

  it("validates OTP digits and verify errors", async () => {
    authApi.requestResidentLoginOtp.mockResolvedValue(null);
    authApi.verifyResidentLoginOtp.mockRejectedValue(new Error("Unable to verify code."));
    renderWithProviders(<ResidentOtpLoginScreen {...(navProps() as never)} />);
    fireEvent.changeText(screen.getByPlaceholderText("Enter mobile number"), "9876543210");
    fireEvent.press(screen.getByText("Continue"));
    await waitFor(() => expect(screen.getByText("SMS code sent. It expires in 10 minutes.")).toBeTruthy());
    fireEvent.changeText(screen.getByLabelText("Digit 1 of 6"), "1");
    fireEvent(screen.getByLabelText("Digit 2 of 6"), "keyPress", { nativeEvent: { key: "Backspace" } });
    fireEvent.changeText(screen.getByLabelText("Digit 1 of 6"), "123456");
    fireEvent.press(screen.getByText("Verify and open inbox"));
    await waitFor(() => expect(screen.getByText("Unable to verify code.")).toBeTruthy());
    fireEvent.press(screen.getByText("Resend code"));
    await waitFor(() => expect(authApi.requestResidentLoginOtp).toHaveBeenCalledTimes(2));
  });

  it("registers a resident after validating fields", async () => {
    packageApi.getSocieties.mockResolvedValue([{ id: "soc-1", name: "Prestige" }]);
    authApi.registerResident.mockResolvedValue({
      id: "r1",
      userId: "",
      societyId: "soc-1",
      fullName: "Priya Sharma",
      towerWing: "B",
      flatNumber: "402",
      phoneNumber: "9876543210",
      isActive: true,
    });
    const props = navProps();
    renderRegistration(props);
    await waitFor(() => expect(screen.getByText("Select your society")).toBeTruthy());
    fireEvent.press(screen.getByText("Register"));
    expect(screen.getByText(/Please provide/)).toBeTruthy();

    fireEvent.changeText(screen.getByPlaceholderText("Priya Sharma"), "Priya Sharma");
    fireEvent.press(screen.getByText("Select your society"));
    fireEvent.press(screen.getByText("Prestige"));
    fireEvent.changeText(screen.getByPlaceholderText("B"), "B");
    fireEvent.changeText(screen.getByPlaceholderText("402"), "402");
    fireEvent.changeText(screen.getByPlaceholderText("98765 43210"), "9876543210");
    fireEvent.press(screen.getByText(/I accept the required/));
    fireEvent.press(screen.getByText("Register"));
    await waitFor(() => expect(screen.getByText("Registration complete")).toBeTruthy());
    fireEvent.press(screen.getByText("Continue to sign in"));
    expect(props.navigation.navigate).toHaveBeenCalledWith("ResidentLogin");
  });

  it("shows society load errors", async () => {
    packageApi.getSocieties.mockRejectedValue(new Error("Could not load societies."));
    renderRegistration(navProps());
    await waitFor(() => expect(screen.getByText("Could not load societies.")).toBeTruthy());
  });

  it("shows registration API errors and opens terms", async () => {
    packageApi.getSocieties.mockResolvedValue([{ id: "soc-1", name: "Prestige" }]);
    authApi.registerResident.mockRejectedValue(new Error("Could not create your account."));
    renderRegistration(navProps());
    await waitFor(() => expect(screen.getByText("Select your society")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("Priya Sharma"), "Priya Sharma");
    fireEvent.press(screen.getByText("Select your society"));
    fireEvent.press(screen.getByText("Prestige"));
    fireEvent.changeText(screen.getByPlaceholderText("B"), "B");
    fireEvent.changeText(screen.getByPlaceholderText("402"), "402");
    fireEvent.changeText(screen.getByPlaceholderText("98765 43210"), "9876543210");
    fireEvent.press(screen.getByText(/I accept the required/));
    fireEvent.press(screen.getByText(/I agree to optional analytics/));
    fireEvent.press(screen.getByText("Terms & Conditions and Privacy Notice"));
    expect(screen.getByText("Privacy notice & terms")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Close terms and conditions"));
    fireEvent.press(screen.getByText("Register"));
    await waitFor(() => expect(screen.getByText("Could not create your account.")).toBeTruthy());
  });

  it("renders the marketing shell and terms modal", () => {
    renderWithProviders(
      <AuthMarketingShell subtitle="Custom">
        <></>
      </AuthMarketingShell>,
    );
    expect(screen.getByText("SMART PACKAGE HUB")).toBeTruthy();
    const onClose = jest.fn();
    renderWithProviders(
      <ConsentTermsModal visible onClose={onClose} onOpenPrivacyPolicy={jest.fn()} />,
    );
    expect(screen.getByText("Privacy notice & terms")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Close terms and conditions"));
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps Continue disabled for a short phone and accepts a pasted code", async () => {
    authApi.requestResidentLoginOtp.mockResolvedValue(null);
    renderWithProviders(<ResidentOtpLoginScreen {...(navProps() as never)} />);
    fireEvent.changeText(screen.getByPlaceholderText("Enter mobile number"), "12345");
    expect(screen.getByText("Continue")).toBeDisabled();
    fireEvent.changeText(screen.getByPlaceholderText("Enter mobile number"), "9876543210");
    fireEvent.press(screen.getByText("Continue"));
    await waitFor(() => expect(screen.getByText("Verify and open inbox")).toBeTruthy());
    fireEvent.changeText(screen.getByLabelText("Digit 1 of 6"), "123456");
    expect(screen.getByDisplayValue("6")).toBeTruthy();
  });
});
