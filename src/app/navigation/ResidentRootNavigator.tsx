import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/app/navigation/types";
import { ResidentStackNavigator } from "@/app/navigation/ResidentStackNavigator";
import {
  RootBootSplash,
  RootNavigationContainer,
  rootScreenOptions,
  useResolvedInitialRoute,
} from "@/app/navigation/RootNavigatorShell";
import { ResidentLaunchScreen } from "@/features/authentication/screens/ResidentLaunchScreen";
import { ResidentOtpLoginScreen } from "@/features/authentication/screens/ResidentOtpLoginScreen";
import { ResidentRegistrationScreen } from "@/features/authentication/screens/ResidentRegistrationScreen";

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const initialRoute = useResolvedInitialRoute();

  if (!initialRoute) return <RootBootSplash />;

  return (
    <RootNavigationContainer>
      <Stack.Navigator
        initialRouteName={initialRoute}
        screenOptions={rootScreenOptions}
      >
        <Stack.Screen
          name="Launch"
          component={ResidentLaunchScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="ResidentLogin"
          component={ResidentOtpLoginScreen}
          options={{ headerShown: false, title: "Resident" }}
        />
        <Stack.Screen
          name="ResidentRegister"
          component={ResidentRegistrationScreen}
          options={{ title: "Register" }}
        />
        <Stack.Screen
          name="ResidentApp"
          component={ResidentStackNavigator}
          options={{ headerShown: false, gestureEnabled: false }}
        />
      </Stack.Navigator>
    </RootNavigationContainer>
  );
}
