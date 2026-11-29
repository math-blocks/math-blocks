import crypto from 'crypto';

import { loadFont } from '../test-util';

import glyphNames from './glyph-names.json';

// glyph-names.json holds, for each font in assets/, the number of glyphs and
// the SHA-256 of its glyph names (in GID order, joined with '\n') as fontTools
// reports them. `flex` lists the glyphs whose charstrings use the flex
// operators, by GID, with fontTools' names for them. getGlyph throws on those
// until the parser supports flex
// (https://github.com/math-blocks/math-blocks/issues/781), so the test uses
// the names listed here for them instead.
//
// To regenerate it, run this from the repo root:
//
// python3 -c "
// import glob, hashlib, json, os
// from fontTools.ttLib import TTFont
// out = {}
// for p in sorted(glob.glob('assets/*.otf')):
//     f = TTFont(p)
//     order = f.getGlyphOrder()
//     charStrings = f['CFF '].cff.topDictIndex[0].CharStrings
//     flex = {}
//     for gid, name in enumerate(order):
//         cs = charStrings[name]
//         cs.decompile()
//         if any(isinstance(op, str) and 'flex' in op for op in cs.program):
//             flex[str(gid)] = name
//     entry = {'count': len(order),
//         'sha256': hashlib.sha256('\n'.join(order).encode()).hexdigest()}
//     if flex:
//         entry['flex'] = flex
//     out[os.path.basename(p)] = entry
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
      const entry: {
        readonly count: number;
        readonly sha256: string;
        readonly flex?: Readonly<Record<string, string>>;
      } = glyphNames[file];
      const { count, sha256, flex = {} } = entry;

      const getName = (gid: number): string => {
        try {
          return font.getGlyph(gid).name;
        } catch (e) {
          // TODO: remove this once the parser supports the flex operators.
          // See https://github.com/math-blocks/math-blocks/issues/781.
          if (
            e instanceof Error &&
            /^Unrecognized operator: 12 3[4-7]$/.test(e.message) &&
            gid in flex
          ) {
            return flex[gid];
          }
          throw e;
        }
      };

      const names: string[] = [];
      for (let gid = 0; gid < count; gid++) {
        const name = getName(gid);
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
