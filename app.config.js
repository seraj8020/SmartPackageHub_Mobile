const variant = (
  process.env.APP_VARIANT ||
  process.env.EXPO_PUBLIC_APP_VARIANT ||
  ""
)
  .trim()
  .toLowerCase();

const isStaff = variant === "staff";
const isResident = variant === "resident";

const name = isStaff
  ? "SPH Staff"
  : isResident
    ? "Smart Package Hub"
    : "Smart Package Hub";

const androidPackage = isStaff
  ? "com.smartpackagehub.staff"
  : isResident
    ? "com.smartpackagehub.resident"
    : "com.smartpackagehub.mobile";

const iosBundle = androidPackage;

const scheme = isStaff
  ? "sph-staff"
  : isResident
    ? "sph-resident"
    : "smartpackagehubmobile";

const cameraPermission = isStaff
  ? "SPH Staff uses the camera to scan package barcodes and read shipping labels on-device."
  : "Smart Package Hub uses the camera to photograph parcels for returns and delivery.";

/** @type {import('expo/config').ExpoConfig} */
module.exports = {
  name,
  slug: "SmartPackageHub_Mobile",
  scheme,
  version: "1.0.1",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  newArchEnabled: false,
  splash: {
    image: "./assets/splash-icon.png",
    resizeMode: "contain",
    backgroundColor: "#1C3D5A",
  },
  experiments: {
    tsconfigPaths: true,
  },
  ios: {
    supportsTablet: true,
    bundleIdentifier: iosBundle,
    infoPlist: {
      NSCameraUsageDescription: cameraPermission,
    },
  },
  android: {
    package: androidPackage,
    versionCode: 2,
    permissions: ["android.permission.CAMERA"],
    usesCleartextTraffic: true,
    softwareKeyboardLayoutMode: "resize",
    adaptiveIcon: {
      backgroundColor: "#1C3D5A",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    favicon: "./assets/favicon.png",
  },
  plugins: [
    "expo-dev-client",
    "expo-secure-store",
    "expo-sqlite",
    [
      "expo-camera",
      {
        cameraPermission,
        recordAudioAndroid: false,
        barcodeScannerEnabled: true,
      },
    ],
    [
      "expo-build-properties",
      {
        android: {
          usesCleartextTraffic: true,
        },
      },
    ],
    "@react-native-community/datetimepicker",
  ],
  extra: {
    appVariant: isStaff ? "staff" : isResident ? "resident" : "combined",
    eas: {
      projectId: "eedd643b-2de0-4e64-880e-3cb2bd1bd717",
    },
  },
  owner: "byonverse",
};
