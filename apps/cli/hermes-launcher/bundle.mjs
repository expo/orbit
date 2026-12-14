// Bundles the CLI (build/index.js) into one CommonJS file for hermesc.
// Usage: node hermes-launcher/bundle.mjs <outfile>
import { build } from 'esbuild';
import { createRequire } from 'module';
import path from 'path';

// ipa-resign and the CLI (src/api/pkcs12.ts) both use node-forge, and yarn can install a copy
// for each. Bundle only the one ipa-resign uses: a second copy is ~290 KB more bytecode.
const require = createRequire(import.meta.url);
const ipaResignPackage = require.resolve('ipa-resign/package.json');
const forgeDir = path.dirname(createRequire(ipaResignPackage).resolve('node-forge/package.json'));

await build({
  entryPoints: ['build/index.js'],
  outfile: process.argv[2],
  bundle: true,
  minify: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  // A native addon; ipa-resign also requires it indirectly at runtime.
  external: ['macos-export-certificate-and-key'],
  alias: { 'node-forge': forgeDir },
  logLevel: 'warning',
});
