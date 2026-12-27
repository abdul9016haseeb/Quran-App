const {
  withAppBuildGradle,
  withGradleProperties,
} = require('@expo/config-plugins');

const TAJWEEDFORMER_MIN_SDK = '26';
const KEEP_CORE_SYMBOL_LINE = "keepDebugSymbols += ['**/libqlcore.so']";

/**
 * Configures Expo Android prebuild settings required by ai.quranlab:tajweedformer:
 * - Raises android.minSdkVersion to 26 (Android 8.0+)
 * - Preserves libqlcore.so intact so the Quran Lab Core integrity check passes
 */
module.exports = function withTajweedFormer(config) {
  config = withGradleProperties(config, (modConfig) => {
    const props = modConfig.modResults;
    const existing = props.find(
      (item) => item.type === 'property' && item.key === 'android.minSdkVersion',
    );
    if (existing) {
      existing.value = TAJWEEDFORMER_MIN_SDK;
    } else {
      props.push({
        type: 'property',
        key: 'android.minSdkVersion',
        value: TAJWEEDFORMER_MIN_SDK,
      });
    }
    return modConfig;
  });

  config = withAppBuildGradle(config, (modConfig) => {
    const contents = modConfig.modResults.contents;
    if (contents.includes('libqlcore.so')) {
      return modConfig;
    }
    modConfig.modResults.contents = contents.replace(
      /(useLegacyPackaging[^\n]*\n)/,
      `$1            ${KEEP_CORE_SYMBOL_LINE}\n`,
    );
    return modConfig;
  });

  return config;
};
