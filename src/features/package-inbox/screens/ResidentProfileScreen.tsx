import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ResidentStackParamList } from "@/app/navigation/types";
import type { ResidentSessionState } from "@/features/authentication/models/auth.types";
import { getResidentProfile } from "@/features/authentication/services/residentAuthApi";
import {
  getResidentSession,
  setResidentSession,
} from "@/features/authentication/services/sessionStorage";
import {
  loadResidentNotificationPrefs,
  saveResidentNotificationPrefs,
  type ResidentNotificationPrefs,
} from "@/features/package-inbox/services/residentNotificationPrefs";
import { getSocieties } from "@/shared/services/packageApi";
import { colors } from "@/shared/theme/colors";

type Nav = NativeStackNavigationProp<ResidentStackParamList, "Profile">;

/** Format: Society · Tower-Flat */
function societyLocationLabel(societyName?: string, towerWing?: string, flatNumber?: string) {
  const society = societyName?.trim() || "Your society";
  const tower = towerWing?.trim() || "—";
  const flat = flatNumber?.trim() || "—";
  return `${society} · ${tower}-${flat}`;
}

function initialsFrom(fullName?: string) {
  const parts = fullName?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0) return "R";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function formatPhone(phone?: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `+91 ${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2)}`;
  }
  return phone?.trim() || "—";
}

function LinkRow({
  icon,
  title,
  body,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={styles.linkRow}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      <View style={styles.linkIcon}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <View style={styles.linkText}>
        <Text style={styles.linkTitle}>{title}</Text>
        <Text style={styles.linkBody}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color="#D1D5DB" />
    </Pressable>
  );
}

export function ResidentProfileScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [session, setSession] = useState<ResidentSessionState | null>(null);
  const [societyName, setSocietyName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState<string | undefined>();
  const [prefs, setPrefs] = useState<ResidentNotificationPrefs | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const stored = await getResidentSession();
      if (!stored) {
        setSession(null);
        setSocietyName("");
        setPhoneNumber(undefined);
        setPrefs(null);
        return;
      }

      let nextSession = stored;
      let phone = stored.phoneNumber;
      let nextSocietyName = "";

      const [profileResult, societies, prefs] = await Promise.all([
        getResidentProfile(stored.residentId).catch(() => null),
        getSocieties().catch(() => []),
        loadResidentNotificationPrefs(stored.residentId),
      ]);

      if (profileResult) {
        const fullName = profileResult.fullName?.trim() || stored.fullName;
        const towerWing = profileResult.towerWing?.trim() || undefined;
        const flatNumber = profileResult.flatNumber?.trim() || undefined;
        phone = profileResult.phoneNumber?.trim() || stored.phoneNumber;
        nextSocietyName = profileResult.societyName?.trim() || "";
        if (
          fullName !== stored.fullName ||
          towerWing !== stored.towerWing ||
          flatNumber !== stored.flatNumber ||
          phone !== stored.phoneNumber
        ) {
          nextSession = { ...stored, fullName, towerWing, flatNumber, phoneNumber: phone };
          await setResidentSession(nextSession);
        }
      }

      if (!nextSocietyName) {
        nextSocietyName =
          societies.find((item) => item.id === nextSession.societyId)?.name ?? "";
      }

      setSession(nextSession);
      setPhoneNumber(phone);
      setSocietyName(nextSocietyName);
      setPrefs(prefs);    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function updatePrefs(patch: Partial<ResidentNotificationPrefs>) {
    if (!session || !prefs) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    await saveResidentNotificationPrefs(session.residentId, next).catch(() => undefined);
  }

  const displayName = session?.fullName?.trim() || "Resident";
  const displayLocation = societyLocationLabel(
    societyName,
    session?.towerWing,
    session?.flatNumber,
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={{
          paddingBottom: 24 + Math.max(insets.bottom, 0),
          paddingLeft: Math.max(insets.left, 0),
          paddingRight: Math.max(insets.right, 0),
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <View style={styles.heroRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initialsFrom(session?.fullName)}</Text>
              </View>
              <View style={styles.heroText}>
                <Text style={styles.name} numberOfLines={1}>
                  {displayName}
                </Text>
                <Text style={styles.location} numberOfLines={2}>
                  {displayLocation}
                </Text>
              </View>
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>My unit</Text>
          <View style={styles.card}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Phone</Text>
              <Text style={styles.detailValue}>{formatPhone(phoneNumber)}</Text>
            </View>
            <View style={styles.detailDivider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Society</Text>
              <Text style={styles.detailValue}>{societyName.trim() || "—"}</Text>
            </View>
            <View style={styles.detailDivider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Tower / Wing</Text>
              <Text style={styles.detailValue}>{session?.towerWing?.trim() || "—"}</Text>
            </View>
            <View style={styles.detailDivider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Flat</Text>
              <Text style={styles.detailValue}>{session?.flatNumber?.trim() || "—"}</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Notifications</Text>
          <View style={styles.card}>
            <View style={styles.toggleRow}>
              <View style={styles.toggleText}>
                <Text style={styles.toggleTitle}>Push</Text>
                <Text style={styles.toggleBody}>Package alerts on this device</Text>
              </View>
              <Switch
                value={prefs?.pushEnabled ?? true}
                onValueChange={(value) => void updatePrefs({ pushEnabled: value })}
                trackColor={{ false: "#D1D5DB", true: "#93C5FD" }}
                thumbColor={prefs?.pushEnabled ? colors.primary : "#F3F4F6"}
                disabled={!prefs}
              />
            </View>
            <View style={styles.detailDivider} />
            <View style={styles.toggleRow}>
              <View style={styles.toggleText}>
                <Text style={styles.toggleTitle}>SMS</Text>
                <Text style={styles.toggleBody}>Text alerts to your registered phone</Text>
              </View>
              <Switch
                value={prefs?.smsEnabled ?? true}
                onValueChange={(value) => void updatePrefs({ smsEnabled: value })}
                trackColor={{ false: "#D1D5DB", true: "#93C5FD" }}
                thumbColor={prefs?.smsEnabled ? colors.primary : "#F3F4F6"}
                disabled={!prefs}
              />
            </View>
            <View style={styles.detailDivider} />
            <View style={styles.toggleRow}>
              <View style={styles.toggleText}>
                <Text style={styles.toggleTitle}>Quiet hours</Text>
                <Text style={styles.toggleBody}>Hold non-urgent alerts overnight</Text>
              </View>
              <Switch
                value={prefs?.quietHoursEnabled ?? false}
                onValueChange={(value) => void updatePrefs({ quietHoursEnabled: value })}
                trackColor={{ false: "#D1D5DB", true: "#93C5FD" }}
                thumbColor={prefs?.quietHoursEnabled ? colors.primary : "#F3F4F6"}
                disabled={!prefs}
              />
            </View>
            {prefs?.quietHoursEnabled ? (
              <>
                <View style={styles.detailDivider} />
                <View style={styles.quietRow}>
                  <View style={styles.quietField}>
                    <Text style={styles.detailLabel}>From</Text>
                    <TextInput
                      style={styles.timeInput}
                      value={prefs.quietStart}
                      onChangeText={(value) => setPrefs({ ...prefs, quietStart: value })}
                      onEndEditing={() => void updatePrefs({ quietStart: prefs.quietStart })}
                      placeholder="22:00"
                      placeholderTextColor="#9CA3AF"
                      maxLength={5}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </View>
                  <View style={styles.quietField}>
                    <Text style={styles.detailLabel}>Until</Text>
                    <TextInput
                      style={styles.timeInput}
                      value={prefs.quietEnd}
                      onChangeText={(value) => setPrefs({ ...prefs, quietEnd: value })}
                      onEndEditing={() => void updatePrefs({ quietEnd: prefs.quietEnd })}
                      placeholder="07:00"
                      placeholderTextColor="#9CA3AF"
                      maxLength={5}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </View>
                </View>
              </>
            ) : null}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery</Text>
          <View style={styles.card}>
            <LinkRow
              icon="airplane-outline"
              title="Vacation hold"
              body="Pause door delivery while you’re away"
              onPress={() => navigation.navigate("Vacation")}
            />
            <View style={styles.detailDivider} />
            <LinkRow
              icon="time-outline"
              title="Door preference"
              body="Set a door window from a package in Inbox"
              onPress={() => navigation.navigate("Packages")}
            />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Privacy</Text>
          <View style={styles.card}>
            <LinkRow
              icon="options-outline"
              title="Consents"
              body="Review, update, or withdraw core and optional consents"
              onPress={() => navigation.navigate("Consents")}
            />
            <View style={styles.detailDivider} />
            <LinkRow
              icon="shield-checkmark-outline"
              title="Privacy & data"
              body="Request erase of your personal data"
              onPress={() => navigation.navigate("DataRights")}
            />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Help</Text>
          <View style={styles.card}>
            <LinkRow
              icon="help-buoy-outline"
              title="Support & FAQs"
              body="Self-serve answers and hub help with your flat context"
              onPress={() => navigation.navigate("Support")}
            />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  hero: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
    minHeight: 96,
    justifyContent: "center",
  },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  heroText: { flex: 1, minWidth: 0 },
  name: { color: "#fff", fontWeight: "700", fontSize: 16 },
  location: { marginTop: 2, color: "rgba(255,255,255,0.55)", fontSize: 12, lineHeight: 17 },
  section: { marginTop: 16, paddingHorizontal: 16 },
  sectionTitle: {
    marginBottom: 8,
    color: colors.primary,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  card: {
    overflow: "hidden",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.05)",
    backgroundColor: colors.surface,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  detailLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  detailValue: {
    flex: 1,
    textAlign: "right",
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
  },
  detailDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#F3F4F6",
    marginHorizontal: 16,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toggleText: { flex: 1, minWidth: 0 },
  toggleTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  toggleBody: { marginTop: 2, color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  quietRow: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  quietField: { flex: 1 },
  timeInput: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
    backgroundColor: "#FAFAFA",
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  linkIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primaryMuted,
  },
  linkText: { flex: 1, minWidth: 0 },
  linkTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  linkBody: { marginTop: 2, color: colors.textMuted, fontSize: 12, lineHeight: 17 },
});
