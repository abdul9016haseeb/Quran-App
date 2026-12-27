---
name: Android Native Build
description: Load when changing modules/** or plugins/**, Gradle, app.json native config, ABI selection, APK generation, adb install/logcat or Waydroid. Not for pure src/** TypeScript changes.
---

# Android Native Build

## Load only

`AGENTS.md` §2, §3 and §5, this skill, and the files you touch. `WORKFLOW.md` §2
holds the full device/ABI recipes — read the matching subsection, not the whole
document. `TESTING.md` §16–§19 holds native evidence; do not restart it.

## Classify before building

1. JS/TS/UI only → stop, use the `expo-rn-ui` skill. No Gradle.
2. `modules/*/src/**` only → `npm run verify` + module Kotlin compile.
3. `modules/*/android/**`, `plugins/**`, `app.json`, dependencies or manifests →
   native compile, then build only if packaging changed.
4. ABI/APK or device behaviour explicitly requested → build/install ladder below.

## Generated vs tracked

- `android/` and `ios/` are generated and gitignored. Never hand-edit them as a
  fix, and never assume an edit survives.
- Tracked sources of truth: `modules/<name>/` (local Expo modules),
  `plugins/*.js` (config plugins) and `plugins/templates/` (the splash
  `MainActivity.kt` / `BrandSplashModule.kt`).
- `plugins/withBrandedSplash.js` regenerates the splash theme, `MainActivity.kt`,
  `BrandSplashModule.kt` and the `BrandSplashPackage` registration.
- **After an Expo/RN upgrade, refresh `plugins/templates/MainActivity.kt` from a
  fresh prebuild and validate it before building.** The template pins the current
  RN 0.88 / Expo 58 activity scaffold; scaffold drift is not detected
  automatically.
- `plugins/withTajweedFormer.js` sets `android.minSdkVersion` 26 and keeps
  `libqlcore.so` symbols; `plugins/withBuildPerformance.js` owns the default ABI
  list.
- **`expo prebuild --clean` requires owner approval.** It deletes `android/`.
  Before any prebuild, confirm `withBrandedSplash` and `withTajweedFormer` are
  still listed in `app.json` `plugins`.

## Build and verify ladder

| Rung | Command |
|---|---|
| Module compile | `cd android && ./gradlew :tajweed-engine:compileDebugKotlin --offline` |
| App compile | `cd android && ./gradlew :app:compileDebugKotlin --offline` |
| Debug APK | `npm run apk:debug` (default two ABIs) |
| One-ABI APK | `TAMIL_QURAN_ARCHS=arm64-v8a npm run apk:debug` |
| Install + Metro link | `npm run device:install` then `npm start` |
| Logs | `npm run device:logcat` |

Report the highest rung reached. Do not build an APK to prove a TypeScript
change, and do not claim native verification from `tsc`/ESLint.

## ABI facts

- Debug: `arm64-v8a,x86_64` (phone + emulator, ~97 MB universal APK).
- Release: `arm64-v8a,armeabi-v7a` (`package.json`, not all four).
- A new ABI recompiles C++ for that ABI; reusing a built list is cached.
- `npm run android` replaces the universal APK with a single-ABI build; re-run
  `npm run apk:debug` before installing on the other target.
- A bare `./gradlew :app:assembleDebug` uses `gradle.properties`, not the device.

## Pitfalls to prevent

- Running `npm install` to clear a Gradle error: it deletes
  `node_modules/expo-modules-core/android/build` and forces a cold rebuild.
- Hand-editing `android/` after prebuild instead of fixing the plugin.
- Assuming Waydroid (x86_64, Android 13) proves ARM, thermal or release
  behaviour.
- Building an APK for a docs-only, skill-only or JS-only change.
- `npm run doctor` offline (fetches from the npm registry) or `npx expo lint`
  (broken here).
- Silent multi-ABI surprises: always state which ABI list was built.

## Device access

The scripts resolve `$ADB_SERIAL` → `$ANDROID_SERIAL` → the single attached
device, and refuse to guess when two are attached. Device installs, logcat tails,
emulator launches and Waydroid control happen only when the owner requests them.

## Stop and ask

Dependency or `minSdk` change, `expo prebuild --clean`, Gradle/AGP upgrade,
signing configuration, or a native change that cannot be verified without a
device.
