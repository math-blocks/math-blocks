// Writes native/index.js and native/index.d.ts, the `@math-blocks/fonts/native`
// entry, from the fonts in src/fonts.generated.ts and the glyph groups in
// @math-blocks/opentype. Run it after adding a font or a glyph group:
//
//   pnpm --filter @math-blocks/fonts generate-native
import fs from 'fs';
import path from 'path';

import { FONT_FOLDERS } from '../src/fonts.generated';
import { renderNativeAssets } from '../src/native-assets';

const PACKAGE = path.join(import.meta.dirname, '..');

const groups = (
  JSON.parse(
    fs.readFileSync(
      path.join(PACKAGE, '../opentype/src/glyph-groups.json'),
      'utf8',
    ),
  ) as { groups: { name: string }[] }
).groups.map((group) => group.name);

const { js, dts } = renderNativeAssets(FONT_FOLDERS, groups);
const dir = path.join(PACKAGE, 'native');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'index.js'), js);
fs.writeFileSync(path.join(dir, 'index.d.ts'), dts);
console.log('wrote native/index.js and native/index.d.ts');
