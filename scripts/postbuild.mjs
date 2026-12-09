/**
 * Post-build step for dual (ESM/CJS) packaging.
 *
 * TypeScript emits both builds as plain `.js` files, but Node decides how to
 * interpret a `.js` file by the nearest `package.json` "type" field. Without
 * markers, the ESM output triggers MODULE_TYPELESS_PACKAGE_JSON warnings and
 * gets re-parsed heuristically on every import.
 *
 * This script writes module-type marker files into each output directory:
 *   - lib/esm/package.json -> { "type": "module" }
 *   - lib/cjs/package.json -> { "type": "commonjs" }
 */
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

const markers = [
  ['lib/esm', { type: 'module' }],
  ['lib/cjs', { type: 'commonjs' }],
];

for (const [dir, content] of markers) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify(content, null, 2) + '\n');
  console.log(`postbuild: wrote ${dir}/package.json (${content.type})`);
}
