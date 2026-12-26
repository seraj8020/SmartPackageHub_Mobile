import "@/test/nativeMocks";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { IntakeCameraPanel } from "@/features/package-intake/components/IntakeCameraPanel";
import { QuickIntakePanel } from "@/features/package-intake/components/QuickIntakePanel";
import { OfflineQueueBanner } from "@/features/package-intake/components/OfflineQueueBanner";
import { IntakeReceiptCard } from "@/features/package-intake/components/IntakeReceiptCard";
import { ShelfAssignmentForm } from "@/features/package-intake/components/ShelfAssignmentForm";
import { PackageDetailsPanel } from "@/features/package-intake/components/PackageDetailsPanel";
import { IntakeLabelFields } from "@/features/package-intake/components/IntakeLabelFields";
import { ReceivedIntakeCard } from "@/features/package-intake/components/ReceivedIntakeCard";
import { ResidentMatchList } from "@/features/package-intake/components/ResidentMatchList";
import { ResidentSearchField } from "@/features/package-intake/components/ResidentSearchField";
import { renderWithProviders, stubFetch, wrapProviders } from "@/test/testUtils";

jest.mock("@/features/package-intake/services/intakeQueueSync", () => ({
  subscribeIntakeQueue: (cb: (n: number) => void) => {
    cb(2);
    return jest.fn();
  },
  flushIntakeQueue: jest.fn(async () => ({ lastError: null })),
}));

jest.mock("@/features/package-intake/services/intakeQueueDb", () => ({
  getLatestIntakeQueueError: jest.fn(async () => "sync failed"),
}));

const receipt = {
  pkgNumber: "PKG001",
  shelfCode: "A-1-1",
  pickupOtp: "482363",
  courier: "Amazon",
};

describe("intake components", () => {
  beforeEach(() => stubFetch());

  it("starts the camera and shows a live preview", async () => {
    const onStartCamera = jest.fn();
    const { rerender } = renderWithProviders(
      <IntakeCameraPanel
        cameraRef={{ current: null }}
        cameraOn={false}
        scanningEnabled
        reading={false}
        status="Ready"
        confidence={null}
        photoState={null}
        onBarcodeScanned={jest.fn()}
        onStartCamera={onStartCamera}
      />,
    );
    fireEvent.press(screen.getByText("Open camera"));
    await waitFor(() => expect(onStartCamera).toHaveBeenCalled());
    rerender(
      wrapProviders(
        <IntakeCameraPanel
          cameraRef={{ current: null }}
          cameraOn
          scanningEnabled
          reading
          status="Ready"
          confidence={0.9}
          photoState={null}
          onBarcodeScanned={jest.fn()}
          onStartCamera={onStartCamera}
          frameSize="large"
        />,
      ),
    );
    expect(screen.getByText("Capturing label…")).toBeTruthy();
    rerender(
      wrapProviders(
        <IntakeCameraPanel
          cameraRef={{ current: null }}
          cameraOn={false}
          cameraRestarting
          cameraEpoch={2}
          scanningEnabled
          reading={false}
          status="Restarting"
          confidence={null}
          photoState="Arrival photo captured"
          onBarcodeScanned={jest.fn()}
          onStartCamera={onStartCamera}
        />,
      ),
    );
    expect(screen.getByText("Restarting camera…")).toBeTruthy();
    rerender(
      wrapProviders(
        <IntakeCameraPanel
          cameraRef={{ current: null }}
          cameraOn
          scanningEnabled
          reading={false}
          status="Ready"
          confidence={20}
          photoState="Label captured"
          onBarcodeScanned={jest.fn()}
          onStartCamera={onStartCamera}
        />,
      ),
    );
    expect(screen.getByText("Low OCR confidence — double-check AWB and flat")).toBeTruthy();
    expect(screen.getByText("Label captured")).toBeTruthy();
  });

  it("renders quick intake actions", () => {
    const onSnap = jest.fn();
    renderWithProviders(
      <QuickIntakePanel
        cameraOn
        cameraReady
        parcelPhotoReady={false}
        damaged={false}
        damageNote=""
        staffName="Staff"
        onSnapParcel={onSnap}
        onMarkDamaged={jest.fn()}
        onDamageNoteChange={jest.fn()}
        onStaffNameChange={jest.fn()}
        showStaffName={false}
      />,
    );
    fireEvent.press(screen.getByText("Snap parcel photo"));
    expect(onSnap).toHaveBeenCalled();
  });

  it("shows the offline queue banner", async () => {
    renderWithProviders(<OfflineQueueBanner />);
    await waitFor(() => expect(screen.getByText("2 packages waiting to sync")).toBeTruthy());
    expect(screen.getByText("sync failed")).toBeTruthy();
    fireEvent.press(screen.getByText("Retry"));
  });

  it("renders intake receipts", () => {
    renderWithProviders(
      <IntakeReceiptCard receipt={receipt as never} courierFallback="Amazon" onBack={jest.fn()} />,
    );
    expect(screen.getByText("Intake saved")).toBeTruthy();
    renderWithProviders(
      <ReceivedIntakeCard
        receipt={{ ...receipt, queuedOffline: true } as never}
        courierFallback="Amazon"
        damageState={null}
        photoState={null}
        onScanAnother={jest.fn()}
      />,
    );
    expect(screen.getByText("Queued offline")).toBeTruthy();
  });

  it("renders shelf assignment, details, and label fields", () => {
    renderWithProviders(
      <ShelfAssignmentForm
        shelf="A-1-1"
        row="A"
        suggested="A-1-1"
        storageFilter="ambient"
        rows={["A"]}
        options={[{ code: "A-1-1", row: "A", aisle: "1", isFull: false, isColdStorage: false, remaining: 1 } as never]}
        onStorageFilterChange={jest.fn()}
        onRowChange={jest.fn()}
        onShelfChange={jest.fn()}
      />,
    );
    expect(screen.getByText("Assign hub slot")).toBeTruthy();
    fireEvent.press(screen.getByText("Cold"));
    fireEvent.press(screen.getByText("Ambient"));
    fireEvent.press(screen.getByText("A-1-1"));
  });

  it("shows shelf loading, errors, and occupied slots", () => {
    const onRetry = jest.fn();
    renderWithProviders(
      <ShelfAssignmentForm
        shelf=""
        row="A"
        suggested=""
        storageFilter="ambient"
        rows={["A", "B"]}
        options={[
          { code: "A-1-1", row: "A", aisle: "1", isFull: true, isColdStorage: false, remaining: 0 } as never,
          { code: "A-2-1", row: "A", aisle: "2", isFull: false, isColdStorage: false, remaining: 1 } as never,
        ]}
        loading={false}
        loadError="Unable to load shelves"
        onStorageFilterChange={jest.fn()}
        onRowChange={jest.fn()}
        onShelfChange={jest.fn()}
        onRetryLoad={onRetry}
      />,
    );
    expect(screen.getByText("Unable to load shelves")).toBeTruthy();
    fireEvent.press(screen.getByText("Retry"));
    expect(onRetry).toHaveBeenCalled();

    renderWithProviders(
      <PackageDetailsPanel
        open
        onOpenChange={jest.fn()}
        weight="1"
        length="2"
        width="3"
        height="4"
        category="Parcel"
        isColdStorage={false}
        isCod
        codAmount="10"
        onWeightChange={jest.fn()}
        onLengthChange={jest.fn()}
        onWidthChange={jest.fn()}
        onHeightChange={jest.fn()}
        onCategoryChange={jest.fn()}
        onColdStorageChange={jest.fn()}
        onCodChange={jest.fn()}
        onCodAmountChange={jest.fn()}
      />,
    );
    expect(screen.getByText("Hide package details")).toBeTruthy();

    renderWithProviders(
      <IntakeLabelFields
        courier="Amazon"
        carriers={["Amazon", "Delhivery"]}
        awb="AWB1"
        name="Asha"
        tower="A"
        flat="101"
        onCourierChange={jest.fn()}
        onAwbChange={jest.fn()}
        onNameChange={jest.fn()}
        onTowerChange={jest.fn()}
        onFlatChange={jest.fn()}
      />,
    );
    expect(screen.getByText("Amazon")).toBeTruthy();
  });

  it("lets staff pick an admin-configured courier from the dropdown or enter Other", () => {
    const onCourierChange = jest.fn();
    const onRefreshCarriers = jest.fn();
    renderWithProviders(
      <IntakeLabelFields
        courier=""
        carriers={["Blue Dart Express", "Delhivery", "DTDC", "Other"]}
        onRefreshCarriers={onRefreshCarriers}
        awb="AWB123456"
        name="Asha"
        tower="A"
        flat="101"
        onCourierChange={onCourierChange}
        onAwbChange={jest.fn()}
        onNameChange={jest.fn()}
        onTowerChange={jest.fn()}
        onFlatChange={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByLabelText("Courier"));
    expect(screen.getByText("Blue Dart Express")).toBeTruthy();
    expect(screen.getByText("Delhivery")).toBeTruthy();
    expect(screen.getByText("DTDC")).toBeTruthy();

    fireEvent.press(screen.getByLabelText("Refresh couriers"));
    expect(onRefreshCarriers).toHaveBeenCalled();

    fireEvent.press(screen.getByText("Blue Dart Express"));
    expect(onCourierChange).toHaveBeenCalledWith("Blue Dart Express");

    fireEvent.press(screen.getByLabelText("Courier"));
    fireEvent.press(screen.getByText("Other (enter manually)"));
    fireEvent.changeText(
      screen.getByPlaceholderText("Enter custom courier name"),
      "Shree Maruti",
    );
    expect(onCourierChange).toHaveBeenCalledWith("Shree Maruti");
  });

  it("lets staff pick an admin-configured seller/marketplace from the dropdown or enter Other", () => {
    const onSellerChange = jest.fn();
    const onRefreshSellers = jest.fn();
    renderWithProviders(
      <IntakeLabelFields
        courier="BlueDart"
        sellerName=""
        sellerSuggestions={["Amazon.in", "Flipkart", "Meesho", "Myntra"]}
        onRefreshSellers={onRefreshSellers}
        awb="AWB123456"
        name="Asha"
        tower="A"
        flat="101"
        onCourierChange={jest.fn()}
        onSellerNameChange={onSellerChange}
        onAwbChange={jest.fn()}
        onNameChange={jest.fn()}
        onTowerChange={jest.fn()}
        onFlatChange={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByLabelText("Seller / Marketplace"));
    expect(screen.getByText("Amazon.in")).toBeTruthy();
    expect(screen.getByText("Flipkart")).toBeTruthy();
    expect(screen.getByText("Meesho")).toBeTruthy();
    expect(screen.getByText("Myntra")).toBeTruthy();

    fireEvent.press(screen.getByLabelText("Refresh marketplaces"));
    expect(onRefreshSellers).toHaveBeenCalled();

    fireEvent.press(screen.getByText("Myntra"));
    expect(onSellerChange).toHaveBeenCalledWith("Myntra");

    fireEvent.press(screen.getByLabelText("Seller / Marketplace"));
    fireEvent.press(screen.getByText("Other (enter manually)"));
    fireEvent.changeText(
      screen.getByPlaceholderText("Enter custom seller / marketplace name"),
      "Nykaa",
    );
    expect(onSellerChange).toHaveBeenCalledWith("Nykaa");
  });

  it("lets staff pick an admin-configured category from the dropdown or enter Other", () => {
    const onCategoryChange = jest.fn();
    const onRefreshCategories = jest.fn();
    renderWithProviders(
      <PackageDetailsPanel
        open
        onOpenChange={jest.fn()}
        weight=""
        length=""
        width=""
        height=""
        category=""
        categorySuggestions={["Apparel & Accessories", "Smartphones & Electronics"]}
        onRefreshCategories={onRefreshCategories}
        isColdStorage={false}
        isCod={false}
        codAmount=""
        onWeightChange={jest.fn()}
        onLengthChange={jest.fn()}
        onWidthChange={jest.fn()}
        onHeightChange={jest.fn()}
        onCategoryChange={onCategoryChange}
        onColdStorageChange={jest.fn()}
        onCodChange={jest.fn()}
        onCodAmountChange={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByLabelText("Category"));
    expect(screen.getByText("Apparel & Accessories")).toBeTruthy();
    expect(screen.getByText("Smartphones & Electronics")).toBeTruthy();

    fireEvent.press(screen.getByLabelText("Refresh categories"));
    expect(onRefreshCategories).toHaveBeenCalled();

    fireEvent.press(screen.getByText("Smartphones & Electronics"));
    expect(onCategoryChange).toHaveBeenCalledWith("Smartphones & Electronics");

    fireEvent.press(screen.getByLabelText("Category"));
    fireEvent.press(screen.getByText("Other (enter manually)"));
    fireEvent.changeText(
      screen.getByPlaceholderText("Enter custom category"),
      "Pet Supplies",
    );
    expect(onCategoryChange).toHaveBeenCalledWith("Pet Supplies");
  });

  it("renders resident match and search states", () => {
    const onSelect = jest.fn();
    const { rerender } = renderWithProviders(
      <ResidentMatchList match={{ status: "loading" }} onSelect={onSelect} />,
    );
    expect(screen.getByText("Matching resident…")).toBeTruthy();
    rerender(wrapProviders(<ResidentMatchList match={{ status: "missing" }} onSelect={onSelect} />));
    expect(screen.getByText(/No resident match/)).toBeTruthy();
    rerender(
      wrapProviders(
        <ResidentMatchList
          match={{
            status: "matched",
            resident: { id: "r1", name: "Asha", unit: "A-101", isActive: true },
          }}
          onSelect={onSelect}
        />,
      ),
    );
    expect(screen.getByText("Matched")).toBeTruthy();
    expect(screen.getByText(/Asha/)).toBeTruthy();
    rerender(
      wrapProviders(
        <ResidentMatchList match={{ status: "error", message: "Unable to match resident." }} onSelect={onSelect} />,
      ),
    );
    expect(screen.getByText("Unable to match resident.")).toBeTruthy();
    rerender(
      wrapProviders(
        <ResidentMatchList
          match={{
            status: "ambiguous",
            residents: [{ id: "r1", name: "Asha", unit: "A-101", isActive: true }],
          }}
          onSelect={onSelect}
        />,
      ),
    );
    fireEvent.press(screen.getByText("Asha"));
    expect(onSelect).toHaveBeenCalled();

    renderWithProviders(
      <ResidentSearchField
        query="as"
        searching={false}
        searchHits={[{ id: "r1", name: "Asha", unit: "A-101", isActive: true }]}
        onQueryChange={jest.fn()}
        onSelect={onSelect}
      />,
    );
    fireEvent.press(screen.getByText("A-101"));
    expect(onSelect).toHaveBeenCalled();
  });

  it("covers shelf loading, empty, occupied, and rack switches", () => {
    const onRowChange = jest.fn();
    const onShelfChange = jest.fn();
    renderWithProviders(
      <ShelfAssignmentForm
        shelf=""
        row="A"
        suggested=""
        storageFilter="ambient"
        rows={["A"]}
        options={[]}
        loading
        onStorageFilterChange={jest.fn()}
        onRowChange={onRowChange}
        onShelfChange={onShelfChange}
      />,
    );
    expect(screen.getByText("Loading free slots…")).toBeTruthy();

    renderWithProviders(
      <ShelfAssignmentForm
        shelf=""
        row="A"
        suggested=""
        storageFilter="cold"
        rows={["A"]}
        options={[]}
        onStorageFilterChange={jest.fn()}
        onRowChange={onRowChange}
        onShelfChange={onShelfChange}
      />,
    );
    expect(screen.getByText("No cold slots configured for this society.")).toBeTruthy();

    renderWithProviders(
      <ShelfAssignmentForm
        shelf="A-2-1"
        row="A"
        suggested="A-2-1"
        storageFilter="ambient"
        rows={["A", "B"]}
        options={[
          { code: "A-1-1", row: "A", aisle: "1", isFull: true, isColdStorage: false, remaining: 0 } as never,
          { code: "A-2-1", row: "A", aisle: "2", isFull: false, isColdStorage: false, remaining: 1 } as never,
          { code: "B-1-1", row: "B", aisle: "1", isFull: false, isColdStorage: true, remaining: 2 } as never,
        ]}
        onStorageFilterChange={jest.fn()}
        onRowChange={onRowChange}
        onShelfChange={onShelfChange}
      />,
    );
    fireEvent.press(screen.getByText("Show occupied"));
    fireEvent.press(screen.getByText("Rack 1"));
    fireEvent.press(screen.getByText("Rack 2"));
    fireEvent.press(screen.getByText("Tower/Wing B and Zone B"));
    expect(onRowChange).toHaveBeenCalled();
  });
});
