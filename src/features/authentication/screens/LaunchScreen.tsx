import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/app/navigation/types";
import { AuthMarketingShell } from "@/features/authentication/components/AuthMarketingShell";
import { showsResidentFlow, showsStaffFlow } from "@/config/appVariant";
import { colors } from "@/shared/theme/colors";

type Props = NativeStackScreenProps<RootStackParamList, "Launch">;

export function LaunchScreen({ navigation }: Props) {
  return (
    <AuthMarketingShell
      subtitle="Smart parcels. Seamless society logistics."
      heroScreenRatio={0.5}
    >
      <View style={styles.cards}>
        {showsResidentFlow() ? (
          <Pressable
            style={styles.card}
            onPress={() => navigation.navigate("ResidentLogin")}
          >
            <View style={[styles.iconWrap, styles.iconResident]}>
              <Ionicons name="phone-portrait-outline" size={22} color="#2563EB" />
            </View>
            <View style={styles.cardText}>
              <Text style={styles.cardTitle}>Resident login</Text>
              <Text style={styles.cardSubtitle}>
                Sign in with mobile OTP to track packages
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
          </Pressable>
        ) : null}

        {showsStaffFlow() ? (
          <Pressable
            style={styles.card}
            onPress={() => navigation.navigate("StaffLogin")}
          >
            <View style={[styles.iconWrap, styles.iconStaff]}>
              <Ionicons name="business-outline" size={22} color={colors.primary} />
            </View>
            <View style={styles.cardText}>
              <Text style={styles.cardTitle}>Staff login</Text>
              <Text style={styles.cardSubtitle}>
                Username and password for hub operations
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#CBD5E1" />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.secureRow}>
        <Ionicons name="shield-checkmark" size={14} color="#16A34A" />
        <Text style={styles.secureText}>Your data is 100% secure</Text>
      </View>
    </AuthMarketingShell>
  );
}

const styles = StyleSheet.create({
  cards: { gap: 12 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  iconResident: { backgroundColor: "rgba(37,99,235,0.1)" },
  iconStaff: { backgroundColor: "rgba(28,61,90,0.1)" },
  cardText: { flex: 1, minWidth: 0 },
  cardTitle: { fontSize: 15, fontWeight: "700", color: colors.primary },
  cardSubtitle: { marginTop: 2, fontSize: 12, color: "#94A3B8", lineHeight: 16 },
  secureRow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  secureText: { fontSize: 12, color: "#16A34A", fontWeight: "600" },
});
