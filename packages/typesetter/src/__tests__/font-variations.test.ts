import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { Font } from '@math-blocks/opentype';

import { MathStyle, RenderMode } from '../enums';
import { typeset } from '../typeset';

import type * as SceneGraph from '../scene-graph';
import type { Context } from '../types';

const b = Editor.builders;
const chars = (text: string): Editor.types.CharAtom[] =>
  [...text].map((c) => b.char(c));

const ASSETS = path.join(__dirname, '../../../../assets');
const load = async (file: string): Promise<Font> =>
  parse(new Blob([fs.readFileSync(path.join(ASSETS, file))]));

let pennstander: Font;
let stix: Font;

beforeAll(async () => {
  pennstander = await load('PennstanderMathVF.ttf');
  stix = await load('STIX2Math.otf');
});

const makeContext = (
  font: Font,
  fontVariations?: Record<string, number>,
): Context => ({
  fontData: getFontData(font, 'Test'),
  fontVariations,
  baseFontSize: 64,
  mathStyle: MathStyle.Display,
  cramped: false,
  renderMode: RenderMode.Static,
  operators: [],
});

const flatten = (node: SceneGraph.Node): SceneGraph.Node[] =>
  node.type === 'group' ? [node, ...node.children.flatMap(flatten)] : [node];

const glyphsOf = (scene: SceneGraph.Scene): SceneGraph.Glyph[] =>
  flatten(scene.content).filter(
    (node): node is SceneGraph.Glyph => node.type === 'char',
  );

const fractionRule = (scene: SceneGraph.Scene): SceneGraph.Line => {
  const line = flatten(scene.content).find(
    (node): node is SceneGraph.Line => node.type === 'line',
  );
  if (!line) {
    throw new Error('no fraction rule');
  }
  return line;
};

describe('fontVariations', () => {
  const row = b.row([...chars('wx+'), b.frac(chars('1'), chars('2'))]);

  test('draws a variable font at the location', () => {
    const regular = typeset(row, makeContext(pennstander));
    const black = typeset(row, makeContext(pennstander, { wght: 900 }));
    expect(black.width).toBeGreaterThan(regular.width);
    expect(fractionRule(black).thickness).toBeGreaterThan(
      fractionRule(regular).thickness,
    );
    // Every glyph is drawn from the font at that location.
    const located = pennstander.atLocation({ wght: 900 });
    for (const glyph of glyphsOf(black)) {
      expect(glyph.glyph.fontData.font).toBe(located);
      expect(glyph.glyph.fontData.fontFamily).toBe('Test');
    }
  });

  test('keeps the font where it is on the axes it leaves out', () => {
    const slanted = pennstander.atLocation({ MLNT: 0 });
    const scene = typeset(row, makeContext(slanted, { wght: 900 }));
    expect(glyphsOf(scene)[0].glyph.fontData.font.location).toEqual({
      ...slanted.location,
      wght: 900,
    });
  });

  test("changes nothing at the font's own location, with unknown axes, or in a static font", () => {
    const regular = typeset(row, makeContext(pennstander));
    const locations: Record<string, number>[] = [
      {},
      { wght: 400 },
      { XXXX: 1 },
    ];
    for (const fontVariations of locations) {
      const scene = typeset(row, makeContext(pennstander, fontVariations));
      expect(scene).toEqual(regular);
      expect(glyphsOf(scene)[0].glyph.fontData.font).toBe(pennstander);
    }
    expect(typeset(row, makeContext(stix, { wght: 900 }))).toEqual(
      typeset(row, makeContext(stix)),
    );
  });
});
