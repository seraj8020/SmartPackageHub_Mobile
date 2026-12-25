import "@/test/nativeMocks";
import { Text } from "react-native";
import { fireEvent, screen } from "@testing-library/react-native";
import { HubHomeLayout, HubTile, HubTileRow } from "@/shared/ui/hub/HubHomeLayout";
import { renderWithProviders } from "@/test/testUtils";

describe("HubHomeLayout", () => {
  it("renders brand, subtitle, children, and settings", () => {
    const onSettings = jest.fn();
    const onPress = jest.fn();
    renderWithProviders(
      <HubHomeLayout brand="SPH" subtitle="Prestige" onSettings={onSettings}>
        <HubTileRow>
          <HubTile title="My packages" subtitle="Before delivery" icon="cube-outline" count={2} onPress={onPress} />
          <HubTile title="History" icon="archive-outline" hasNotification onPress={onPress} />
        </HubTileRow>
        <HubTile wide title="Support" subtitle="Ask the hub" icon="help-buoy-outline" onPress={onPress} />
        <HubTile hero title="Open inbox" subtitle="See what’s ready" icon="mail-open-outline" count={1} onPress={onPress} />
        <Text>child</Text>
      </HubHomeLayout>,
    );

    expect(screen.getByText("SPH")).toBeTruthy();
    expect(screen.getByText("Prestige")).toBeTruthy();
    expect(screen.getByText("child")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Settings"));
    expect(onSettings).toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText("My packages"));
    expect(onPress).toHaveBeenCalled();
    expect(screen.getByLabelText("Unread return requests")).toBeTruthy();
  });

  it("omits settings when no handler is provided", () => {
    renderWithProviders(
      <HubHomeLayout brand="SPH">
        <HubTile title="Scan" icon="qr-code-outline" onPress={jest.fn()} />
      </HubHomeLayout>,
    );
    expect(screen.queryByLabelText("Settings")).toBeNull();
  });
});
