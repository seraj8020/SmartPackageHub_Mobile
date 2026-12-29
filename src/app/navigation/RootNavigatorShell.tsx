import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import type { RootStackParamList } from "@/app/navigation/types";
import { navigationRef } from "@/app/navigation/navigationRef";
import { resolveInitialRoute } from "@/app/navigation/resolveInitialRoute";
import { colors } from "@/shared/theme/colors";

export const rootScreenOptions = {
  headerStyle: { backgroundColor: colors.surface },
  headerTintColor: colors.primary,
  headerTitleStyle: { fontWeight: "600" as const },
  contentStyle: { backgroundColor: colors.background },
};

export function useResolvedInitialRoute() {
  const [initialRoute, setInitialRoute] = useState<
    keyof RootStackParamList | null
  >(null);

  useEffect(() => {
    let active = true;
    void resolveInitialRoute().then((route) => {
      if (active) setInitialRoute(route);
    });
    return () => {
      active = false;
    };
  }, []);

  return initialRoute;
}

export function RootBootSplash() {
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.background,
      }}
    >
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export function RootNavigationContainer({ children }: { children: ReactNode }) {
  return <NavigationContainer ref={navigationRef}>{children}</NavigationContainer>;
}
