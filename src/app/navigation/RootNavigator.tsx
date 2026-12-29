import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/app/navigation/types";
import { ResidentStackNavigator } from "@/app/navigation/ResidentStackNavigator";
import { StaffStackNavigator } from "@/app/navigation/StaffStackNavigator";
import {
  RootBootSplash,
  RootNavigationContainer,
  rootScreenOptions,
  useResolvedInitialRoute,
} from "@/app/navigation/RootNavigatorShell";
import { LaunchScreen } from "@/features/authentication/screens/LaunchScreen";
import { ResidentOtpLoginScreen } from "@/features/authentication/screens/ResidentOtpLoginScreen";
import { ResidentRegistrationScreen } from "@/features/authentication/screens/ResidentRegistrationScreen";
import { StaffLoginScreen } from "@/features/authentication/screens/StaffLoginScreen";
import { showsResidentFlow, showsStaffFlow } from "@/config/appVariant";

const Stack = createNativeStackNavigator<RootStackParamList>();

/** Combined navigator used by Jest and un-flavoured local starts. */
export function RootNavigator() {
  const initialRoute = useResolvedInitialRoute();

  if (!initialRoute) return <RootBootSplash />;

  const residentFlow = showsResidentFlow();
  const staffFlow = showsStaffFlow();

  return (
    <RootNavigationContainer>
      <Stack.Navigator
        initialRouteName={initialRoute}
        screenOptions={rootScreenOptions}
      >
        <Stack.Screen
          name="Launch"
          component={LaunchScreen}
          options={{ headerShown: false }}
        />
        {residentFlow ? (
          <>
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
          </>
        ) : null}
        {staffFlow ? (
          <>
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
          </>
        ) : null}
      </Stack.Navigator>
    </RootNavigationContainer>
  );
}
