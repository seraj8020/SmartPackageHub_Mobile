import "@/test/nativeMocks";
import { Text } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { RootNavigator } from "@/app/navigation/RootNavigator";
import { ResidentStackNavigator } from "@/app/navigation/ResidentStackNavigator";
import { StaffStackNavigator } from "@/app/navigation/StaffStackNavigator";
import { ResidentTabNavigator } from "@/app/navigation/ResidentTabNavigator";
import { StaffTabNavigator } from "@/app/navigation/StaffTabNavigator";
import { resolveInitialRoute } from "@/app/navigation/resolveInitialRoute";
import { resetToRoot } from "@/app/navigation/navigationHelpers";
import { useTabBarBottomInset } from "@/app/navigation/useTabBarBottomInset";
import { renderWithProviders, residentSession, staffSession, stubFetch } from "@/test/testUtils";

jest.mock("@/app/navigation/resolveInitialRoute", () => ({
  resolveInitialRoute: jest.fn(),
}));

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getResidentSession: jest.fn(),
  getStaffSession: jest.fn(),
  clearResidentSession: jest.fn(async () => undefined),
  clearStaffSession: jest.fn(async () => undefined),
}));

jest.mock("@/features/package-returns/services/returnRequestDraftStorage", () => ({
  getReturnRequestDraft: jest.fn(async () => null),
  saveReturnRequestDraft: jest.fn(async () => undefined),
  clearReturnRequestDraft: jest.fn(async () => undefined),
}));

jest.mock("@/features/authentication/services/consentApi", () => ({
  fetchConsentNotice: jest.fn(async () => ({ noticeVersion: "v", policyVersion: "v", privacyPolicyUrl: "" })),
  fetchResidentConsentStatus: jest.fn(async () => ({
    consentRequired: false,
    coreServiceAccepted: true,
    marketingAccepted: false,
    analyticsAccepted: false,
  })),
  saveResidentConsent: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/residentPackageCache", () => ({
  getCachedResidentPackages: jest.fn(() => null),
  isResidentPackagesCacheFresh: jest.fn(() => false),
  setCachedResidentPackages: jest.fn(),
  clearResidentPackagesCache: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/staffPackageCache", () => ({
  getCachedStaffPackages: jest.fn(() => null),
  isStaffPackagesCacheFresh: jest.fn(() => false),
  setCachedStaffPackages: jest.fn(),
  subscribeToStaffPackages: jest.fn(() => jest.fn()),
  clearStaffPackagesCache: jest.fn(),
}));

jest.mock("@/features/package-returns/services/packageReturnApi", () => ({
  getSocietyPackageReturns: jest.fn(async () => []),
  requestPackageReturn: jest.fn(),
  uploadReturnPhoto: jest.fn(),
  markPackageReturnReceived: jest.fn(),
  assignPackageReturnShelf: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/arrivalPhotoHeaders", () => ({
  ensureArrivalPhotoHeaders: jest.fn(async () => ({})),
  getArrivalPhotoHeadersSync: jest.fn(() => ({})),
  prefetchArrivalThumbs: jest.fn(),
  residentArrivalThumbUrl: jest.fn(() => null),
  warmArrivalThumbs: jest.fn(async () => ({})),
  clearArrivalPhotoHeadersCache: jest.fn(),
  staffArrivalThumbUrl: jest.fn(() => null),
}));

jest.mock("@/features/package-inbox/services/overdueCollectionReminder", () => ({
  loadDueOverdueReminderIds: jest.fn(async () => new Set()),
  dismissOverdueReminders: jest.fn(),
}));

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: {
    getToken: jest.fn(async () => null),
    removeToken: jest.fn(async () => undefined),
    clearMemoryCache: jest.fn(),
  },
}));

jest.mock("@/features/authentication/services/residentAuthApi", () => ({
  logoutResident: jest.fn(),
  clearResidentProfileCache: jest.fn(),
  getResidentProfile: jest.fn(async () => null),
}));

jest.mock("@/features/shelf-management/services/shelfInventoryApi", () => ({
  clearShelfInventoryCache: jest.fn(),
  fetchShelfInventory: jest.fn(async () => []),
}));

jest.mock("@/features/package-intake/services/intakeQueueSync", () => ({
  startIntakeQueueSync: jest.fn(),
  subscribeIntakeQueue: jest.fn(() => jest.fn()),
  flushIntakeQueue: jest.fn(async () => ({ lastError: null })),
}));

jest.mock("@/features/package-intake/services/intakeQueueDb", () => ({
  getLatestIntakeQueueError: jest.fn(async () => null),
}));

jest.mock("@/features/package-intake/services/intakeApi", () => ({
  matchResident: jest.fn(async () => ({ status: "missing", matches: [] })),
  searchResidents: jest.fn(async () => []),
  getMarketplaceReturnPolicies: jest.fn(async () => []),
  confirmIntake: jest.fn(),
  linkParcelPhoto: jest.fn(),
  uploadDamagePhoto: jest.fn(),
  uploadParcelPhoto: jest.fn(),
}));

jest.mock("@/features/package-handover/services/handoverPackageCache", () => ({
  invalidateDispatchedPackagesCache: jest.fn(),
  DISPATCHED_PACKAGES_CACHE_TTL_MS: 60_000,
  getCachedDispatchedPackages: jest.fn(() => null),
  isDispatchedPackagesCacheFresh: jest.fn(() => true),
  subscribeToDispatchedPackages: jest.fn(() => jest.fn()),
  setCachedDispatchedPackages: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/residentNotificationPrefs", () => ({
  loadResidentNotificationPrefs: jest.fn(async () => ({
    pushEnabled: true,
    smsEnabled: true,
    quietHoursEnabled: false,
    quietStart: "22:00",
    quietEnd: "07:00",
  })),
  saveResidentNotificationPrefs: jest.fn(),
}));

jest.mock("@/features/vacation-hold/services/vacationHoldApi", () => ({
  getVacationHold: jest.fn(async () => null),
  saveVacationHold: jest.fn(),
  cancelVacationHold: jest.fn(),
}));

jest.mock("@/features/resident-support/services/supportApi", () => ({
  getResidentSupportConfig: jest.fn(async () => ({})),
  listSupportRequests: jest.fn(async () => []),
  listPublishedFaqs: jest.fn(async () => []),
  createSupportRequest: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/dataRightsApi", () => ({
  listMyDataRightsRequests: jest.fn(async () => []),
  createDataRightsRequest: jest.fn(),
  applyMyCorrection: jest.fn(),
}));

jest.mock("@/shared/services/packageApi", () => ({
  getSocieties: jest.fn(async () => [{ id: "soc-1", name: "Prestige" }]),
  getResidentPackages: jest.fn(async () => []),
  getResidentHistory: jest.fn(async () => []),
  getResidentPackageDetail: jest.fn(async (pkg: unknown) => pkg),
  getSocietyPackages: jest.fn(async () => []),
  getSocietyDispatchedPackages: jest.fn(async () => []),
  getSocietyDeliveredPackages: jest.fn(async () => []),
  clearSocietiesCache: jest.fn(),
  arrivalPhotoRequestHeaders: jest.fn(async () => ({})),
  damagePhotoRequestHeaders: jest.fn(async () => ({})),
}));

const routeApi = jest.requireMock("@/app/navigation/resolveInitialRoute");
const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");

function InsetProbe() {
  const inset = useTabBarBottomInset();
  return <Text>{`inset:${inset}`}</Text>;
}

describe("navigation", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    sessionApi.getResidentSession.mockResolvedValue(residentSession);
    sessionApi.getStaffSession.mockResolvedValue(staffSession);
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
    delete process.env.APP_VARIANT;
  });

  it("shows a spinner then launch", async () => {
    routeApi.resolveInitialRoute.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve("Launch"), 10)),
    );
    renderWithProviders(<RootNavigator />);
    await waitFor(() => expect(screen.getByText("Resident login")).toBeTruthy());
  });

  it("opens resident and staff apps from the initial route", async () => {
    routeApi.resolveInitialRoute.mockResolvedValue("ResidentApp");
    renderWithProviders(<RootNavigator />);
    await waitFor(() => expect(screen.getByText("My packages")).toBeTruthy());

    routeApi.resolveInitialRoute.mockResolvedValue("StaffApp");
    renderWithProviders(<RootNavigator />);
    await waitFor(() => expect(screen.getByText("Received")).toBeTruthy());
  });

  it("hides staff login on the resident app launch screen", async () => {
    process.env.EXPO_PUBLIC_APP_VARIANT = "resident";
    routeApi.resolveInitialRoute.mockResolvedValue("Launch");
    renderWithProviders(<RootNavigator />);
    await waitFor(() => expect(screen.getByText("Resident login")).toBeTruthy());
    expect(screen.queryByText("Staff login")).toBeNull();
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
  });

  it("hides resident login on the staff app launch screen", async () => {
    process.env.EXPO_PUBLIC_APP_VARIANT = "staff";
    routeApi.resolveInitialRoute.mockResolvedValue("Launch");
    renderWithProviders(<RootNavigator />);
    await waitFor(() => expect(screen.getByText("Staff login")).toBeTruthy());
    expect(screen.queryByText("Resident login")).toBeNull();
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
  });

  it("renders resident stack home after session load", async () => {
    renderWithProviders(
      <NavigationContainer>
        <ResidentStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("My packages")).toBeTruthy());
  });

  it("renders staff stack home", async () => {
    renderWithProviders(
      <NavigationContainer>
        <StaffStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Received")).toBeTruthy());
    fireEvent.press(screen.getByText("On shelf"));
    await waitFor(() => expect(screen.getByText("Shelved Packages")).toBeTruthy());
  });

  it("opens staff stack scan, returns, map, route, handover, and done", async () => {
    const { unmount } = renderWithProviders(
      <NavigationContainer>
        <StaffStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Scan")).toBeTruthy());
    fireEvent.press(screen.getByText("Scan"));
    await waitFor(() => expect(screen.getByText("Scan package")).toBeTruthy());
    unmount();

    const returns = renderWithProviders(
      <NavigationContainer>
        <StaffStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Returns")).toBeTruthy());
    fireEvent.press(screen.getByText("Returns"));
    await waitFor(() => expect(screen.getByText("No returns waiting")).toBeTruthy());
    returns.unmount();

    renderWithProviders(
      <NavigationContainer>
        <StaffStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Handover")).toBeTruthy());
    fireEvent.press(screen.getByText("Handover"));
    await waitFor(() => expect(screen.getByText("Dispatched packages")).toBeTruthy());
  });

  it("opens remaining staff stack destinations", async () => {
    renderWithProviders(
      <NavigationContainer>
        <StaffStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Shelf map")).toBeTruthy());
    fireEvent.press(screen.getByText("Shelf map"));
    await waitFor(() => expect(screen.getByText("No shelves match this filter.")).toBeTruthy());
  });

  it("opens remaining staff stack route and done screens", async () => {
    const route = renderWithProviders(
      <NavigationContainer>
        <StaffStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Out for delivery")).toBeTruthy());
    fireEvent.press(screen.getByText("Out for delivery"));
    await waitFor(() => expect(screen.getByText("Runner batch")).toBeTruthy());
    route.unmount();

    renderWithProviders(
      <NavigationContainer>
        <StaffStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Delivered today")).toBeTruthy());
    fireEvent.press(screen.getByText("Delivered today"));
    await waitFor(() => expect(screen.getByText("No delivered packages")).toBeTruthy());
  });

  it("opens resident stack destinations from hub home", async () => {
    renderWithProviders(
      <NavigationContainer>
        <ResidentStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("My packages")).toBeTruthy(), { timeout: 10000 });
    fireEvent.press(screen.getByText("My packages"));
    await waitFor(() => expect(screen.getByText("No shelved packages yet")).toBeTruthy());
  });

  it("starts on a pending return draft and skips the post-login consent popup", async () => {
    const draftApi = jest.requireMock("@/features/package-returns/services/returnRequestDraftStorage");
    draftApi.getReturnRequestDraft.mockResolvedValueOnce({
      packageId: "pkg-1",
      packageLabel: "PKG001",
      pickerPending: true,
    });
    const draft = renderWithProviders(
      <NavigationContainer>
        <ResidentStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Note (optional)")).toBeTruthy());
    draft.unmount();

    const consentApi = jest.requireMock("@/features/authentication/services/consentApi");
    consentApi.fetchResidentConsentStatus.mockResolvedValue({
      consentRequired: true,
      lastAction: "Grant",
      marketingAccepted: false,
      analyticsAccepted: false,
      coreServiceAccepted: false,
    });
    renderWithProviders(
      <NavigationContainer>
        <ResidentStackNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("My packages")).toBeTruthy(), { timeout: 10000 });
    expect(screen.queryByText("Core service consent required")).toBeNull();
  });

  it("renders resident and staff tab navigators", async () => {
    renderWithProviders(
      <NavigationContainer>
        <ResidentTabNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("No shelved packages yet")).toBeTruthy());

    renderWithProviders(
      <NavigationContainer>
        <StaffTabNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText("Sign out")).toBeTruthy());
    const societies = jest.requireMock("@/shared/services/packageApi");
    societies.getSocieties.mockRejectedValueOnce(new Error("offline"));
    sessionApi.getStaffSession.mockResolvedValue({
      ...staffSession,
      primarySocietyId: undefined,
      societyIds: ["soc-missing"],
    });
    renderWithProviders(
      <NavigationContainer>
        <StaffTabNavigator />
      </NavigationContainer>,
    );
    await waitFor(() => expect(screen.getByText(/Society soc-miss/)).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Sign out"));
    await waitFor(() => expect(sessionApi.clearStaffSession).toHaveBeenCalled());
  });

  it("resets navigation to a root route", () => {
    const navigation = { dispatch: jest.fn() };
    resetToRoot(navigation, "Launch");
    expect(navigation.dispatch).toHaveBeenCalled();
  });

  it("computes tab bar inset", () => {
    renderWithProviders(<InsetProbe />);
    expect(screen.getByText(/inset:/)).toBeTruthy();
  });
});
