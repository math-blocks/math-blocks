import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import { MathStyle, RenderMode } from '../enums';
import { typeset } from '../typeset';

import type { FontData } from '@math-blocks/opentype';
import type { Context } from '../types';
import type { Node, Scene } from '../scene-graph';

const b = Editor.builders;
const chars = (text: string): Editor.types.CharAtom[] =>
  [...text].map((c) => b.char(c));

let fontData: FontData | null = null;

const loadFontData = async (): Promise<FontData> => {
  if (!fontData) {
    const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
    const font = await parse(new Blob([fs.readFileSync(fontPath)]));
    fontData = getFontData(font, 'STIX2');
  }
  return fontData;
};

const typesetRow = async (
  row: Editor.types.CharRow,
  selection: Editor.Selection | undefined,
  showCursor: boolean,
): Promise<Scene> => {
  const context: Context = {
    fontData: await loadFontData(),
    baseFontSize: 64,
    mathStyle: MathStyle.Display,
    renderMode: RenderMode.Dynamic,
    cramped: false,
    operators: [],
    selection,
  };
  return typeset(row, context, { showCursor });
};

const countNodes = (node: Node, type: Node['type']): number =>
  (node.type === type ? 1 : 0) +
  (node.type === 'group'
    ? node.children.reduce((sum, child) => sum + countNodes(child, type), 0)
    : 0);

// x^2 + 1/2
const row = b.row([
  b.char('x'),
  b.subsup(undefined, chars('2')),
  b.char('+'),
  b.frac(chars('1'), chars('2')),
]);

describe('selection layer', () => {
  test('is empty when there is no selection', async () => {
    const scene = await typesetRow(row, undefined, false);
    expect(scene.selection.children).toEqual([]);
    // It's still positioned like the content layer.
    expect(scene.selection.x).toBe(scene.content.x);
    expect(scene.selection.y).toBe(scene.content.y);
    expect(scene.selection.bounds).toBe(scene.content.bounds);
  });

  test('is empty when the selection is collapsed and the cursor is hidden', async () => {
    const scene = await typesetRow(
      row,
      Editor.SelectionUtils.makeSelection([], 1),
      false,
    );
    expect(scene.selection.children).toEqual([]);
  });

  test('is empty with showCursor but no selection to put the cursor at', async () => {
    const scene = await typesetRow(row, undefined, true);
    expect(scene.selection.children).toEqual([]);
  });

  test('draws the cursor when it is shown', async () => {
    const scene = await typesetRow(
      row,
      Editor.SelectionUtils.makeSelection([], 1),
      true,
    );
    expect(countNodes(scene.selection, 'rect')).toBe(1);
  });

  test('draws a cursor inside a nested row', async () => {
    // In the fraction's denominator.
    const scene = await typesetRow(
      row,
      Editor.SelectionUtils.makeSelection([3, 1], 1),
      true,
    );
    expect(countNodes(scene.selection, 'rect')).toBe(1);
  });

  test('draws a selection, whether or not the cursor is shown', async () => {
    for (const showCursor of [false, true]) {
      const scene = await typesetRow(
        row,
        Editor.SelectionUtils.makeRangeSelection([], 0, [], 2),
        showCursor,
      );
      expect(countNodes(scene.selection, 'rect')).toBeGreaterThan(0);
    }
  });

  test('draws a selection inside a nested row', async () => {
    // '2' in the superscript.
    const scene = await typesetRow(
      row,
      Editor.SelectionUtils.makeRangeSelection([1, 1], 0, [1, 1], 1),
      false,
    );
    expect(countNodes(scene.selection, 'rect')).toBeGreaterThan(0);
  });

  test('never holds glyphs', async () => {
    const scene = await typesetRow(
      row,
      Editor.SelectionUtils.makeRangeSelection([], 0, [], 4),
      true,
    );
    expect(countNodes(scene.selection, 'char')).toBe(0);
  });
});
