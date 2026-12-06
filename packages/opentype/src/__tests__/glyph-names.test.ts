import crypto from 'crypto';

import { loadFont } from '../test-util';

import glyphNames from './glyph-names.json';

// glyph-names.json holds, for each font in assets/, the number of glyphs and
// the SHA-256 of its glyph names (in GID order, joined with '\n') as fontTools
// reports them.
//
// To regenerate it, run this from the repo root:
//
// python3 -c "
// import glob, hashlib, json, os
// from fontTools.ttLib import TTFont
// out = {}
// for p in sorted(glob.glob('assets/*.otf')):
//     order = TTFont(p).getGlyphOrder()
//     out[os.path.basename(p)] = {'count': len(order),
//         'sha256': hashlib.sha256('\n'.join(order).encode()).hexdigest()}
// print(json.dumps(out, indent=2))
// " > packages/opentype/src/__tests__/glyph-names.json

// A few names per font, by GID, so a failure points at something readable.
const KNOWN_NAMES: Record<string, Record<number, string>> = {
  'PennstanderMath-Regular.otf': { 0: '.notdef', 14: 'comma' },
  'STIX2Math.otf': {
    0: '.notdef',
    29: 'Agrave',
    30: 'Aacute',
    31: 'Acircumflex',
  },
  'latinmodern-math.otf': {
    0: '.notdef',
    12: 'plus',
    14: 'hyphen',
    61: 'backslash',
  },
  'texgyrebonum-math.otf': { 0: '.notdef', 12: 'plus', 14: 'hyphen' },
  'texgyrepagella-math.otf': { 0: '.notdef', 12: 'plus', 14: 'hyphen' },
  'texgyreschola-math.otf': { 0: '.notdef', 12: 'plus', 14: 'hyphen' },
  'texgyretermes-math.otf': { 0: '.notdef', 12: 'plus', 14: 'hyphen' },
};

const FONT_FILES = Object.keys(glyphNames) as (keyof typeof glyphNames)[];

describe('glyph names', () => {
  test('every font in the fixture has known names', () => {
    expect(Object.keys(KNOWN_NAMES).sort()).toEqual([...FONT_FILES].sort());
  });

  describe.each(FONT_FILES)('%s', (file) => {
    test('known glyph names match fontTools', async () => {
      const font = await loadFont(file);

      for (const [gid, name] of Object.entries(KNOWN_NAMES[file])) {
        expect([gid, font.getGlyph(Number(gid)).name]).toEqual([gid, name]);
      }
    });

    test('every glyph name matches fontTools', async () => {
      const font = await loadFont(file);
      const { count, sha256 } = glyphNames[file];

      const names: string[] = [];
      for (let gid = 0; gid < count; gid++) {
        const name = font.getGlyph(gid).name;
        expect(typeof name).toBe('string');
        expect(name).not.toEqual('');
        names.push(name);
      }

      const hash = crypto
        .createHash('sha256')
        .update(names.join('\n'))
        .digest('hex');
      expect(hash).toEqual(sha256);
    });
  });
});
