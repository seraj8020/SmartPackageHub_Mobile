import "@/test/nativeMocks";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { ShelfInventoryScreen } from "@/features/shelf-management/screens/ShelfInventoryScreen";
import { renderWithProviders, staffSession, stubFetch } from "@/test/testUtils";

const mockDispatch = jest.fn();
const mockNavigation = { dispatch: mockDispatch };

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
  getStaffSession: jest.fn(),
}));

jest.mock("@/features/shelf-management/services/shelfInventoryApi", () => ({
  fetchShelfInventory: jest.fn(),
}));

jest.mock("@/shared/services/packageApi", () => ({
  getSocieties: jest.fn(async () => [{ id: "soc-1", name: "Prestige" }]),
}));

const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");
const shelfApi = jest.requireMock("@/features/shelf-management/services/shelfInventoryApi");

const shelf = {
  id: "s1",
  code: "A-1-1",
  towerOrWing: "A",
  capacity: 2,
  packageCount: 1,
  isFull: false,
  isColdStorage: false,
  isReturnShelf: false,
  packages: [{ id: "p1", residentName: "Asha", packageNumber: "PKG1", courier: "Amazon", receivedAt: "2026-01-01" }],
};

describe("ShelfInventoryScreen", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    sessionApi.getStaffSession.mockResolvedValue(staffSession);
    shelfApi.fetchShelfInventory.mockResolvedValue([shelf]);
  });

  it("renders occupied shelves and filters", async () => {
    renderWithProviders(<ShelfInventoryScreen />);
    await waitFor(() => expect(screen.getByText(/· 1 open/)).toBeTruthy(), { timeout: 10000 });
    await waitFor(() => expect(screen.getByText("A-1-1")).toBeTruthy(), { timeout: 10000 });
    fireEvent.press(screen.getByText("A-1-1"));
    await waitFor(() => expect(screen.getByText(/Asha/)).toBeTruthy());
    fireEvent.press(screen.getByText("Cold"));
    fireEvent.press(screen.getByText("Ambient"));
    fireEvent.press(screen.getByText("Hide occupied"));
    fireEvent.press(screen.getByText("Show occupied"));
    fireEvent.changeText(screen.getByPlaceholderText("Search resident, AWB, courier, or shelf"), "no-match");
    await waitFor(() => expect(screen.getByText("No shelves match that search.")).toBeTruthy());
  });

  it("shows empty and error states", async () => {
    shelfApi.fetchShelfInventory.mockResolvedValue([]);
    renderWithProviders(<ShelfInventoryScreen />);
    await waitFor(() => expect(screen.getByText("No shelves match this filter.")).toBeTruthy());
    shelfApi.fetchShelfInventory.mockRejectedValue(new Error("Unable to load shelf inventory."));
    fireEvent.press(screen.getByText("All"));
    renderWithProviders(<ShelfInventoryScreen />);
    await waitFor(() => expect(screen.getByText("Unable to load shelf inventory.")).toBeTruthy());
  });

  it("shows empty, full, cold, and held shelves", async () => {
    shelfApi.fetchShelfInventory.mockResolvedValue([
      {
        ...shelf,
        id: "s2",
        code: "A-2-1",
        packageCount: 0,
        packages: [],
      },
      {
        ...shelf,
        id: "s3",
        code: "A-2-2",
        packageCount: 2,
        isFull: true,
        packages: [
          { id: "p2", residentName: "Ravi", packageNumber: "PKG2", courier: "Amazon", receivedAt: "2020-01-01T00:00:00Z" },
        ],
      },
      {
        ...shelf,
        id: "s4",
        code: "C-1-1",
        isColdStorage: true,
        packageCount: 1,
        packages: [
          { id: "p3", residentName: "Neha", packageNumber: "PKG3", courier: "BlueDart", receivedAt: "2020-01-01T00:00:00Z" },
        ],
      },
    ]);
    renderWithProviders(<ShelfInventoryScreen />);
    await waitFor(() => expect(screen.getByText(/open/)).toBeTruthy(), { timeout: 10000 });
    fireEvent.press(screen.getByText("Ambient"));
    fireEvent.press(screen.getByText("Cold"));
    await waitFor(() => expect(screen.getByText("C-1-1")).toBeTruthy());
    fireEvent.press(screen.getByText("C-1-1"));
    await waitFor(() => expect(screen.getByText(/Neha/)).toBeTruthy());
    fireEvent.press(screen.getByText("All"));
    fireEvent.changeText(screen.getByPlaceholderText("Search resident, AWB, courier, or shelf"), "A-2");
    await waitFor(() => expect(screen.getAllByText("A-2-1").length).toBeGreaterThan(0));
  });
});
