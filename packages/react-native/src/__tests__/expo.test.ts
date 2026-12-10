import fs from 'fs';
import path from 'path';

import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

// What the app's Metro bundle would hold: each subset of STIX Two Math as an
// asset module ID. expo-asset is mocked to turn an ID into a URI, and
// expo/fetch to read the file the URI names from disk.
const SUBSETS = path.join(__dirname, '../../../fonts/subsets/stix-two-math');
const assets = {
  base: 1,
  'trig-geometry': 2,
  calculus: 3,
  'linear-algebra': 4,
  'sets-logic': 5,
};
const groupOf = (id: number): string | undefined =>
  Object.entries(assets).find(([, asset]) => asset === id)?.[0];

const fromModule = vi.fn((id: number) => ({
  uri: `http://localhost:8081/assets/${groupOf(id)}.woff`,
}));
vi.mock('expo-asset', () => ({ Asset: { fromModule } }));

const fetch = vi.fn(async (uri: string) => {
  const file = path.join(SUBSETS, path.basename(uri));
  if (!fs.existsSync(file)) {
    return { ok: false, status: 404 };
  }
  const data = fs.readFileSync(file);
  return {
    ok: true,
    status: 200,
    arrayBuffer: async (): Promise<ArrayBuffer> => {
      const buffer = new ArrayBuffer(data.byteLength);
      new Uint8Array(buffer).set(data);
      return buffer;
    },
  };
});
vi.mock('expo/fetch', () => ({ fetch }));

const { loadMathFont } = await import('../expo');

beforeEach(() => {
  fromModule.mockClear();
  fetch.mockClear();
});

const canDraw = async (
  fontData: Awaited<ReturnType<typeof loadMathFont>>,
  tex: string,
): Promise<boolean> => {
  const missing: string[] = [];
  Typesetter.typeset(Tex.parse(tex), {
    fontData,
    baseFontSize: 60,
    mathStyle: Typesetter.MathStyle.Display,
    cramped: false,
    renderMode: Typesetter.RenderMode.Static,
    operators: Tex.operators,
    recordMissingGlyph: (char) => missing.push(char),
  });
  return missing.length === 0;
};

describe('loadMathFont', () => {
  test('loads the base subset by default', async () => {
    const fontData = await loadMathFont(assets);
    expect(fromModule.mock.calls).toEqual([[1]]);
    expect(fetch.mock.calls).toEqual([
      ['http://localhost:8081/assets/base.woff'],
    ]);
    // The subsets' own family name, which the license has them renamed to.
    expect(fontData.fontFamily).toEqual(fontData.font.familyName);
    expect(await canDraw(fontData, 'x+1')).toBe(true);
    expect(await canDraw(fontData, '\\theta')).toBe(false);
  });

  test('loads the groups it’s given, as well as the base subset', async () => {
    const fontData = await loadMathFont(assets, ['trig-geometry']);
    expect(fetch.mock.calls.map(([uri]) => path.basename(uri)).sort()).toEqual([
      'base.woff',
      'trig-geometry.woff',
    ]);
    expect(await canDraw(fontData, '\\theta+1')).toBe(true);
  });

  test('names a subset that fails to fetch', async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 500 });
    await expect(loadMathFont(assets)).rejects.toThrow(
      `Couldn't load the "base" font subset: Couldn't fetch http://localhost:8081/assets/base.woff: 500`,
    );
  });

  test('names a group the font has no subset for', async () => {
    await expect(
      loadMathFont({ base: assets.base }, ['calculus']),
    ).rejects.toThrow(
      `Couldn't load the "calculus" font subset: The font has no subset for this group`,
    );
  });
});
