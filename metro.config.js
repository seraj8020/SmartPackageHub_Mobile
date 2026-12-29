const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

const variant = (
  process.env.APP_VARIANT ||
  process.env.EXPO_PUBLIC_APP_VARIANT ||
  ""
)
  .trim()
  .toLowerCase();

const existingBlockList = Array.isArray(config.resolver.blockList)
  ? config.resolver.blockList
  : config.resolver.blockList
    ? [config.resolver.blockList]
    : [];

const staffOnly = [
  /[\\/]StaffRootNavigator\.[jt]sx?$/,
  /[\\/]StaffStackNavigator\.[jt]sx?$/,
  /[\\/]StaffTabNavigator\.[jt]sx?$/,
  /[\\/]StaffLaunchScreen\.[jt]sx?$/,
  /[\\/]StaffLoginScreen\.[jt]sx?$/,
  /[\\/]Staff[A-Za-z0-9]*Screen\.[jt]sx?$/,
  /[\\/]package-intake[\\/](screens|hooks|components|context|navigation)[\\/]/,
  /[\\/]package-handover[\\/]/,
  /[\\/]shelf-management[\\/](screens|hooks)[\\/]/,
];

const residentOnly = [
  /[\\/]ResidentRootNavigator\.[jt]sx?$/,
  /[\\/]ResidentStackNavigator\.[jt]sx?$/,
  /[\\/]ResidentTabNavigator\.[jt]sx?$/,
  /[\\/]ResidentLaunchScreen\.[jt]sx?$/,
  /[\\/]ResidentOtpLoginScreen\.[jt]sx?$/,
  /[\\/]ResidentRegistrationScreen\.[jt]sx?$/,
  /[\\/]Resident[A-Za-z0-9]*Screen\.[jt]sx?$/,
  /[\\/]vacation-hold[\\/](screens|hooks)[\\/]/,
  /[\\/]authorized-collector[\\/]/,
  /[\\/]resident-support[\\/]/,
  /[\\/]delivery-slots[\\/](screens|hooks)[\\/]/,
];

config.resolver.blockList = [
  ...existingBlockList,
  /[\\/]android[\\/](?:build|\.gradle|\.kotlin|app[\\/](?:build|\.cxx))(?:[\\/]|$)/,
  /[\\/]coverage(?:[\\/]|$)/,
  /.*\.test\.[jt]sx?$/,
  ...(variant === "resident" ? staffOnly : []),
  ...(variant === "staff" ? residentOnly : []),
];

const upstreamResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const wantsRootNavigator =
    moduleName === "@/app/navigation/RootNavigator" ||
    /(^|[\\/])RootNavigator$/.test(moduleName) ||
    /(^|[\\/])RootNavigator\.[jt]sx?$/.test(moduleName);

  let nextName = moduleName;
  if (wantsRootNavigator && variant === "resident") {
    nextName = moduleName.replace(/RootNavigator(\.[jt]sx?)?$/, "ResidentRootNavigator");
    if (nextName === moduleName) nextName = "@/app/navigation/ResidentRootNavigator";
  } else if (wantsRootNavigator && variant === "staff") {
    nextName = moduleName.replace(/RootNavigator(\.[jt]sx?)?$/, "StaffRootNavigator");
    if (nextName === moduleName) nextName = "@/app/navigation/StaffRootNavigator";
  }

  if (upstreamResolveRequest) {
    return upstreamResolveRequest(context, nextName, platform);
  }
  return context.resolveRequest(context, nextName, platform);
};

module.exports = config;
