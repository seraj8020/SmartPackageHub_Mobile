import "@/test/nativeMocks";
import { screen, waitFor } from "@testing-library/react-native";
import App from "./App";
import { renderWithProviders, stubFetch } from "@/test/testUtils";

jest.mock("@/app/navigation/resolveInitialRoute", () => ({
  resolveInitialRoute: jest.fn(async () => "Launch"),
}));

describe("App", () => {
  it("renders the root navigator onto launch", async () => {
    stubFetch();
    renderWithProviders(<App />);
    await waitFor(() => expect(screen.getByText("Resident login")).toBeTruthy(), {
      timeout: 10000,
    });
  });
});
