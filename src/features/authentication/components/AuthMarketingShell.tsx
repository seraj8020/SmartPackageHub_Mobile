import type { ReactNode } from "react";
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/shared/theme/colors";

const housingHero = require("../../../../assets/auth-housing-hero.jpg");

type Props = {
  title?: ReactNode;
  subtitle?: string;
  children: ReactNode;
  /**
   * How high the buildings rise from the bottom (0–1 of screen height).
   * Higher = image closer under the login section.
   */
  heroScreenRatio?: number;
};

/**
 * Auth chrome with housing hero pulled UP under the form (fills the mid gap).
 */
export function AuthMarketingShell({
  title,
  subtitle = "Smart parcel hub for your housing society.",
  children,
  heroScreenRatio = 0.46,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Pull buildings up toward the form — not a thin strip at the very bottom
  const heroH = Math.max(220, Math.round(height * heroScreenRatio));

  return (
    <View style={styles.root}>
      <View pointerEvents="none" style={[styles.heroWrap, { height: heroH }]}>
        <Image
          source={housingHero}
          style={{ width, height: heroH }}
          resizeMode="cover"
        />
        {/* Short fade only at the top edge so buildings stay visible high up */}
        <Svg width={width} height={heroH} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="heroFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#F7F8FA" stopOpacity="1" />
              <Stop offset="0.12" stopColor="#F7F8FA" stopOpacity="0.55" />
              <Stop offset="0.28" stopColor="#F7F8FA" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={width} height={heroH} fill="url(#heroFade)" />
        </Svg>
      </View>

      <KeyboardAvoidingView
        style={styles.foreground}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.scroll,
            {
              paddingTop: Math.max(insets.top, 10) + 2,
              // Keep form sitting on the upper part of the hero (close to buildings)
              paddingBottom: Math.round(heroH * 0.55) + insets.bottom,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          bounces={false}
          onScrollBeginDrag={Keyboard.dismiss}
        >
          <View style={styles.brandRow}>
            <View style={styles.logoMark}>
              <Ionicons name="cube" size={18} color="#fff" />
            </View>
            <Text style={styles.brandName}>SMART PACKAGE HUB</Text>
          </View>

          {title ? (
            <Text style={styles.welcome}>{title}</Text>
          ) : (
            <Text style={styles.welcome}>
              Welcome to <Text style={styles.brandAccent}>Smart Package Hub</Text>
            </Text>
          )}
          {subtitle ? <Text style={styles.tagline}>{subtitle}</Text> : null}

          <View style={styles.body}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F7F8FA" },
  flex: { flex: 1 },
  foreground: { flex: 1, zIndex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 22,
    justifyContent: "flex-start",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginBottom: 12,
  },
  logoMark: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brandName: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 1.2,
    color: colors.primary,
  },
  welcome: {
    textAlign: "center",
    fontSize: 24,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: -0.4,
    lineHeight: 30,
  },
  brandAccent: { color: "#2563EB" },
  tagline: {
    marginTop: 6,
    textAlign: "center",
    fontSize: 13,
    color: "#94A3B8",
    marginBottom: 14,
  },
  body: { width: "100%", maxWidth: 420, alignSelf: "center" },
  heroWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
    overflow: "hidden",
  },
});
