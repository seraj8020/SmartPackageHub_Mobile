import "@/test/nativeMocks";
import { fireEvent, screen } from "@testing-library/react-native";
import { RequestReturnPanel } from "@/features/package-returns/components/RequestReturnPanel";
import { ReturnRequestedConfirm } from "@/features/package-returns/components/ReturnRequestedConfirm";
import { renderWithProviders, wrapProviders } from "@/test/testUtils";

describe("return components", () => {
  it("renders compact and detail request panels", () => {
    const onRequest = jest.fn();
    const { rerender } = renderWithProviders(
      <RequestReturnPanel
        compact
        eligibility={{ canRequest: true, alreadyRequested: false, message: "Eligible" }}
        onRequest={onRequest}
      />,
    );
    fireEvent.press(screen.getByText("Request return"));
    expect(onRequest).toHaveBeenCalled();

    rerender(
      wrapProviders(
        <RequestReturnPanel
          eligibility={{ canRequest: false, alreadyRequested: true, message: "Already requested" }}
          error="Nope"
          submitted
          onRequest={onRequest}
        />,
      ),
    );
    expect(screen.getByText("Already requested")).toBeTruthy();
    expect(screen.getByText("Nope")).toBeTruthy();
    expect(screen.getByText(/Return request received/)).toBeTruthy();
  });

  it("shows confirmation details, photos, and a warning", () => {
    const onBack = jest.fn();
    renderWithProviders(
      <ReturnRequestedConfirm
        onBack={onBack}
        packageLabel="PKG001"
        reasonLabel="Damaged inside"
        note="Box torn"
        photoUris={["file://a.jpg"]}
        photoUploadError="Some photos could not be uploaded."
      />,
    );
    expect(screen.getAllByText("Return requested").length).toBeGreaterThan(0);
    expect(screen.getByText("PKG001")).toBeTruthy();
    expect(screen.getByText("Damaged inside")).toBeTruthy();
    expect(screen.getByText("Some photos could not be uploaded.")).toBeTruthy();
    fireEvent.press(screen.getByText("Back to history"));
    expect(onBack).toHaveBeenCalled();
  });
});
