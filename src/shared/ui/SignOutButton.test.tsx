import "@/test/nativeMocks";
import { fireEvent, screen } from "@testing-library/react-native";
import { SignOutButton } from "@/shared/ui/SignOutButton";
import { renderWithProviders } from "@/test/testUtils";

describe("SignOutButton", () => {
  it("calls onPress", () => {
    const onPress = jest.fn();
    renderWithProviders(<SignOutButton onPress={onPress} />);
    fireEvent.press(screen.getByLabelText("Sign out"));
    expect(onPress).toHaveBeenCalled();
  });
});
