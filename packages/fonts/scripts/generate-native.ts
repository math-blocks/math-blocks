// Writes native/, the `@math-blocks/fonts/native` entries for React Native,
// from the fonts in src/fonts.generated.ts and the glyph groups in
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

const files = renderNativeAssets(FONT_FOLDERS, groups);
const dir = path.join(PACKAGE, 'native');
// Start from an empty folder, so that a removed font's entry goes too.
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
for (const [file, contents] of Object.entries(files)) {
  fs.writeFileSync(path.join(dir, file), contents);
}
console.log(`wrote ${Object.keys(files).length} files to native/`);
