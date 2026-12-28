// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Global ignores (a config object containing only `ignores`). These paths
    // hold generated native build output, Expo export output, design references
    // and the gitignored raw dataset cache — none contain lintable JS/TS.
    // Lint coverage stays on src/, modules/*/src/, plugins/ and project scripts.
    ignores: [
      'dist/**',
      'android/**',
      'modules/*/android/build/**',
      'mockup/**',
      'scripts/data/**',
    ],
  },
]);
