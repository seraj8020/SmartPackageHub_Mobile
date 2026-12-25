import "@/test/nativeMocks";
import { Text } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { screen } from "@testing-library/react-native";
import { AuthFormScreen } from "@/features/authentication/components/AuthFormScreen";
import { renderWithProviders } from "@/test/testUtils";

const Stack = createNativeStackNavigator();

function FormRoute() {
  return (
    <AuthFormScreen>
      <Text>Form body</Text>
    </AuthFormScreen>
  );
}

describe("AuthFormScreen", () => {
  it("renders children inside a navigated form", () => {
    renderWithProviders(
      <NavigationContainer>
        <Stack.Navigator>
          <Stack.Screen name="Form" component={FormRoute} />
        </Stack.Navigator>
      </NavigationContainer>,
    );
    expect(screen.getByText("Form body")).toBeTruthy();
  });
});
