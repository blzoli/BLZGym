const fs = require('node:fs');
const path = require('node:path');

const packageRoot = path.dirname(require.resolve('react-native-body-parts-anatomy/package.json'));
const file = path.join(packageRoot, 'lib', 'module', 'BodySilhouette.js');
const source = fs.readFileSync(file, 'utf8');

// Anatomy 1.2.0 passes a web-only dependency array to Reanimated on native.
// Expo compiles worklets, so the reaction already captures reportZoom.
const reaction = /(runOnJS\(reportZoom\)\(current\);\s*}\s*}), \[reportZoom\]\);/;
const patched = source.replace(reaction, '$1);');
if (patched !== source) fs.writeFileSync(file, patched);
