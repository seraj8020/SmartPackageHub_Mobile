const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

const existingBlockList = Array.isArray(config.resolver.blockList)
  ? config.resolver.blockList
  : config.resolver.blockList
    ? [config.resolver.blockList]
    : [];

config.resolver.blockList = [
  ...existingBlockList,
  /[\\/]android[\\/](?:build|\.gradle|\.kotlin|app[\\/](?:build|\.cxx))(?:[\\/]|$)/,
  /[\\/]coverage(?:[\\/]|$)/,
  /.*\.test\.[jt]sx?$/,
];

module.exports = config;
