const {
  withAndroidColors,
  withAndroidStyles,
  withDangerousMod,
  withMainActivity,
} = require('@expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const BRAND_GREEN = '#0B5D3B';

const BRANDED_SPLASH_XML = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="@color/splashscreen_background"/>
  <item>
    <bitmap android:gravity="center" android:src="@drawable/splashscreen_logo"/>
  </item>
</layer-list>
`;

const VALUES_V31_STYLES_XML = `<resources xmlns:tools="http://schemas.android.com/tools">
  <style name="Theme.App.SplashScreen" parent="AppTheme">
    <item name="android:windowBackground">@drawable/branded_splash</item>
    <item name="android:statusBarColor">@color/splashscreen_background</item>
    <item name="android:navigationBarColor">@color/splashscreen_background</item>
    <item name="android:windowSplashScreenBackground">@color/splashscreen_background</item>
    <item name="android:windowSplashScreenAnimatedIcon">@mipmap/ic_launcher</item>
  </style>
</resources>
`;

/**
 * Configures Android's native splash screen with #0B5D3B + centered logo
 * across both API <31 (windowBackground = @drawable/branded_splash) and
 * API 31+ (windowSplashScreenAnimatedIcon = @mipmap/ic_launcher), keeping
 * the logo continuously visible under MainActivity's integrated spinner.
 */
module.exports = function withBrandedSplash(config) {
  config = withAndroidColors(config, (modConfig) => {
    const colors = modConfig.modResults.resources.color ?? [];
    const setColor = (name, value) => {
      const existing = colors.find((entry) => entry.$?.name === name);
      if (existing) {
        existing._ = value;
      } else {
        colors.push({ $: { name }, _: value });
      }
    };
    setColor('splashscreen_background', BRAND_GREEN);
    setColor('activityBackground', BRAND_GREEN);
    setColor('iconBackground', BRAND_GREEN);
    modConfig.modResults.resources.color = colors;
    return modConfig;
  });

  config = withAndroidStyles(config, (modConfig) => {
    const styles = modConfig.modResults.resources.style ?? [];
    const splashTheme = styles.find(
      (entry) => entry.$?.name === 'Theme.App.SplashScreen',
    );
    if (splashTheme?.item) {
      const setItem = (name, value) => {
        const existing = splashTheme.item.find((entry) => entry.$?.name === name);
        if (existing) {
          existing._ = value;
        } else {
          splashTheme.item.push({ $: { name }, _: value });
        }
      };
      setItem('android:windowBackground', '@drawable/branded_splash');
      setItem('android:statusBarColor', '@color/splashscreen_background');
      setItem('android:navigationBarColor', '@color/splashscreen_background');
    }
    return modConfig;
  });

  config = withMainActivity(config, (modConfig) => {
    // Do not switch to a white AppTheme in onCreate when expo-splash-screen is absent.
    modConfig.modResults.contents = modConfig.modResults.contents.replace(
      /\s*setTheme\(R\.style\.AppTheme\);?\n?/,
      '\n',
    );
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    (modConfig) => {
      const drawableDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app/src/main/res/drawable',
      );
      fs.mkdirSync(drawableDir, { recursive: true });
      fs.writeFileSync(
        path.join(drawableDir, 'branded_splash.xml'),
        BRANDED_SPLASH_XML,
        'utf8',
      );

      const v31Dir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app/src/main/res/values-v31',
      );
      fs.mkdirSync(v31Dir, { recursive: true });
      fs.writeFileSync(
        path.join(v31Dir, 'styles.xml'),
        VALUES_V31_STYLES_XML,
        'utf8',
      );
      return modConfig;
    },
  ]);

  return config;
};
