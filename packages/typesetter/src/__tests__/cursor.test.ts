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
  showCursor = true,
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
  return typeset(row, context, { showCursor });
};

const { makeSelection, makeRangeSelection } = Editor.SelectionUtils;

// The scene's cursor, which is set whenever there's a selection.
const cursorOf = (
  row: Editor.types.CharRow,
  selection: Editor.Selection,
): CursorBox => {
  const { cursor } = typesetWith(row, selection);
  if (!cursor) {
    throw new Error('No cursor');
  }
  return cursor;
};

describe('scene.cursor', () => {
  const row = b.row(chars('2x+5=10'));

  test("is null when there's no selection", () => {
    expect(typesetWith(row, undefined).cursor).toBeNull();
  });

  test('moves right as the offset grows, from the start to the end', () => {
    const xs = [0, 1, 2, 3, 4, 5, 6, 7].map(
      (offset) => typesetWith(row, makeSelection([], offset)).cursor?.x ?? NaN,
    );
    for (let i = 1; i < xs.length; i++) {
      expect(xs[i]).toBeGreaterThan(xs[i - 1]);
    }
    const scene = typesetWith(row, makeSelection([], 0));
    const cursor = cursorOf(row, makeSelection([], 0));
    // The caret is centred on the pen position.
    expect(cursor.x + cursor.width / 2).toBeCloseTo(0);
    const end = cursorOf(row, makeSelection([], 7));
    expect(end.x + end.width / 2).toBeCloseTo(scene.width, 0);
  });

  test("is recorded even when the cursor isn't drawn", () => {
    const shown = typesetWith(row, makeSelection([], 3), true).cursor;
    const hidden = typesetWith(row, makeSelection([], 3), false).cursor;
    expect(hidden).toEqual(shown);
  });

  test('is in scene coordinates inside nested rows', () => {
    // x = a/b, with the cursor after the 'a' in the numerator.
    const frac = b.row([...chars('x='), b.frac(chars('a'), chars('b'))]);
    const inMain = cursorOf(frac, makeSelection([], 2));
    const atEnd = cursorOf(frac, makeSelection([], 3));
    // path: node 2 (the fraction), row 0 (the numerator)
    const inNumerator = cursorOf(frac, makeSelection([2, 0], 1));
    const inDenominator = cursorOf(frac, makeSelection([2, 1], 1));

    expect(inNumerator.x).toBeGreaterThan(inMain.x);
    expect(inNumerator.x).toBeLessThan(atEnd.x);
    // The numerator is above the main row and the denominator below it.
    expect(inNumerator.y).toBeLessThan(inMain.y);
    expect(inDenominator.y).toBeGreaterThan(inMain.y);
  });

  test("is at a selection's focus when selecting forwards", () => {
    const caretAt5 = cursorOf(row, makeSelection([], 5));
    const selection = makeRangeSelection([], 1, [], 5);
    const cursor = cursorOf(row, selection);
    expect(cursor.x).toBeCloseTo(caretAt5.x);
    expect(cursor.y).toBeCloseTo(caretAt5.y);
  });

  test("is at a selection's focus when selecting backwards", () => {
    const caretAt1 = cursorOf(row, makeSelection([], 1));
    const selection = makeRangeSelection([], 5, [], 1);
    const cursor = cursorOf(row, selection);
    expect(cursor.x).toBeCloseTo(caretAt1.x);
  });

  test('is after a node the focus is inside of when selecting forwards', () => {
    const frac = b.row([
      ...chars('x='),
      b.frac(chars('a'), chars('b')),
      b.char('+'),
    ]);
    const afterFrac = cursorOf(frac, makeSelection([], 3));
    const beforeFrac = cursorOf(frac, makeSelection([], 2));

    // From before the 'x' into the numerator selects the whole fraction.
    const forwards = makeRangeSelection([], 0, [2, 0], 1);
    expect(cursorOf(frac, forwards).x).toBeCloseTo(afterFrac.x);

    // From after the '+' back into the numerator does too, with the focus at
    // the fraction's start.
    const backwards = makeRangeSelection([], 4, [2, 0], 1);
    expect(cursorOf(frac, backwards).x).toBeCloseTo(beforeFrac.x);

    // From inside the numerator back to the start: the focus is at the start.
    const fromInside = makeRangeSelection([2, 0], 1, [], 0);
    expect(cursorOf(frac, fromInside).x).toBeCloseTo(
      cursorOf(frac, makeSelection([], 0)).x,
    );
  });
});
