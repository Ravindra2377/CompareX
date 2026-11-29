const preset = require("jest-expo/jest-preset");

module.exports = {
  preset: "jest-expo",
  transform: preset.transform,
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@testing-library/.*)",
  ],
  setupFilesAfterEnv: ["<rootDir>/jest.setup.js"],
  testEnvironment: "node",
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  collectCoverageFrom: [
    "services/**/*.js",
    "components/**/*.js",
    "config/**/*.js",
    "!**/node_modules/**",
    "!**/vendor/**",
  ],
  testMatch: ["**/__tests__/**/*.js", "**/?(*.)+(spec|test).js"],
  testPathIgnorePatterns: ["<rootDir>/e2e/"],
  moduleFileExtensions: [
    "ios.js",
    "android.js",
    "native.js",
    "js",
    "jsx",
    "json",
    "ios.ts",
    "android.ts",
    "native.ts",
    "ts",
    "ios.tsx",
    "android.tsx",
    "native.tsx",
    "tsx",
  ],
  testTimeout: 20000,
};
