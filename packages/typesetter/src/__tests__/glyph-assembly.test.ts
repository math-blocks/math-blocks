import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { layoutAssembly } from '../glyph-assembly';
import { typesetDelimited } from '../typesetters/delimited';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { GlyphAssembly } from '../glyph-assembly';
import type { Context, HBox, Node, VBox } from '../types';

const part = (
  glyphID: number,
  fullAdvance: number,
  startConnectorLength: number,
  endConnectorLength: number,
  extender = false,
): GlyphAssembly['partRecords'][number] => ({
  glyphID,
  fullAdvance,
  startConnectorLength,
  endConnectorLength,
  partsFlags: extender ? 1 : 0,
});

const BOTTOM = 1;
const EXTENDER = 2;
const TOP = 3;

const assembly: GlyphAssembly = {
  italicsCorrection: { value: 0, deviceOffset: 0 },
  partRecords: [
    part(BOTTOM, 1000, 0, 300),
    part(EXTENDER, 500, 500, 500, true),
    part(TOP, 600, 300, 0),
  ],
};

describe('layoutAssembly', () => {
  test('leaves out the extender when the other parts are tall enough', () => {
    const layout = layoutAssembly(assembly, 100, 1400);
    expect(layout.glyphIDs).toEqual([BOTTOM, TOP]);
    // The one joint overlaps by 1600 - 1400 = 200.
    expect(layout.offsets).toEqual([0, 800]);
    expect(layout.height).toBe(1400);
  });

  test('repeats the extender the fewest times that reach the target', () => {
    const layout = layoutAssembly(assembly, 100, 3000);
    // With 3 extenders the assembly is at most 3100 - 4 × 100 = 2700 tall,
    // with 4 it can reach 3600 - 5 × 100 = 3100.
    expect(layout.glyphIDs).toEqual([
      BOTTOM,
      EXTENDER,
      EXTENDER,
      EXTENDER,
      EXTENDER,
      TOP,
    ]);
    // Every joint overlaps by (3600 - 3000) / 5 = 120.
    expect(layout.offsets).toEqual([0, 880, 1260, 1640, 2020, 2400]);
    expect(layout.height).toBe(3000);
  });

  test("doesn't overlap the parts by more than their connectors", () => {
    const layout = layoutAssembly(assembly, 100, 500);
    expect(layout.glyphIDs).toEqual([BOTTOM, TOP]);
    expect(layout.height).toBe(1300);
  });

  test('stops at its tallest when there are no extenders', () => {
    const noExtenders: GlyphAssembly = {
      ...assembly,
      partRecords: [part(BOTTOM, 1000, 0, 300), part(TOP, 600, 300, 0)],
    };
    const layout = layoutAssembly(noExtenders, 100, 5000);
    expect(layout.height).toBe(1500);
  });

  test('overlaps by the minimum only where the connectors allow it', () => {
    const layout = layoutAssembly(assembly, 400, 2000);
    // The joints next to the bottom and top parts allow at most 300 of
    // overlap, so they overlap by 300. The joints between extenders allow
    // 500, so they overlap by at least 400 and each extender adds at most
    // 100: it takes 6 of them to reach 2000.
    expect(layout.glyphIDs).toEqual([
      BOTTOM,
      ...Array<number>(6).fill(EXTENDER),
      TOP,
    ]);
    expect(layout.height).toBe(2000);
  });
});

describe('makeDelimiter', () => {
  let fontData: FontData;

  beforeAll(async () => {
    const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
    const font = await parse(new Blob([fs.readFileSync(fontPath)]));
    fontData = getFontData(font, 'STIX2');
  });

  const makeContext = (): Context => ({
    fontData,
    baseFontSize: 60,
    mathStyle: MathStyle.Display,
    cramped: false,
    renderMode: RenderMode.Static,
    operators: [],
  });

  // An empty box with the given dimensions.
  const makeBox = (height: number, depth: number, context: Context): HBox => {
    const box: Mutable<HBox> = Layout.makeStaticHBox([], context);
    box.width = 100;
    box.height = height;
    box.depth = depth;
    return box;
  };

  const sum = { value: 'sum', strict: true } as const;
  const radical = { value: 'sum', strict: true, radical: true } as const;
  const both = { value: 'both', strict: true } as const;

  test('uses a size variant when the largest one is big enough', () => {
    const context = makeContext();
    const surd = Layout.makeDelimiter(
      '√',
      makeBox(30, 10, context),
      radical,
      context,
    );
    expect(surd.type).not.toBe('VBox');
    const paren = Layout.makeDelimiter(
      '(',
      makeBox(30, 10, context),
      { value: 'both', strict: false },
      context,
    );
    expect(paren.type).not.toBe('VBox');
  });

  test('builds a surd taller than its largest variant from its assembly', () => {
    const context = makeContext();
    const box = makeBox(200, 150, context);
    const surd = Layout.makeDelimiter('√', box, radical, context) as VBox;

    expect(surd.type).toBe('VBox');
    // The parts alternate with the kerns between them.
    expect(surd.content.filter((node) => node.type === 'Glyph').length).toBe(
      (surd.content.length + 1) / 2,
    );
    const { constants } = fontData.font.math;
    const target =
      350 +
      60 * (constants.radicalVerticalGap + constants.radicalRuleThickness);
    expect(surd.height + surd.depth).toBeGreaterThanOrEqual(target - 0.01);
    // It's centered on the box.
    expect(Layout.getHeight(surd) - Layout.getDepth(surd)).toBeCloseTo(
      200 - 150,
    );
  });

  test("doesn't add the radical gap and rule to other 'sum' delimiters", () => {
    // Matrix delimiters use 'sum' sizing too, but have no rule to cover.
    const context = makeContext();
    const box = makeBox(200, 150, context);
    const bracket = Layout.makeDelimiter('[', box, sum, context) as VBox;

    expect(bracket.type).toBe('VBox');
    // Without the radical allowance it's as tall as the box, give or take
    // the difference between the parts' ink and their advances.
    expect(bracket.height + bracket.depth).toBeCloseTo(350, 0);
    expect(Layout.getHeight(bracket) - Layout.getDepth(bracket)).toBeCloseTo(
      200 - 150,
    );
  });

  test('centers a tall delimiter on the math axis', () => {
    const context = makeContext();
    const box = makeBox(200, 150, context);
    const paren = Layout.makeDelimiter('(', box, both, context) as VBox;

    expect(paren.type).toBe('VBox');
    expect(Layout.getHeight(paren)).toBeGreaterThan(200 - 0.01);
    expect(Layout.getDepth(paren)).toBeGreaterThan(150 - 0.01);
    const axis = 60 * fontData.font.math.constants.axisHeight;
    expect((Layout.getHeight(paren) - Layout.getDepth(paren)) / 2).toBeCloseTo(
      axis,
    );
  });

  test('marks a pending assembly as pending as a whole', () => {
    const context = makeContext();
    const node = Editor.builders.delimited(
      [Editor.builders.char('x')],
      Editor.builders.char('('),
      Editor.builders.char(')', true),
    );
    const delimited = typesetDelimited(
      () => makeBox(200, 150, context),
      node,
      context,
    );
    if (delimited.content.type !== 'static') {
      throw new Error('Expected static content');
    }
    const [open, , close] = delimited.content.nodes as VBox[];

    expect(open.pending).toBeFalsy();
    expect(close.pending).toBe(true);
    // The parts aren't dimmed one by one, so their overlaps don't look
    // darker.
    expect(
      close.content.some((part: Node) => part.type === 'Glyph' && part.pending),
    ).toBe(false);
  });
});
