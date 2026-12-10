const { withAppBuildGradle } = require('expo/config-plugins');

const applySigning = "apply from: new File(rootProject.projectDir, '../config/android-release-signing.gradle')";

function configureBuildGradle(source) {
  if (source.includes(applySigning)) return source;
  const defaultReleaseSigning = /(\brelease\s*\{\r?\n)(?:[ \t]*\/\/[^\r\n]*\r?\n)*[ \t]*signingConfig signingConfigs\.debug\r?\n/;
  if (!defaultReleaseSigning.test(source)) throw new Error('Review the Android release signing block after the Expo template change.');
  return source.replace(defaultReleaseSigning, '$1') + '\n' + applySigning + '\n';
}

module.exports = (config) => withAppBuildGradle(config, (mod) => {
  mod.modResults.contents = configureBuildGradle(mod.modResults.contents);
  return mod;
});

module.exports.configureBuildGradle = configureBuildGradle;
