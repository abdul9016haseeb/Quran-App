const {
  withAndroidColors,
  withAndroidStyles,
  withDangerousMod,
  withMainActivity,
  withMainApplication,
} = require('@expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const BRAND_GREEN = '#0B5D3B';
const PLUGIN_DIR = path.dirname(module.filename);
const TEMPLATE_DIR = path.join(PLUGIN_DIR, 'templates');

const BRANDED_SPLASH_XML = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="@color/splashscreen_background"/>
  <item
      android:width="288dp"
      android:height="288dp"
      android:gravity="center"
      android:drawable="@drawable/splashscreen_logo"/>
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
 * Renders a tracked Kotlin template for the configured application package.
 * Throws instead of emitting a file that would not compile.
 */
function renderTemplate(fileName, packageName) {
  const templatePath = path.join(TEMPLATE_DIR, fileName);
  const source = fs.readFileSync(templatePath, 'utf8');
  const packageLine = /^package [\w.]+$/m;
  if (!packageLine.test(source)) {
    throw new Error(
      `withBrandedSplash: ${templatePath} has no "package ..." line; refusing to generate it.`,
    );
  }
  return source.replace(packageLine, `package ${packageName}`);
}

/**
 * Registers BrandSplashPackage in MainApplication.kt exactly once.
 * `expo prebuild` regenerates the file, so this must be re-applied every time.
 */
function ensureBrandSplashPackage(contents) {
  if (contents.includes('BrandSplashPackage()')) {
    return contents;
  }
  const anchor = /PackageList\(this\)\.packages\.apply\s*\{/;
  if (!anchor.test(contents)) {
    throw new Error(
      'withBrandedSplash: cannot find "PackageList(this).packages.apply {" in MainApplication.kt. ' +
        'Register add(BrandSplashPackage()) manually before building.',
    );
  }
  return contents.replace(anchor, (match) => `${match}\n          add(BrandSplashPackage())`);
}

/**
 * Resolves the application package. A missing `android.package` would silently
 * generate the splash sources into the wrong directory, so fail loudly instead.
 */
function resolvePackageName(config) {
  const packageName = config.android?.package;
  if (typeof packageName !== 'string' || packageName.trim() === '') {
    throw new Error(
      'withBrandedSplash: app.json has no "expo.android.package"; refusing to guess the package for the native splash sources.',
    );
  }
  return packageName;
}

/**
 * Removes a generated `setTheme(R.style.AppTheme)` call from MainActivity.kt.
 * The branded template already omits it; this defensive strip keeps the white
 * flash from returning if the template is refreshed from a stock prebuild.
 */
function stripAppThemeSetter(contents) {
  return contents
    .split('\n')
    .filter((line) => !/^\s*setTheme\(R\.style\.AppTheme\)\s*;?\s*$/.test(line))
    .join('\n');
}

/**
 * Writes the tracked BrandSplashModule.kt into the generated Android project.
 * The splash overlay itself lives in the MainActivity template.
 */
function writeBrandSplashModule(projectRoot, packageName) {
  const javaDir = path.join(projectRoot, 'app/src/main/java', ...packageName.split('.'));
  fs.mkdirSync(javaDir, { recursive: true });
  fs.writeFileSync(
    path.join(javaDir, 'BrandSplashModule.kt'),
    renderTemplate('BrandSplashModule.kt', packageName),
    'utf8',
  );
  return javaDir;
}

/**
 * Makes assets/splash-icon.png the only `splashscreen_logo` drawable, so a
 * placeholder or older density-specific copy cannot override it.
 */
function writeSplashLogo(appRoot, resDir) {
  for (const dir of fs.readdirSync(resDir)) {
    if (!dir.startsWith('drawable')) continue;
    for (const file of fs.readdirSync(path.join(resDir, dir))) {
      if (path.parse(file).name === 'splashscreen_logo') {
        fs.rmSync(path.join(resDir, dir, file));
      }
    }
  }
  const targetDir = path.join(resDir, 'drawable-nodpi');
  fs.mkdirSync(targetDir, { recursive: true });
  fs.copyFileSync(
    path.join(appRoot, 'assets', 'splash-icon.png'),
    path.join(targetDir, 'splashscreen_logo.png'),
  );
}

/**
 * Configures the Android startup splash from tracked sources of truth:
 * - theme/drawable colours (API < 31 window background, API 31+ icon)
 * - MainActivity overlay (logo + spinner, dismissed from JS)
 * - BrandSplash native module and its package registration
 *
 * Never hand-edit android/ for these files; edit plugins/templates/ instead.
 */
module.exports = function withBrandedSplash(config) {
  const packageName = resolvePackageName(config);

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
    modConfig.modResults.contents = stripAppThemeSetter(
      renderTemplate('MainActivity.kt', packageName),
    );
    return modConfig;
  });

  config = withMainApplication(config, (modConfig) => {
    modConfig.modResults.contents = ensureBrandSplashPackage(
      modConfig.modResults.contents,
    );
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    (modConfig) => {
      const projectRoot = modConfig.modRequest.platformProjectRoot;
      writeBrandSplashModule(projectRoot, packageName);

      const drawableDir = path.join(projectRoot, 'app/src/main/res/drawable');
      fs.mkdirSync(drawableDir, { recursive: true });
      fs.writeFileSync(
        path.join(drawableDir, 'branded_splash.xml'),
        BRANDED_SPLASH_XML,
        'utf8',
      );
      writeSplashLogo(
        modConfig.modRequest.projectRoot,
        path.join(projectRoot, 'app/src/main/res'),
      );

      const v31Dir = path.join(projectRoot, 'app/src/main/res/values-v31');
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

module.exports.renderTemplate = renderTemplate;
module.exports.resolvePackageName = resolvePackageName;
module.exports.stripAppThemeSetter = stripAppThemeSetter;
module.exports.ensureBrandSplashPackage = ensureBrandSplashPackage;
module.exports.writeBrandSplashModule = writeBrandSplashModule;
module.exports.writeSplashLogo = writeSplashLogo;
