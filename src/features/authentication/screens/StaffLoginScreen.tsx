import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import * as SecureStore from "expo-secure-store";
import type { RootStackParamList } from "@/app/navigation/types";
import { resetToRoot } from "@/app/navigation/navigationHelpers";
import { AuthMarketingShell } from "@/features/authentication/components/AuthMarketingShell";
import { SESSION_DURATION_MS } from "@/features/authentication/models/auth.types";
import { STAFF_NAME_STORAGE_KEY } from "@/features/package-intake/constants";
import { loginStaff } from "@/features/authentication/services/staffAuthApi";
import {
  clearResidentSession,
  setStaffSession,
} from "@/features/authentication/services/sessionStorage";
import { tokenStorage } from "@/shared/services/tokenStorage";
import { colors } from "@/shared/theme/colors";

type Props = NativeStackScreenProps<RootStackParamList, "StaffLogin">;

const ACCENT = "#2563EB";

export function StaffLoginScreen({ navigation }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const user = username.trim();
    if (!user || !password) {
      setError("Enter username and password.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const session = await loginStaff(user, password);
      await clearResidentSession();
      await tokenStorage.setToken(session.token);
      await setStaffSession({
        userId: session.userId,
        username: session.username,
        role: session.role,
        societyIds: session.societyIds,
        primarySocietyId: session.primarySocietyId,
        expiresAt: Date.now() + SESSION_DURATION_MS,
      });
      await SecureStore.setItemAsync(
        STAFF_NAME_STORAGE_KEY,
        (session.username || user).trim(),
      );
      resetToRoot(navigation, "StaffApp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthMarketingShell
      subtitle="Hub staff sign-in for society parcel operations."
      heroScreenRatio={0.44}
    >
      <View style={styles.form}>
        <View style={styles.cardIcon}>
          <Ionicons name="business-outline" size={20} color={colors.primary} />
        </View>
        <Text style={styles.cardTitle}>Staff sign-in</Text>
        <Text style={styles.cardHint}>Enter your username and password to continue.</Text>

        <TextInput
          style={styles.input}
          placeholder="Username"
          autoCapitalize="none"
          autoCorrect={false}
          value={username}
          onChangeText={setUsername}
          editable={!loading}
          placeholderTextColor="#94A3B8"
          returnKeyType="next"
        />
        <TextInput
          style={styles.input}
          placeholder="Password"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          editable={!loading}
          placeholderTextColor="#94A3B8"
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          style={[styles.continueBtn, loading && styles.buttonDisabled]}
          onPress={() => void submit()}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={styles.continueText}>Continue</Text>
              <View style={styles.continueArrow}>
                <Ionicons name="arrow-forward" size={16} color={ACCENT} />
              </View>
            </>
          )}
        </Pressable>

        <Pressable
          style={styles.backRow}
          onPress={() => navigation.navigate("Launch")}
          disabled={loading}
        >
          <Text style={styles.backText}>Back to launch</Text>
        </Pressable>

        <View style={styles.secureRow}>
          <Ionicons name="shield-checkmark" size={14} color="#16A34A" />
          <Text style={styles.secureText}>Your data is 100% secure</Text>
        </View>
      </View>
    </AuthMarketingShell>
  );
}

const styles = StyleSheet.create({
  form: { gap: 10 },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(28,61,90,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  cardTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  cardHint: { fontSize: 13, color: "#94A3B8", marginBottom: 4 },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    color: colors.text,
    fontSize: 15,
  },
  error: { color: colors.danger, fontSize: 13 },
  continueBtn: {
    marginTop: 6,
    backgroundColor: ACCENT,
    borderRadius: 14,
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  continueText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  continueArrow: {
    position: "absolute",
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: { opacity: 0.7 },
  backRow: { alignItems: "center", paddingVertical: 6 },
  backText: { color: colors.primary, fontWeight: "600", fontSize: 13 },
  secureRow: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  secureText: { fontSize: 12, color: "#16A34A", fontWeight: "600" },
});
