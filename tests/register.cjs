// Run app logic with its usual imports while replacing the native SQLite bridge.
const { readFileSync } = require('node:fs');
const { registerHooks } = require('node:module');
const { dirname, join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const ts = require('typescript');

const sourcePath = resolve(__dirname, '../src');
const sourceUrl = pathToFileURL(sourcePath).href + '/';
const anatomyData = join(dirname(require.resolve('react-native-body-parts-anatomy')), 'data', 'bodyRegions.generated.js');

// Test the production startup path, without development-only sample data.
globalThis.__DEV__ = false;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'expo-sqlite') return next(join(__dirname, 'support', 'sqlite.cjs'), context);
    // Load the installed anatomy package's real group slugs without its React Native UI.
    if (specifier === 'react-native-body-parts-anatomy') return next(anatomyData, context);
    if (specifier.startsWith('@/')) {
      const relative = specifier.slice(2);
      return next(join(sourcePath, relative.endsWith('.json') ? relative : `${relative}.ts`), context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(sourceUrl) || !url.endsWith('.ts')) return next(url, context);
    const source = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    return { format: 'commonjs', source, shortCircuit: true };
  },
});
