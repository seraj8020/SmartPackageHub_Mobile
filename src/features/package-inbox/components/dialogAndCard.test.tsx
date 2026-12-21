import "@/test/nativeMocks";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { InboxPackageCard } from "@/features/package-inbox/components/InboxPackageCard";
import { CodApprovalDialog } from "@/features/package-inbox/components/CodApprovalDialog";
import { OverdueCollectionDialog } from "@/features/package-inbox/components/OverdueCollectionDialog";
import { ArrivalPhotoThumb } from "@/features/package-inbox/components/ArrivalPhotoThumb";
import { hubPackage, renderWithProviders, stubFetch, wrapProviders } from "@/test/testUtils";

jest.mock("@/features/package-intake/services/intakeApi", () => ({
  approveCod: jest.fn(),
  rejectCod: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/arrivalPhotoHeaders", () => ({
  ensureArrivalPhotoHeaders: jest.fn(async () => ({ Authorization: "Bearer t" })),
  getArrivalPhotoHeadersSync: jest.fn(() => ({ Authorization: "Bearer t" })),
  residentArrivalThumbUrl: jest.fn(() => null),
  staffArrivalThumbUrl: jest.fn(() => null),
}));

const { approveCod, rejectCod } = jest.requireMock("@/features/package-intake/services/intakeApi");

jest.setTimeout(15000);

describe("inbox cards and dialogs", () => {
  beforeEach(() => {
    stubFetch();
    approveCod.mockReset();
    rejectCod.mockReset();
  });

  it("renders a shelved package card with delivery and COD chips", () => {
    const onPress = jest.fn();
    renderWithProviders(
      <InboxPackageCard
        pkg={hubPackage({
          courierAwb: "AWB1",
          isCod: true,
          codAmount: 250,
          isDamaged: true,
          authorizedCollectorName: "Asha",
          preferredDeliveryMethod: "DoorDelivery",
          deliverySlotLabel: "6-8pm",
          deliverySlotStatus: "booked",
          lengthCm: 10,
          widthCm: 8,
          heightCm: 4,
        })}
        residentId="res-1"
        onPress={onPress}
      />,
    );
    expect(screen.getByText("AWB AWB1")).toBeTruthy();
    expect(screen.getByText("Shelved")).toBeTruthy();
    expect(screen.getByText("Damaged")).toBeTruthy();
    expect(screen.getByText("Collector: Asha")).toBeTruthy();
    expect(screen.getByText(/COD/)).toBeTruthy();
    fireEvent.press(screen.getByText("AWB AWB1"));
    expect(onPress).toHaveBeenCalled();
  });

  it("shows dispatched and book-delivery states", () => {
    renderWithProviders(
      <InboxPackageCard
        pkg={hubPackage({ status: "Dispatched", tracking: "TRK9" })}
        residentId="res-1"
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText("Out for delivery")).toBeTruthy();
    expect(screen.getByText("Book delivery")).toBeTruthy();
  });

  it("shows counter pickup and default door chips", () => {
    const { rerender } = renderWithProviders(
      <InboxPackageCard
        pkg={hubPackage({ preferredDeliveryMethod: "CounterPickup" })}
        residentId="res-1"
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText("Counter pickup")).toBeTruthy();
    rerender(
      wrapProviders(
        <InboxPackageCard
          pkg={hubPackage({ deliverySlotLabel: "10-12", deliverySlotStatus: "default" })}
          residentId="res-1"
          onPress={jest.fn()}
        />,
      ),
    );
    expect(screen.getByText(/Default door/)).toBeTruthy();
  });

  it("approves and rejects COD, and can dismiss", async () => {
    approveCod.mockResolvedValue(undefined);
    rejectCod.mockRejectedValue(new Error("Could not reject"));
    const onResolved = jest.fn();
    const onDismiss = jest.fn();
    renderWithProviders(
      <CodApprovalDialog
        pkg={hubPackage({ isCod: true, codAmount: 99, pkgNumber: "PKG9" })}
        onResolved={onResolved}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByText("Approve cash on delivery?")).toBeTruthy();
    fireEvent.press(screen.getByText("Approve"));
    await waitFor(() => expect(approveCod).toHaveBeenCalled());
    await waitFor(() => expect(onResolved).toHaveBeenCalled());

    const second = renderWithProviders(
      <CodApprovalDialog
        pkg={hubPackage({ isCod: true })}
        onResolved={jest.fn()}
        onDismiss={onDismiss}
      />,
    );
    fireEvent.press(second.getByText("Reject"));
    await waitFor(() => expect(second.getByText("Could not reject")).toBeTruthy());
    fireEvent.press(second.getByText("Decide later"));
    expect(onDismiss).toHaveBeenCalled();
  });

  it("lists overdue packages and closes", () => {
    const onDismiss = jest.fn();
    renderWithProviders(
      <OverdueCollectionDialog
        packages={[hubPackage(), hubPackage({ id: "pkg-2", pkgNumber: undefined })]}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByText("Packages waiting for collection")).toBeTruthy();
    fireEvent.press(screen.getByText("Close"));
    expect(onDismiss).toHaveBeenCalled();
  });

  it("renders an arrival photo placeholder", () => {
    renderWithProviders(<ArrivalPhotoThumb pkg={hubPackage({ hasArrivalPhoto: false })} />);
    expect(screen.toJSON()).toBeTruthy();
  });

  it("loads arrival photo headers when none are cached", async () => {
    const headers = jest.requireMock("@/features/package-inbox/services/arrivalPhotoHeaders");
    headers.getArrivalPhotoHeadersSync.mockReturnValue(null);
    headers.staffArrivalThumbUrl.mockReturnValue("https://example.test/thumb.jpg");
    headers.ensureArrivalPhotoHeaders.mockResolvedValue({ Authorization: "Bearer t" });
    renderWithProviders(
      <ArrivalPhotoThumb pkg={hubPackage({ hasArrivalPhoto: true, arrivalPhotoUrl: "https://example.test/thumb.jpg" })} />,
    );
    await waitFor(() => expect(headers.ensureArrivalPhotoHeaders).toHaveBeenCalled());
  });

  it("renders an arrival photo and can fail over", async () => {
    const headers = jest.requireMock("@/features/package-inbox/services/arrivalPhotoHeaders");
    headers.staffArrivalThumbUrl.mockReturnValue("https://example.test/thumb.jpg");
    const { UNSAFE_getByType } = renderWithProviders(
      <ArrivalPhotoThumb pkg={hubPackage({ hasArrivalPhoto: true, arrivalPhotoUrl: "https://example.test/thumb.jpg" })} />,
    );
    await waitFor(() => expect(UNSAFE_getByType(require("react-native").Image)).toBeTruthy());
    fireEvent(UNSAFE_getByType(require("react-native").Image), "error");
  });

  it("shows remaining COD and tracking card variants", () => {
    renderWithProviders(
      <InboxPackageCard
        pkg={hubPackage({
          courierAwb: undefined,
          tracking: "TRK22",
          preferredDeliveryMethod: "DoorDelivery",
          deliverySlotLabel: "4-6pm",
          deliverySlotStatus: "default",
          isCod: true,
        })}
        residentId="res-1"
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText("Tracking TRK22")).toBeTruthy();
    expect(screen.getByText(/Door delivery · default/)).toBeTruthy();
    renderWithProviders(
      <InboxPackageCard
        pkg={hubPackage({ deliverySlotLabel: "4-6pm", deliverySlotStatus: "booked" })}
        residentId="res-1"
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText("Door 4-6pm")).toBeTruthy();
  });
});
