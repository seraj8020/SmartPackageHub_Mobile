module.exports = {
  preset: "jest-expo",
  setupFilesAfterEnv: ["<rootDir>/src/test/resetAppVariant.js"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  testMatch: ["**/?(*.)+(test).[jt]s?(x)"],
  collectCoverageFrom: [
    "src/**/*.{ts,tsx}",
    "App.tsx",
    "!src/**/*.test.{ts,tsx}",
    "!**/*.d.ts",
  ],
  coverageReporters: ["text-summary", "json-summary"],
};
