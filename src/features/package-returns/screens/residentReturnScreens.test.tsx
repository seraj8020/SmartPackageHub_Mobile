import "@/test/nativeMocks";
import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { ResidentReturnRequestScreen } from "@/features/package-returns/screens/ResidentReturnRequestScreen";
import { ResidentReturnRequestedScreen } from "@/features/package-returns/screens/ResidentReturnRequestedScreen";
import { navProps, renderWithProviders, residentSession, stubFetch } from "@/test/testUtils";

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getResidentSession: jest.fn(),
}));

jest.mock("@/features/package-returns/services/returnRequestDraftStorage", () => ({
  getReturnRequestDraft: jest.fn(async () => null),
  saveReturnRequestDraft: jest.fn(async () => undefined),
  clearReturnRequestDraft: jest.fn(async () => undefined),
}));

jest.mock("@/features/package-returns/services/packageReturnApi", () => ({
  requestPackageReturn: jest.fn(),
  uploadReturnPhoto: jest.fn(),
}));

jest.mock("@/features/delivery-slots/services/deliverySlotApi", () => ({
  getDeliverySlotAvailability: jest.fn(async () => ({ date: "2026-12-27", windows: [] })),
}));

jest.mock("@/shared/utils/compressImageForUpload", () => ({
  deleteTemporaryUploadFile: jest.fn(async () => undefined),
  prepareReturnPhotoForUpload: jest.fn(async (uri: string) => ({ uri, isTemporaryUploadFile: false })),
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");
const returnApi = jest.requireMock("@/features/package-returns/services/packageReturnApi");
const draftApi = jest.requireMock("@/features/package-returns/services/returnRequestDraftStorage");
const compress = jest.requireMock("@/shared/utils/compressImageForUpload");

describe("resident return screens", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    sessionApi.getResidentSession.mockResolvedValue(residentSession);
    draftApi.getReturnRequestDraft.mockResolvedValue(null);
    compress.prepareReturnPhotoForUpload.mockImplementation(async (uri: string) => ({
      uri,
      isTemporaryUploadFile: false,
    }));
  });

  it("submits a return with optional note and photos", async () => {
    returnApi.requestPackageReturn.mockResolvedValue({ id: "ret-1" });
    const props = navProps({
      route: { params: { packageId: "pkg-1", packageLabel: "PKG001" } },
    });
    renderWithProviders(<ResidentReturnRequestScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("Note (optional)")).toBeTruthy());
    expect(screen.queryByText("Why are you returning?")).toBeNull();
    expect(screen.queryByText("Damaged inside")).toBeNull();
    expect(screen.queryByText("Other")).toBeNull();
    fireEvent.press(screen.getByText("Submit return request"));
    await waitFor(() =>
      expect(returnApi.requestPackageReturn).toHaveBeenCalledWith(
        "pkg-1",
        residentSession.residentId,
        "DamagedInside",
        undefined,
      ),
    );
    await waitFor(() => expect(props.navigation.replace).toHaveBeenCalled());
    expect(props.navigation.replace).toHaveBeenCalledWith(
      "ReturnRequested",
      expect.not.objectContaining({ reasonLabel: expect.anything() }),
    );
  });

  it("handles submit errors and note entry", async () => {
    returnApi.requestPackageReturn.mockRejectedValue(new Error("Unable to request return."));
    const props = navProps({
      route: { params: { packageId: "pkg-1", packageLabel: "PKG001" } },
    });
    renderWithProviders(<ResidentReturnRequestScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("Note (optional)")).toBeTruthy());
    fireEvent.changeText(screen.getByLabelText("Return note, optional"), "Changed my mind");
    fireEvent.press(screen.getByText("Submit return request"));
    await waitFor(() => expect(screen.getByText("Unable to request return.")).toBeTruthy());
  });

  it("renders confirmation", () => {
    const props = navProps({
      route: {
        params: {
          packageLabel: "PKG001",
          note: "Box torn",
        },
      },
    });
    renderWithProviders(<ResidentReturnRequestedScreen {...(props as never)} />);
    expect(screen.getByText("Request received")).toBeTruthy();
    expect(screen.queryByText("Return reason")).toBeNull();
    expect(screen.getByText("Box torn")).toBeTruthy();
    fireEvent.press(screen.getByText("Back to history"));
    expect(props.navigation.navigate).toHaveBeenCalledWith("History");
  });

  it("restores a draft, adds photos, and views them", async () => {
    draftApi.getReturnRequestDraft.mockResolvedValue({
      packageId: "pkg-1",
      packageLabel: "PKG001",
      note: "Box torn",
      photos: [
        { uri: "file://one.jpg", sortOrder: 0 },
        { uri: "file://two.jpg", sortOrder: 1 },
      ],
    });
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://three.jpg", fileName: "three.jpg" }],
    });
    (Alert.alert as jest.Mock).mockImplementation((_t, _m, buttons) => {
      buttons?.[1]?.onPress?.();
    });
    const props = navProps({
      route: { params: { packageId: "pkg-1", packageLabel: "PKG001" } },
    });
    renderWithProviders(<ResidentReturnRequestScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByDisplayValue("Box torn")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Add return photo"));
    await waitFor(() => expect(screen.getByLabelText("View photo 3 full screen")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("View photo 1 full screen"));
    expect(screen.getByLabelText("Expanded return photo 1. Pinch to zoom.")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Next photo"));
    fireEvent.press(screen.getByLabelText("Previous photo"));
    fireEvent.press(screen.getAllByLabelText("Close expanded photo")[0]);
    fireEvent.press(screen.getByLabelText("Remove photo 1"));
    await waitFor(() => expect(screen.queryByLabelText("View photo 3 full screen")).toBeNull());
  });

  it("reports camera permission, upload failures, and session expiry", async () => {
    (Alert.alert as jest.Mock).mockImplementation((_t, _m, buttons) => {
      buttons?.[0]?.onPress?.();
    });
    (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      granted: false,
      canAskAgain: true,
    });
    const props = navProps({
      route: { params: { packageId: "pkg-1", packageLabel: "PKG001" } },
    });
    const { unmount } = renderWithProviders(<ResidentReturnRequestScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("Note (optional)")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Add return photo"));
    await waitFor(() =>
      expect(screen.getByText("Camera permission is needed to add a return photo.")).toBeTruthy(),
    );
    unmount();

    (ImagePicker.launchCameraAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://cam.jpg" }],
    });
    (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: true,
      canAskAgain: true,
    });
    returnApi.requestPackageReturn.mockResolvedValue({ id: "ret-1" });
    returnApi.uploadReturnPhoto.mockRejectedValue(new Error("Upload failed"));
    renderWithProviders(<ResidentReturnRequestScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("Note (optional)")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Add return photo"));
    await waitFor(() => expect(screen.getByLabelText("View photo 1 full screen")).toBeTruthy());
    fireEvent.press(screen.getByText("Submit return request"));
    await waitFor(() => expect(screen.getByText("Retry photo upload")).toBeTruthy());
    returnApi.uploadReturnPhoto.mockResolvedValue(undefined);
    fireEvent.press(screen.getByText("Retry photo upload"));
    await waitFor(() => expect(props.navigation.replace).toHaveBeenCalled());
  });

  it("recovers a pending picker result and a missing session", async () => {
    (ImagePicker.getPendingResultAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: "file://pending.jpg" }],
    });
    compress.prepareReturnPhotoForUpload.mockRejectedValueOnce(new Error("Could not prepare the selected photo."));
    const props = navProps({
      route: { params: { packageId: "pkg-1", packageLabel: "PKG001" } },
    });
    const { unmount } = renderWithProviders(<ResidentReturnRequestScreen {...(props as never)} />);
    await waitFor(() =>
      expect(screen.getByText("Could not prepare the selected photo.")).toBeTruthy(),
    );
    unmount();

    sessionApi.getResidentSession.mockResolvedValue(null);
    renderWithProviders(<ResidentReturnRequestScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("Note (optional)")).toBeTruthy());
    fireEvent.press(screen.getByText("Submit return request"));
    await waitFor(() =>
      expect(screen.getByText("Your session has expired. Please sign in again.")).toBeTruthy(),
    );
  });

  it("shows photo errors from the picker and library permission denial", async () => {
    (Alert.alert as jest.Mock).mockImplementation((_t, _m, buttons) => {
      buttons?.[1]?.onPress?.();
    });
    (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: false,
      canAskAgain: false,
    });
    const props = navProps({
      route: { params: { packageId: "pkg-1", packageLabel: "PKG001" } },
    });
    renderWithProviders(<ResidentReturnRequestScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("Note (optional)")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Add return photo"));
    await waitFor(() =>
      expect(
        screen.getByText(
          "Enable photo library permission for Smart Package Hub in your device settings, then try again.",
        ),
      ).toBeTruthy(),
    );
  });

  it("handles library picker failures", async () => {
    (Alert.alert as jest.Mock).mockImplementation((_t, _m, buttons) => {
      buttons?.[1]?.onPress?.();
    });
    (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: true,
      canAskAgain: true,
    });
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockRejectedValue(new Error("picker down"));
    const props = navProps({
      route: { params: { packageId: "pkg-1", packageLabel: "PKG001" } },
    });
    renderWithProviders(<ResidentReturnRequestScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("Note (optional)")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Add return photo"));
    await waitFor(() =>
      expect(screen.getByText("Could not open your photo library. Please try again.")).toBeTruthy(),
    );
  });

  it("lets resident choose a preferred pickup time window and shows it on confirmation", async () => {
    returnApi.requestPackageReturn.mockResolvedValue({ id: "ret-2" });
    const props = navProps({
      route: { params: { packageId: "pkg-2", packageLabel: "PKG002" } },
    });
    renderWithProviders(<ResidentReturnRequestScreen {...(props as never)} />);
    await waitFor(() => expect(screen.getByText("Preferred pickup time (optional)")).toBeTruthy());

    fireEvent.press(screen.getByText("Tomorrow"));
    fireEvent.press(screen.getByLabelText("Pickup window Tomorrow 9 AM – 12 PM"));
    fireEvent.press(screen.getByText("Submit return request"));

    await waitFor(() =>
      expect(returnApi.requestPackageReturn).toHaveBeenCalledWith(
        "pkg-2",
        residentSession.residentId,
        "DamagedInside",
        undefined,
        expect.objectContaining({
          label: expect.stringContaining("9 AM - 12 PM"),
        }),
      ),
    );
    await waitFor(() =>
      expect(props.navigation.replace).toHaveBeenCalledWith(
        "ReturnRequested",
        expect.objectContaining({
          packageLabel: "PKG002",
          pickupWindowLabel: expect.stringContaining("9 AM – 12 PM"),
        }),
      ),
    );

    const confirmProps = navProps({
      route: {
        params: {
          packageLabel: "PKG002",
          pickupWindowLabel: "Tomorrow · 9 AM – 12 PM",
        },
      },
    });
    renderWithProviders(<ResidentReturnRequestedScreen {...(confirmProps as never)} />);
    expect(screen.getByText("Pickup time")).toBeTruthy();
    expect(screen.getByText("Tomorrow · 9 AM – 12 PM")).toBeTruthy();
  });
});

