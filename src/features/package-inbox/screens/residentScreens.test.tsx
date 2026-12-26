import "@/test/nativeMocks";
import { Alert } from "react-native";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { ResidentHubHomeScreen } from "@/features/package-inbox/screens/ResidentHubHomeScreen";
import { ResidentHomeScreen } from "@/features/package-inbox/screens/ResidentHomeScreen";
import { ResidentHistoryScreen } from "@/features/package-inbox/screens/ResidentHistoryScreen";
import { ResidentProfileScreen } from "@/features/package-inbox/screens/ResidentProfileScreen";
import { ResidentPackageDetailScreen } from "@/features/package-inbox/screens/ResidentPackageDetailScreen";
import { ResidentConsentSettingsScreen } from "@/features/package-inbox/screens/ResidentConsentSettingsScreen";
import { ResidentDataRightsScreen } from "@/features/package-inbox/screens/ResidentDataRightsScreen";
import { ResidentPlaceholderScreen } from "@/features/package-inbox/screens/ResidentPlaceholderScreen";
import { ConsentGateOverlay } from "@/features/authentication/components/ConsentGateOverlay";
import { hubPackage, navProps, renderWithProviders, residentSession, stubFetch } from "@/test/testUtils";

const mockNavigate = jest.fn();
const mockDispatch = jest.fn();
const mockGoBack = jest.fn();
const mockNavigation = {
  navigate: mockNavigate,
  dispatch: mockDispatch,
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
  setResidentSession: jest.fn(async () => undefined),
  clearResidentSession: jest.fn(async () => undefined),
}));

jest.mock("@/shared/services/packageApi", () => ({
  getSocieties: jest.fn(async () => [{ id: "soc-1", name: "Prestige" }]),
  getResidentPackages: jest.fn(),
  getResidentHistory: jest.fn(),
  getResidentPackageDetail: jest.fn(),
  arrivalPhotoRequestHeaders: jest.fn(async () => ({})),
  damagePhotoRequestHeaders: jest.fn(async () => ({})),
  refreshArrivalPhotoUrl: jest.fn(),
  refreshDamagePhotoUrl: jest.fn(),
  clearSocietiesCache: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/residentPackageCache", () => ({
  getCachedResidentPackages: jest.fn(() => null),
  isResidentPackagesCacheFresh: jest.fn(() => false),
  setCachedResidentPackages: jest.fn(),
  clearResidentPackagesCache: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/arrivalPhotoHeaders", () => ({
  ensureArrivalPhotoHeaders: jest.fn(async () => ({})),
  getArrivalPhotoHeadersSync: jest.fn(() => ({})),
  prefetchArrivalThumbs: jest.fn(),
  residentArrivalThumbUrl: jest.fn(() => null),
  warmArrivalThumbs: jest.fn(async () => ({})),
  clearArrivalPhotoHeadersCache: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/overdueCollectionReminder", () => ({
  loadDueOverdueReminderIds: jest.fn(async () => new Set()),
  dismissOverdueReminders: jest.fn(async () => undefined),
}));

jest.mock("@/features/authentication/services/residentAuthApi", () => ({
  getResidentProfile: jest.fn(),
  logoutResident: jest.fn(async () => undefined),
  clearResidentProfileCache: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/residentNotificationPrefs", () => ({
  loadResidentNotificationPrefs: jest.fn(async () => ({
    pushEnabled: true,
    smsEnabled: true,
    quietHoursEnabled: false,
    quietStart: "22:00",
    quietEnd: "07:00",
  })),
  saveResidentNotificationPrefs: jest.fn(async () => undefined),
}));

jest.mock("@/features/authentication/services/consentApi", () => ({
  fetchConsentNotice: jest.fn(),
  fetchResidentConsentStatus: jest.fn(),
  saveResidentConsent: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/dataRightsApi", () => ({
  listMyDataRightsRequests: jest.fn(),
  createDataRightsRequest: jest.fn(),
  applyMyCorrection: jest.fn(),
}));

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: {
    removeToken: jest.fn(async () => undefined),
    getToken: jest.fn(async () => "tok"),
  },
}));

jest.mock("@/shared/services/apiClient", () => ({
  API: "http://test.local/api/v2",
  authTokenHeader: jest.fn(async () => ({})),
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");
const packageApi = jest.requireMock("@/shared/services/packageApi");
const profileApi = jest.requireMock("@/features/authentication/services/residentAuthApi");
const consentApi = jest.requireMock("@/features/authentication/services/consentApi");
const rightsApi = jest.requireMock("@/features/package-inbox/services/dataRightsApi");

describe("resident screens", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    sessionApi.getResidentSession.mockResolvedValue(residentSession);
    packageApi.getResidentPackages.mockResolvedValue([]);
    packageApi.getResidentHistory.mockResolvedValue([]);
    profileApi.getResidentProfile.mockResolvedValue({
      id: "res-1",
      societyId: "soc-1",
      societyName: "Prestige",
      fullName: "Rehan Khan",
      phoneNumber: "9876543210",
      towerWing: "A",
      flatNumber: "101",
    });
    consentApi.fetchConsentNotice.mockResolvedValue({
      noticeVersion: "v1",
      policyVersion: "v1",
      privacyPolicyUrl: "https://example.test",
    });
    consentApi.fetchResidentConsentStatus.mockResolvedValue({
      consentRequired: false,
      coreServiceAccepted: true,
      marketingAccepted: false,
      analyticsAccepted: false,
    });
    rightsApi.listMyDataRightsRequests.mockResolvedValue([]);
  });

  it("shows hub home tiles and opens settings", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    renderWithProviders(<ResidentHubHomeScreen />);
    await waitFor(() => expect(screen.getByText("My packages")).toBeTruthy(), { timeout: 10000 });
    fireEvent.press(screen.getByLabelText("Settings"));
    expect(Alert.alert).toHaveBeenCalled();
    fireEvent.press(screen.getByText("My packages"));
    expect(mockNavigate).toHaveBeenCalledWith("Packages");
    fireEvent.press(screen.getByText("History"));
    expect(mockNavigate).toHaveBeenCalledWith("History");
    fireEvent.press(screen.getByText("Vacation"));
    expect(mockNavigate).toHaveBeenCalledWith("Vacation");
    fireEvent.press(screen.getByText("Profile"));
    expect(mockNavigate).toHaveBeenCalledWith("Profile");
    fireEvent.press(screen.getByText("Support"));
    expect(mockNavigate).toHaveBeenCalledWith("Support");
    packageApi.getResidentPackages.mockResolvedValue([
      hubPackage({ isCod: true, codApprovalStatus: "Pending", status: "Received" }),
    ]);
    renderWithProviders(<ResidentHubHomeScreen />);
    await waitFor(() => expect(screen.getByText("COD approvals")).toBeTruthy(), { timeout: 10000 });
    fireEvent.press(screen.getByText("COD approvals"));
  });

  it("redirects hub home when session is missing", async () => {
    sessionApi.getResidentSession.mockResolvedValue(null);
    renderWithProviders(<ResidentHubHomeScreen />);
    await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
  });

  it("shows empty inbox and load error", async () => {
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(screen.getByText("No shelved packages yet")).toBeTruthy());
    packageApi.getResidentPackages.mockRejectedValue(new Error("Unable to load packages. Try again."));
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(screen.getByText("Couldn’t load packages")).toBeTruthy());
  });

  it("lists inbox packages", async () => {
    packageApi.getResidentPackages.mockResolvedValue([
      hubPackage({ courierAwb: "AWB9", status: "Shelved" }),
    ]);
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(screen.getByText("AWB AWB9")).toBeTruthy());
    expect(screen.getByText(/Overdue ·/)).toBeTruthy();
    expect(screen.getByText(/You have 1 overdue package/)).toBeTruthy();
  });

  it("does not show an overdue badge for a freshly shelved package", async () => {
    const now = new Date().toISOString();
    packageApi.getResidentPackages.mockResolvedValue([
      hubPackage({
        courierAwb: "AWB-FRESH",
        status: "Shelved",
        receivedAt: now,
        shelfAssignedAtUtc: now,
        isOverdue: false,
      }),
    ]);
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(screen.getByText("AWB AWB-FRESH")).toBeTruthy());
    expect(screen.queryByText(/Overdue ·/)).toBeNull();
    expect(screen.queryByText(/overdue package/)).toBeNull();
  });

  it("shows history empty, error, and items", async () => {
    renderWithProviders(<ResidentHistoryScreen />);
    await waitFor(() => expect(screen.getByText("No packages in this range")).toBeTruthy());
    packageApi.getResidentHistory.mockRejectedValue(new Error("Unable to load delivery history."));
    fireEvent.press(screen.getByText("This Month"));
    await waitFor(() => expect(screen.getByText("Unable to load delivery history.")).toBeTruthy());
    packageApi.getResidentHistory.mockResolvedValue([
      {
        id: "h1",
        packageId: "pkg-1",
        courier: "Amazon",
        pkgNumber: "PKG001",
        collectedAt: new Date().toISOString(),
        status: "Delivered",
      },
    ]);
    fireEvent.press(screen.getByText("All"));
    await waitFor(() => expect(screen.getByText("Package PKG001")).toBeTruthy());
    expect(screen.queryByText("Why are you returning?")).toBeNull();
    fireEvent.press(screen.getByText("Request return"));
    expect(mockNavigate).toHaveBeenCalledWith("ReturnRequest", {
      packageId: "pkg-1",
      packageLabel: "PKG001",
    });
  });

  it("validates a custom history range", async () => {
    renderWithProviders(<ResidentHistoryScreen />);
    await waitFor(() => expect(screen.getByText("Delivery History")).toBeTruthy());
    fireEvent.press(screen.getByText("Search"));
    await waitFor(() => expect(screen.getByText("No packages in this range")).toBeTruthy());
    fireEvent.press(screen.getByText("Pick from date"));
    fireEvent.press(screen.getByText("Mock date picker"));
  });

  it("renders profile details and navigates", async () => {
    renderWithProviders(<ResidentProfileScreen />);
    await waitFor(() => expect(screen.getByText("Rehan Khan")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Consents"));
    expect(mockNavigate).toHaveBeenCalledWith("Consents");
    fireEvent.press(screen.getByLabelText("Privacy & data"));
    expect(mockNavigate).toHaveBeenCalledWith("DataRights");
    fireEvent.press(screen.getByLabelText("Support & FAQs"));
    expect(mockNavigate).toHaveBeenCalledWith("Support");
  });

  it("toggles notification prefs and handles a signed-out profile", async () => {
    const prefsApi = jest.requireMock("@/features/package-inbox/services/residentNotificationPrefs");
    renderWithProviders(<ResidentProfileScreen />);
    await waitFor(() => expect(screen.getByText("Rehan Khan")).toBeTruthy());
    fireEvent(screen.getAllByRole("switch")[0], "valueChange", false);
    await waitFor(() => expect(prefsApi.saveResidentNotificationPrefs).toHaveBeenCalled());
    fireEvent(screen.getAllByRole("switch")[2], "valueChange", true);
    await waitFor(() => expect(screen.getByText("From")).toBeTruthy());
    sessionApi.getResidentSession.mockResolvedValue(null);
    renderWithProviders(<ResidentProfileScreen />);
    await waitFor(() => expect(screen.getByText("Resident")).toBeTruthy());
  });

  it("loads package detail and actions", async () => {
    packageApi.getResidentPackageDetail.mockResolvedValue(
      hubPackage({
        status: "Shelved",
        isOverdue: true,
        heldHours: 30,
        overdueDays: 1,
        authorizedCollectorName: "Asha",
        authorizedCollectorPhone: "999",
        authorizedCollectorNote: "ID required",
        deliverySlotLabel: "6-8pm",
        deliverySlotStatus: "booked",
        hasArrivalPhoto: true,
        arrivalPhotoUrl: "https://example.test/a.jpg",
        isDamaged: true,
        damagePhotoUrl: "https://example.test/d.jpg",
        damageNote: "Cracked",
      }),
    );
    packageApi.refreshArrivalPhotoUrl.mockResolvedValue("https://example.test/a2.jpg");
    packageApi.refreshDamagePhotoUrl.mockResolvedValue("https://example.test/d2.jpg");
    const props = navProps({ route: { params: { pkg: hubPackage() } } });
    renderWithProviders(<ResidentPackageDetailScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("PKG001")).toBeTruthy());
    expect(screen.getByText("Overdue · 1d")).toBeTruthy();
    expect(screen.getByText("Overdue for pickup")).toBeTruthy();
    expect(screen.getByText("Waiting at the hub for 1 day 6 hours.")).toBeTruthy();
    expect(
      screen.getByText("Collect it from the hub desk or schedule door delivery below."),
    ).toBeTruthy();
    expect(screen.getByText("Manage authorized collector")).toBeTruthy();
    fireEvent.press(screen.getByText("Change door delivery schedule"));
    expect(mockNavigate).toHaveBeenCalled();
  });

  it("shows overdue guidance in hours and keeps primary actions available", async () => {
    const overduePkg = hubPackage({
      status: "Shelved",
      isOverdue: true,
      heldHours: 14,
      overdueDays: 1,
    });
    packageApi.getResidentPackageDetail.mockResolvedValue(overduePkg);
    renderWithProviders(
      <ResidentPackageDetailScreen
        {...(navProps({ route: { params: { pkg: overduePkg } } }) as never)}
      />,
    );
    await waitFor(() => expect(screen.getByText("Overdue for pickup")).toBeTruthy());
    expect(screen.getByText("Overdue · 14h")).toBeTruthy();
    expect(screen.getByText("Waiting at the hub for 14 hours.")).toBeTruthy();
    expect(
      screen.getByText("Collect it from the hub desk or schedule door delivery below."),
    ).toBeTruthy();
    fireEvent.press(screen.getByText("Authorize someone to collect"));
    expect(mockNavigate).toHaveBeenCalledWith("AuthorizeCollector", { pkg: overduePkg });
    fireEvent.press(screen.getByText("Schedule door delivery"));
    expect(mockNavigate).toHaveBeenCalledWith("DeliveryPreference", { pkg: overduePkg });
  });

  it("hides overdue messaging on non-overdue shelved and dispatched packages", async () => {
    const now = new Date().toISOString();
    const freshPkg = hubPackage({
      status: "Shelved",
      receivedAt: now,
      shelfAssignedAtUtc: now,
      isOverdue: false,
      heldHours: 2,
      overdueDays: 0,
    });
    packageApi.getResidentPackageDetail.mockResolvedValue(freshPkg);
    const { unmount } = renderWithProviders(
      <ResidentPackageDetailScreen
        {...(navProps({ route: { params: { pkg: freshPkg } } }) as never)}
      />,
    );
    await waitFor(() => expect(screen.getByText("Schedule door delivery")).toBeTruthy());
    expect(screen.queryByText(/Overdue ·/)).toBeNull();
    expect(screen.queryByText("Overdue for pickup")).toBeNull();
    expect(screen.queryByText(/Waiting at the hub for/)).toBeNull();
    expect(screen.getByText("Authorize someone to collect")).toBeTruthy();
    unmount();

    const dispatchedPkg = hubPackage({
      status: "Dispatched",
      receivedAt: "2026-12-20T10:00:00Z",
      shelfAssignedAtUtc: "2026-12-20T10:00:00Z",
    });
    packageApi.getResidentPackageDetail.mockResolvedValue(dispatchedPkg);
    renderWithProviders(
      <ResidentPackageDetailScreen
        {...(navProps({ route: { params: { pkg: dispatchedPkg } } }) as never)}
      />,
    );
    await waitFor(() => expect(screen.getByText("Dispatched")).toBeTruthy());
    expect(screen.queryByText(/Overdue ·/)).toBeNull();
    expect(screen.queryByText("Overdue for pickup")).toBeNull();
    expect(screen.queryByText(/Waiting at the hub for/)).toBeNull();
  });

  it("shows delivered package return panel", async () => {
    packageApi.getResidentPackageDetail.mockResolvedValue(
      hubPackage({ status: "Delivered", deliveredAt: new Date().toISOString() }),
    );
    renderWithProviders(
      <ResidentPackageDetailScreen
        {...(navProps({
          route: { params: { pkg: hubPackage({ status: "Delivered", deliveredAt: new Date().toISOString() }) } },
        }) as never)}
      />,
    );
    await waitFor(() => expect(screen.getByText("Return")).toBeTruthy());
    expect(screen.queryByText(/Overdue ·/)).toBeNull();
    expect(screen.queryByText("Overdue for pickup")).toBeNull();
  });

  it("loads consent settings and reports load errors", async () => {
    renderWithProviders(<ResidentConsentSettingsScreen />);
    await waitFor(() => expect(screen.getByText("Core service")).toBeTruthy());
    consentApi.fetchConsentNotice.mockRejectedValue(new Error("Unable to load consents."));
    fireEvent.press(screen.getByText("Refresh current consents"));
    await waitFor(() => expect(screen.getByText("Unable to load consents.")).toBeTruthy());
  });

  it("shows data rights empty and submit validation", async () => {
    renderWithProviders(<ResidentDataRightsScreen />);
    await waitFor(() => expect(screen.getByText("No requests yet.")).toBeTruthy());
    fireEvent.press(screen.getByText("Erasure"));
    fireEvent.press(screen.getByText("Submit request"));
    await waitFor(() =>
      expect(screen.getByText("Confirm that you want SPH to erase your personal data.")).toBeTruthy(),
    );
  });

  it("renders placeholder and consent overlay when required", async () => {
    renderWithProviders(<ResidentPlaceholderScreen title="Soon" body="Coming later" />);
    expect(screen.getByText("Soon")).toBeTruthy();
    consentApi.fetchResidentConsentStatus.mockResolvedValue({
      consentRequired: true,
      lastAction: "Withdraw",
      marketingAccepted: false,
      analyticsAccepted: false,
      coreServiceAccepted: false,
    });
    renderWithProviders(
      <ConsentGateOverlay residentId="res-1" onAccepted={jest.fn()} />,
    );
    await waitFor(() => expect(screen.getByText("Mailroom access paused")).toBeTruthy());
    fireEvent.press(screen.getByText("Accept and continue"));
    expect(screen.getByText("Please accept the required mailroom terms and privacy notice.")).toBeTruthy();
    fireEvent.press(screen.getByText(/I accept the required mailroom/));
    fireEvent.press(screen.getByText("I would like optional service updates and marketing from SPH."));
    fireEvent.press(screen.getByText("I agree to optional analytics that help improve the SPH experience."));
    fireEvent.press(screen.getByText("Terms & Conditions and Privacy Notice"));
    expect(screen.getByText("Privacy notice & terms")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Close terms and conditions"));
    fireEvent.press(screen.getByText("Accept and continue"));
    await waitFor(() => expect(consentApi.saveResidentConsent).toHaveBeenCalled());
  });

  it("saves marketing consent and withdraws core consent", async () => {
    consentApi.saveResidentConsent.mockResolvedValue({
      consentRequired: false,
      coreServiceAccepted: true,
      marketingAccepted: true,
      analyticsAccepted: false,
    });
    jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.text === "Withdraw")?.onPress?.();
    });
    renderWithProviders(<ResidentConsentSettingsScreen />);
    await waitFor(() => expect(screen.getByText("Core service")).toBeTruthy());
    fireEvent(screen.getAllByRole("switch")[1], "valueChange", true);
    await waitFor(() => expect(screen.getByText("Consent updated.")).toBeTruthy());
    consentApi.saveResidentConsent.mockResolvedValue({
      consentRequired: true,
      coreServiceAccepted: false,
      marketingAccepted: false,
      analyticsAccepted: false,
    });
    fireEvent(screen.getAllByRole("switch")[0], "valueChange", false);
    await waitFor(() =>
      expect(
        screen.getByText("Core consent withdrawn. Mailroom access stays blocked until you consent again."),
      ).toBeTruthy(),
    );
  });

  it("submits data rights requests and applies a correction", async () => {
    rightsApi.createDataRightsRequest.mockResolvedValue({ requestType: "Correction", status: "Open" });
    rightsApi.listMyDataRightsRequests.mockResolvedValue([
      {
        id: "dr1",
        requestType: "Correction",
        status: "Open",
        receivedAtUtc: "2026-12-20T10:00:00Z",
        acknowledgeDueAtUtc: "2026-12-22T10:00:00Z",
        acknowledgeTarget: "2 business days",
        dueByUtc: "2027-01-20T10:00:00Z",
        fulfilTarget: "30 calendar days",
        outcome: "Corrected",
        decisionNote: "Fixed",
        accessExportJson: "{}",
        completedAtUtc: "2026-12-21T10:00:00Z",
        slaPaused: true,
        overdue: true,
      },
    ]);
    rightsApi.applyMyCorrection.mockResolvedValue(undefined);
    renderWithProviders(<ResidentDataRightsScreen />);
    await waitFor(() => expect(screen.getByText("Correction · Open · Overdue")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("Full name"), "Rehan");
    fireEvent.changeText(screen.getByPlaceholderText("Phone"), "9876543210");
    fireEvent.changeText(screen.getByPlaceholderText("Tower / wing"), "A");
    fireEvent.changeText(screen.getByPlaceholderText("Flat"), "101");
    fireEvent.press(screen.getByText("Submit request"));
    await waitFor(() => expect(screen.getByText("Correction: Open")).toBeTruthy());
    fireEvent.press(screen.getByText("Apply my correction now"));
    await waitFor(() => expect(screen.getByText("Correction applied.")).toBeTruthy());
    fireEvent.press(screen.getByText("Access"));
    rightsApi.createDataRightsRequest.mockRejectedValue(new Error("Unable to submit request."));
    fireEvent.press(screen.getByText("Submit request"));
    await waitFor(() => expect(screen.getByText("Unable to submit request.")).toBeTruthy());
  });

  it("shows COD and overdue dialogs on the inbox", async () => {
    const overdue = jest.requireMock("@/features/package-inbox/services/overdueCollectionReminder");
    packageApi.getResidentPackages.mockResolvedValue([
      hubPackage({
        status: "Received",
        isCod: true,
        codApprovalStatus: "Pending",
        courierAwb: "AWB9",
      }),
    ]);
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(screen.getByText("Approve cash on delivery?")).toBeTruthy());
    fireEvent.press(screen.getByText("Decide later"));
    overdue.loadDueOverdueReminderIds.mockResolvedValue(new Set(["pkg-1"]));
    packageApi.getResidentPackages.mockResolvedValue([hubPackage({ status: "Shelved", courierAwb: "AWB9" })]);
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(screen.getByText("Packages waiting for collection")).toBeTruthy());
  });

  it("shows a stored return and detail fallbacks", async () => {
    packageApi.getResidentPackageDetail.mockRejectedValue(new Error("detail failed"));
    renderWithProviders(
      <ResidentPackageDetailScreen
        {...(navProps({
          route: {
            params: {
              pkg: hubPackage({
                status: "Delivered",
                deliveredAt: new Date().toISOString(),
                returnReason: "DamagedInside",
                returnNote: "Box torn",
                returnStatus: "ReturnRequested",
                returnPhotos: [{ id: "ph1" }],
                returnRequestedAt: "2026-12-20T10:00:00Z",
                deliveryScheduleHistory: [
                  {
                    id: "h1",
                    action: "Booked",
                    label: "6-8pm",
                    isCurrent: true,
                    createdAtUtc: "2026-12-20T10:00:00Z",
                  },
                ],
              }),
            },
          },
        }) as never)}
      />,
    );
    await waitFor(() => expect(screen.getByText("Your return request")).toBeTruthy());
    expect(screen.getByText("Box torn")).toBeTruthy();
  });

  it("opens inbox packages, retries errors, and redirects a missing session", async () => {
    packageApi.getResidentPackages.mockResolvedValue([
      hubPackage({ courierAwb: "AWB9", status: "Shelved", recipientName: "Rehan Khan" }),
    ]);
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(screen.getByText("AWB AWB9")).toBeTruthy());
    fireEvent.press(screen.getByText("AWB AWB9"));
    expect(mockNavigate).toHaveBeenCalledWith("PackageDetail", expect.objectContaining({ pkg: expect.any(Object) }));
    fireEvent.press(screen.getByLabelText(/Notifications/));

    packageApi.getResidentPackages.mockRejectedValue(new Error("Unable to load packages. Try again."));
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(screen.getByText("Tap to try again")).toBeTruthy());
    packageApi.getResidentPackages.mockResolvedValue([]);
    fireEvent.press(screen.getByText("Tap to try again"));
    await waitFor(() => expect(screen.getByText("No shelved packages yet")).toBeTruthy());

    sessionApi.getResidentSession.mockResolvedValue(null);
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
  });

  it("retries failed package photos and opens collector or return actions", async () => {
    packageApi.getResidentPackageDetail.mockResolvedValue(
      hubPackage({
        status: "Shelved",
        hasArrivalPhoto: true,
        isDamaged: true,
        damageNote: "Cracked",
      }),
    );
    packageApi.refreshArrivalPhotoUrl.mockResolvedValue("https://example.test/a2.jpg");
    packageApi.refreshDamagePhotoUrl.mockRejectedValue(new Error("no photo"));
    renderWithProviders(
      <ResidentPackageDetailScreen {...(navProps({ route: { params: { pkg: hubPackage() } } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText("Damaged on arrival")).toBeTruthy());
    expect(screen.getAllByText("Retry photo").length).toBeGreaterThan(0);
    fireEvent.press(screen.getAllByText("Retry photo")[0]);
    await waitFor(() => expect(packageApi.refreshArrivalPhotoUrl).toHaveBeenCalled());
    fireEvent.press(screen.getByText("Authorize someone to collect"));
    expect(mockNavigate).toHaveBeenCalledWith("AuthorizeCollector", expect.any(Object));
    fireEvent.press(screen.getByText("Schedule door delivery"));
    expect(mockNavigate).toHaveBeenCalledWith("DeliveryPreference", expect.any(Object));

    sessionApi.getResidentSession.mockResolvedValue(null);
    packageApi.getResidentPackageDetail.mockResolvedValue(
      hubPackage({ status: "Delivered", deliveredAt: new Date().toISOString() }),
    );
    renderWithProviders(
      <ResidentPackageDetailScreen
        {...(navProps({
          route: { params: { pkg: hubPackage({ status: "Delivered", deliveredAt: new Date().toISOString() }) } },
        }) as never)}
      />,
    );
    await waitFor(() => expect(screen.getByText("Request return")).toBeTruthy());
    fireEvent.press(screen.getByText("Request return"));
    expect(mockNavigate).toHaveBeenCalledWith("ReturnRequest", expect.any(Object));
  });

  it("signs out from hub settings and loads cached hub counts", async () => {
    const cache = jest.requireMock("@/features/package-inbox/services/residentPackageCache");
    cache.getCachedResidentPackages.mockReturnValue([hubPackage({ status: "Shelved" })]);
    cache.isResidentPackagesCacheFresh.mockReturnValue(true);
    jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => {
      buttons?.find((b) => b.text === "Sign out")?.onPress?.();
    });
    renderWithProviders(<ResidentHubHomeScreen />);
    await waitFor(() => expect(screen.getByText("My packages")).toBeTruthy(), { timeout: 10000 });
    fireEvent.press(screen.getByLabelText("Settings"));
    await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
  });

  it("validates a partial custom history range and a missing history session", async () => {
    renderWithProviders(<ResidentHistoryScreen />);
    await waitFor(() => expect(screen.getByText("Delivery History")).toBeTruthy());
    fireEvent.press(screen.getByText("Pick from date"));
    fireEvent.press(screen.getByText("Mock date picker"));
    fireEvent.press(screen.getByText("Search"));
    await waitFor(() => expect(screen.getByText("Pick both From and To dates.")).toBeTruthy());
    fireEvent.press(screen.getByText("Last Month"));
    await waitFor(() => expect(packageApi.getResidentHistory).toHaveBeenCalled());

    sessionApi.getResidentSession.mockResolvedValue(null);
    renderWithProviders(<ResidentHistoryScreen />);
    await waitFor(() =>
      expect(screen.getByText("Your session has expired. Please sign in again.")).toBeTruthy(),
    );
  });

  it("covers consent save errors, data-rights session loss, and overlay save failures", async () => {
    sessionApi.getResidentSession.mockResolvedValue(null);
    renderWithProviders(<ResidentConsentSettingsScreen />);
    await waitFor(() => expect(screen.getByText("Please sign in again.")).toBeTruthy());

    sessionApi.getResidentSession.mockResolvedValue(residentSession);
    consentApi.saveResidentConsent.mockRejectedValue(new Error("Unable to save consent."));
    renderWithProviders(<ResidentConsentSettingsScreen />);
    await waitFor(() => expect(screen.getByText("Core service")).toBeTruthy());
    fireEvent(screen.getAllByRole("switch")[1], "valueChange", true);
    await waitFor(() => expect(consentApi.saveResidentConsent).toHaveBeenCalled());

    sessionApi.getResidentSession.mockResolvedValue(null);
    renderWithProviders(<ResidentDataRightsScreen />);
    await waitFor(() => expect(mockDispatch).toHaveBeenCalled());

    sessionApi.getResidentSession.mockResolvedValue(residentSession);
    rightsApi.listMyDataRightsRequests.mockRejectedValue(new Error("Unable to load data rights."));
    renderWithProviders(<ResidentDataRightsScreen />);
    await waitFor(() => expect(screen.getByText("Unable to load data rights.")).toBeTruthy());

    consentApi.fetchResidentConsentStatus.mockResolvedValue({
      consentRequired: true,
      lastAction: "Grant",
      marketingAccepted: false,
      analyticsAccepted: false,
      coreServiceAccepted: false,
    });
    consentApi.saveResidentConsent.mockRejectedValue(new Error("Could not save consent."));
    renderWithProviders(<ConsentGateOverlay residentId="res-1" onAccepted={jest.fn()} />);
    await waitFor(() => expect(screen.getByText("Core service consent required")).toBeTruthy());
    fireEvent.press(screen.getByText(/I accept the required mailroom/));
    fireEvent.press(screen.getByText("Accept and continue"));
    await waitFor(() => expect(screen.getByText("Could not save consent.")).toBeTruthy());
    fireEvent.press(screen.getByText("Manage consents in settings"));
    fireEvent.press(screen.getByText("Contact support"));
  });

  it("refreshes cached inbox rows and retries a stale refresh error", async () => {
    const cache = jest.requireMock("@/features/package-inbox/services/residentPackageCache");
    cache.getCachedResidentPackages.mockReturnValue([
      hubPackage({ status: "Shelved", courierAwb: "AWB9" }),
    ]);
    cache.isResidentPackagesCacheFresh.mockReturnValue(true);
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(screen.getByText("AWB AWB9")).toBeTruthy());
    fireEvent.press(screen.getByLabelText(/Notifications/));

    cache.getCachedResidentPackages.mockReturnValue(null);
    cache.isResidentPackagesCacheFresh.mockReturnValue(false);
    packageApi.getResidentPackages.mockResolvedValue([
      hubPackage({ status: "Shelved", courierAwb: "AWB9" }),
    ]);
    renderWithProviders(<ResidentHomeScreen />);
    await waitFor(() => expect(screen.getByText("AWB AWB9")).toBeTruthy());
    packageApi.getResidentPackages.mockRejectedValue(new Error("Unable to load packages. Try again."));
    fireEvent.press(screen.getByLabelText("Notifications, 1 packages awaiting you"));
    await waitFor(() => expect(screen.getByText("Couldn’t refresh packages. Tap to retry.")).toBeTruthy());
    packageApi.getResidentPackages.mockResolvedValue([
      hubPackage({ status: "Shelved", courierAwb: "AWB9" }),
    ]);
    fireEvent.press(screen.getByText("Couldn’t refresh packages. Tap to retry."));
    await waitFor(() => expect(packageApi.getResidentPackages.mock.calls.length).toBeGreaterThan(2));
  });

  it("marks arrival and damage photos failed after image errors", async () => {
    packageApi.getResidentPackageDetail.mockResolvedValue(
      hubPackage({
        status: "Shelved",
        hasArrivalPhoto: true,
        arrivalPhotoUrl: "https://example.test/a.jpg",
        isDamaged: true,
        damagePhotoUrl: "https://example.test/d.jpg",
        damageNote: "Cracked",
      }),
    );
    const { UNSAFE_getAllByType } = renderWithProviders(
      <ResidentPackageDetailScreen {...(navProps({ route: { params: { pkg: hubPackage() } } }) as never)} />,
    );
    await waitFor(() => expect(screen.getByText("Arrival photo")).toBeTruthy());
    const images = UNSAFE_getAllByType(require("react-native").Image);
    fireEvent(images[0], "error");
    fireEvent(images[1], "error");
    await waitFor(() => expect(screen.getAllByText("Retry photo").length).toBeGreaterThan(0));
  });

  it("requires erasure confirmation and reports apply errors", async () => {
    rightsApi.createDataRightsRequest.mockResolvedValue({ requestType: "Erasure", status: "Open" });
    rightsApi.applyMyCorrection.mockRejectedValue(new Error("Unable to apply correction."));
    rightsApi.listMyDataRightsRequests.mockResolvedValue([
      {
        id: "dr2",
        requestType: "Correction",
        status: "Open",
        receivedAtUtc: "2026-12-20T10:00:00Z",
        acknowledgeDueAtUtc: "2026-12-22T10:00:00Z",
        acknowledgeTarget: "2 business days",
        dueByUtc: "2027-01-20T10:00:00Z",
        fulfilTarget: "30 calendar days",
      },
    ]);
    renderWithProviders(<ResidentDataRightsScreen />);
    await waitFor(() => expect(screen.getByText("Apply my correction now")).toBeTruthy());
    fireEvent.press(screen.getByText("Apply my correction now"));
    await waitFor(() => expect(screen.getByText("Unable to apply correction.")).toBeTruthy());
    fireEvent.press(screen.getByText("Erasure"));
    fireEvent.press(screen.getByText("Submit request"));
    expect(screen.getByText("Confirm that you want SPH to erase your personal data.")).toBeTruthy();
    fireEvent(screen.getByRole("switch"), "valueChange", true);
    fireEvent.press(screen.getByText("Submit request"));
    await waitFor(() => expect(rightsApi.createDataRightsRequest).toHaveBeenCalled());
  });
});
