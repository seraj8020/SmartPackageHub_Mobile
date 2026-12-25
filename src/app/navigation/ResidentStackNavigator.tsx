import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { ResidentStackParamList } from "@/app/navigation/types";
import { ResidentHubHomeScreen } from "@/features/package-inbox/screens/ResidentHubHomeScreen";
import { ResidentHomeScreen } from "@/features/package-inbox/screens/ResidentHomeScreen";
import { ResidentPackageDetailScreen } from "@/features/package-inbox/screens/ResidentPackageDetailScreen";
import { ResidentHistoryScreen } from "@/features/package-inbox/screens/ResidentHistoryScreen";
import { ResidentProfileScreen } from "@/features/package-inbox/screens/ResidentProfileScreen";
import { ResidentDataRightsScreen } from "@/features/package-inbox/screens/ResidentDataRightsScreen";
import { ResidentConsentSettingsScreen } from "@/features/package-inbox/screens/ResidentConsentSettingsScreen";
import { getResidentSession } from "@/features/authentication/services/sessionStorage";
import { DoorDeliverySlotScreen } from "@/features/delivery-slots/screens/DoorDeliverySlotScreen";
import { AuthorizeCollectorScreen } from "@/features/authorized-collector/screens/AuthorizeCollectorScreen";
import { VacationHoldScreen } from "@/features/vacation-hold/screens/VacationHoldScreen";
import { ResidentSupportScreen } from "@/features/resident-support/screens/ResidentSupportScreen";
import { ResidentReturnRequestScreen } from "@/features/package-returns/screens/ResidentReturnRequestScreen";
import { ResidentReturnRequestedScreen } from "@/features/package-returns/screens/ResidentReturnRequestedScreen";
import { colors } from "@/shared/theme/colors";
import { hubColors } from "@/shared/ui/hub/hubTheme";
import { getReturnRequestDraft, type ReturnRequestDraft } from "@/features/package-returns/services/returnRequestDraftStorage";

const Stack = createNativeStackNavigator<ResidentStackParamList>();

const detailScreenOptions = {
  headerStyle: { backgroundColor: colors.surface },
  headerTintColor: colors.primary,
  headerTitleStyle: { fontWeight: "700" as const },
  headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.background },
};

export function ResidentStackNavigator() {
  const [draft, setDraft] = useState<ReturnRequestDraft | null | undefined>(undefined);
  const [sessionLoaded, setSessionLoaded] = useState(false);

  useEffect(() => {
    void getReturnRequestDraft().then(setDraft);
    void getResidentSession().then(() => {
      setSessionLoaded(true);
    });
  }, []);

  if (draft === undefined || !sessionLoaded) {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: hubColors.background }}><ActivityIndicator color={colors.primary} /></View>;
  }

  return (
    <Stack.Navigator
      initialRouteName={draft?.pickerPending ? "ReturnRequest" : "Home"}
      screenOptions={{
        headerStyle: { backgroundColor: hubColors.surface },
        headerTintColor: hubColors.text,
        headerTitleStyle: { fontWeight: "700" },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: hubColors.background },
      }}
    >
      <Stack.Screen name="Home" component={ResidentHubHomeScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="Packages"
        component={ResidentHomeScreen}
        options={{ ...detailScreenOptions, title: "My packages" }}
      />
      <Stack.Screen name="PackageDetail" component={ResidentPackageDetailScreen} options={{ ...detailScreenOptions, title: "Package detail" }} />
      <Stack.Screen
        name="AuthorizeCollector"
        component={AuthorizeCollectorScreen}
        options={{ ...detailScreenOptions, title: "Authorize collector", headerBackTitle: "Package" }}
      />
      <Stack.Screen name="History" component={ResidentHistoryScreen} options={{ ...detailScreenOptions, title: "History" }} />
      <Stack.Screen name="ReturnRequest" component={ResidentReturnRequestScreen} initialParams={draft?.pickerPending ? { packageId: draft.packageId, packageLabel: draft.packageLabel } : undefined} options={{ ...detailScreenOptions, title: "Request return", headerBackTitle: "History" }} />
      <Stack.Screen
        name="ReturnRequested"
        component={ResidentReturnRequestedScreen}
        options={{ ...detailScreenOptions, title: "Return requested", headerBackVisible: false }}
      />
      <Stack.Screen
        name="Vacation"
        component={VacationHoldScreen}
        options={{ ...detailScreenOptions, headerShown: false, title: "Vacation" }}
      />
      <Stack.Screen name="Profile" component={ResidentProfileScreen} options={{ ...detailScreenOptions, title: "Profile" }} />
      <Stack.Screen
        name="DataRights"
        component={ResidentDataRightsScreen}
        options={{ ...detailScreenOptions, title: "Privacy & data", headerBackTitle: "Profile" }}
      />
      <Stack.Screen
        name="Consents"
        component={ResidentConsentSettingsScreen}
        options={{ ...detailScreenOptions, title: "Consents", headerBackTitle: "Profile" }}
      />
      <Stack.Screen
        name="Support"
        component={ResidentSupportScreen}
        options={{ ...detailScreenOptions, headerShown: false, title: "Support" }}
      />
      <Stack.Screen
        name="DeliveryPreference"
        component={DoorDeliverySlotScreen}
        options={{ ...detailScreenOptions, title: "Delivery preference", headerBackTitle: "Package" }}
      />
    </Stack.Navigator>
  );
}
