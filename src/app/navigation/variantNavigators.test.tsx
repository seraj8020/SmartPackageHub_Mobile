import "@/test/nativeMocks";
import { screen, waitFor } from "@testing-library/react-native";
import { RootNavigator as ResidentRootNavigator } from "@/app/navigation/ResidentRootNavigator";
import { RootNavigator as StaffRootNavigator } from "@/app/navigation/StaffRootNavigator";
import { renderWithProviders, stubFetch } from "@/test/testUtils";

jest.mock("@/app/navigation/resolveInitialRoute", () => ({
  resolveInitialRoute: jest.fn(async () => "Launch"),
}));

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getResidentSession: jest.fn(async () => null),
  getStaffSession: jest.fn(async () => null),
  clearResidentSession: jest.fn(async () => undefined),
  clearStaffSession: jest.fn(async () => undefined),
}));

jest.mock("@/features/package-returns/services/returnRequestDraftStorage", () => ({
  getReturnRequestDraft: jest.fn(async () => null),
  saveReturnRequestDraft: jest.fn(async () => undefined),
  clearReturnRequestDraft: jest.fn(async () => undefined),
}));

describe("variant root navigators", () => {
  beforeEach(() => {
    stubFetch();
  });

  it("opens the resident launch screen without staff login", async () => {
    renderWithProviders(<ResidentRootNavigator />);
    await waitFor(() => expect(screen.getByText("Resident login")).toBeTruthy());
    expect(screen.queryByText("Staff login")).toBeNull();
  });

  it("opens the staff launch screen without resident login", async () => {
    renderWithProviders(<StaffRootNavigator />);
    await waitFor(() => expect(screen.getByText("Staff login")).toBeTruthy());
    expect(screen.queryByText("Resident login")).toBeNull();
  });
});
