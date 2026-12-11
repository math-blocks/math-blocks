import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import { typeset } from '../typeset';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context } from '../types';
import type { CursorBox, Scene } from '../scene-graph';

const b = Editor.builders;
const chars = (text: string): Editor.types.CharAtom[] =>
  [...text].map((c) => b.char(c));

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

const typesetWith = (
  row: Editor.types.CharRow,
  selection: Editor.Selection | undefined,
): Scene => {
  const context: Context = {
    fontData,
    baseFontSize: 64,
    mathStyle: MathStyle.Display,
    cramped: false,
    renderMode: RenderMode.Dynamic,
    selection,
    operators: [],
  };
  return typeset(row, context, { showCursor: true });
};

const { makeSelection, makeRangeSelection } = Editor.SelectionUtils;

const caretAt = (
  row: Editor.types.CharRow,
  path: readonly number[],
  offset: number,
): CursorBox => {
  const { cursor } = typesetWith(row, makeSelection(path, offset));
  if (!cursor) {
    throw new Error('No cursor');
  }
  return cursor;
};

const edgesOf = (
  row: Editor.types.CharRow,
  selection: Editor.Selection,
): { readonly start: CursorBox; readonly end: CursorBox } => {
  const { selectionStart: start, selectionEnd: end } = typesetWith(
    row,
    selection,
  );
  if (!start || !end) {
    throw new Error('No selection edges');
  }
  return { start, end };
};

describe('scene.selectionStart and scene.selectionEnd', () => {
  const row = b.row(chars('2x+5=10'));

  test("are null when there's no selection", () => {
    const scene = typesetWith(row, undefined);
    expect(scene.selectionStart).toBeNull();
    expect(scene.selectionEnd).toBeNull();
  });

  test('are null when the selection is collapsed', () => {
    const scene = typesetWith(row, makeSelection([], 3));
    expect(scene.selectionStart).toBeNull();
    expect(scene.selectionEnd).toBeNull();
  });

  test('are at the carets at either end of a selection in one row', () => {
    const { start, end } = edgesOf(row, makeRangeSelection([], 1, [], 5));
    const at1 = caretAt(row, [], 1);
    const at5 = caretAt(row, [], 5);
    expect(start.x).toBeCloseTo(at1.x);
    expect(end.x).toBeCloseTo(at5.x);
    expect(start.width).toBe(at1.width);
    // A highlight is never shorter than the cursor, and both edges are as
    // tall as the highlight.
    expect(start.y).toBeLessThanOrEqual(at1.y);
    expect(start.height).toBeGreaterThanOrEqual(at1.height);
    expect(end.y).toBe(start.y);
    expect(end.height).toBe(start.height);
  });

  test("don't depend on which way the selection was made", () => {
    const forwards = edgesOf(row, makeRangeSelection([], 1, [], 5));
    const backwards = edgesOf(row, makeRangeSelection([], 5, [], 1));
    expect(backwards).toEqual(forwards);
  });

  test("are at a fraction's sides when the selection widens to it", () => {
    const frac = b.row([
      ...chars('x='),
      b.frac(chars('a'), chars('b')),
      b.char('+'),
    ]);
    // From inside the numerator to after the '+' selects the whole fraction.
    const { start, end } = edgesOf(frac, makeRangeSelection([2, 0], 1, [], 4));
    const beforeFrac = caretAt(frac, [], 2);
    const afterPlus = caretAt(frac, [], 4);
    expect(start.x).toBeCloseTo(beforeFrac.x);
    expect(end.x).toBeCloseTo(afterPlus.x);
    // The highlight covers the whole fraction, so it's taller than a caret.
    expect(start.y).toBeLessThan(beforeFrac.y);
    expect(start.y + start.height).toBeGreaterThan(
      beforeFrac.y + beforeFrac.height,
    );
  });

  test('are in scene coordinates inside a superscript', () => {
    // x^{23} with "23" selected.
    const math = b.row([b.char('x'), b.subsup(undefined, chars('23'))]);
    // path: node 1 (the subsup), row 1 (the superscript)
    const { start, end } = edgesOf(
      math,
      makeRangeSelection([1, 1], 0, [1, 1], 2),
    );
    const supStart = caretAt(math, [1, 1], 0);
    const supEnd = caretAt(math, [1, 1], 2);
    const main = caretAt(math, [], 0);
    expect(start.x).toBeCloseTo(supStart.x);
    expect(end.x).toBeCloseTo(supEnd.x);
    expect(start.y).toBeCloseTo(supStart.y);
    expect(start.height).toBeCloseTo(supStart.height);
    // The superscript is raised and smaller than the main row.
    expect(start.y).toBeLessThan(main.y);
    expect(start.height).toBeLessThan(main.height);
  });
});
