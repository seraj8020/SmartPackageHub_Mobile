import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/app/navigation/types";
import { StaffStackNavigator } from "@/app/navigation/StaffStackNavigator";
import {
  RootBootSplash,
  RootNavigationContainer,
  rootScreenOptions,
  useResolvedInitialRoute,
} from "@/app/navigation/RootNavigatorShell";
import { StaffLaunchScreen } from "@/features/authentication/screens/StaffLaunchScreen";
import { StaffLoginScreen } from "@/features/authentication/screens/StaffLoginScreen";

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
          component={StaffLaunchScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="StaffLogin"
          component={StaffLoginScreen}
          options={{ headerShown: false, title: "Staff" }}
        />
        <Stack.Screen
          name="StaffApp"
          component={StaffStackNavigator}
          options={{ headerShown: false, gestureEnabled: false }}
        />
      </Stack.Navigator>
    </RootNavigationContainer>
  );
}
