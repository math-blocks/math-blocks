/**
 * @vitest-environment jsdom
 */
// Runs the editor-api page's script against a MathEditor. The e2e test in
// e2e/demo.spec.ts runs it on the page itself.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, render } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { FontDataContext, MathEditor } from '@math-blocks/react';
import type { MathEditorHandle } from '@math-blocks/react';
import { print } from '@math-blocks/tex';

import { QUADRATIC_STEPS, QUADRATIC_TEX } from '../quadratic-script';

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

const renderEditor = (): MathEditorHandle => {
  const ref = React.createRef<MathEditorHandle>();
  render(
    <FontDataContext.Provider value={fontData}>
      <MathEditor ref={ref} math={Editor.builders.row([])} readonly={false} />
    </FontDataContext.Provider>,
  );
  if (!ref.current) {
    throw new Error('MathEditor did not render');
  }
  return ref.current;
};

// A state as one line: the TeX, then the cursor as `path:offset`, or the
// selection as `anchor..focus`.
const describeState = ({ row, selection }: Editor.State): string => {
  const point = ({ path, offset }: Editor.Selection['focus']): string =>
    `[${path.join(',')}]:${offset}`;
  const cursor = Editor.SelectionUtils.isCollapsed(selection)
    ? point(selection.focus)
    : `${point(selection.anchor)}..${point(selection.focus)}`;
  return `${print(row)}  ${cursor}`;
};

test('the script builds the quadratic formula', () => {
  const editor = renderEditor();
  const states: string[] = [];

  for (const step of QUADRATIC_STEPS) {
    act(() => step.run(editor));
    states.push(`${step.code}  →  ${describeState(editor.getState())}`);
  }

  expect(print(editor.getState().row)).toBe(QUADRATIC_TEX);
  // Where each step leaves the math and the cursor. A step that does nothing,
  // e.g. because the cursor isn't where the script expects, shows up here.
  expect(states).toMatchInlineSnapshot(`
    [
      "editor.insert('x')  →  x  []:1",
      "editor.insert('=')  →  x=  []:2",
      "editor.insert('-')  →  x=-  []:3",
      "editor.insert('b')  →  x=-b  []:4",
      "editor.insert('+')  →  x=-b+  []:5",
      "editor.run('deleteBackward')  →  x=-b  []:4",
      "editor.apply({ type: 'Backslash' })  →  x=-b  [4,0]:0",
      "editor.insert('p')  →  x=-b\\p  [4,0]:1",
      "editor.insert('m')  →  x=-b\\pm  [4,0]:2",
      "editor.apply({ type: 'Space' })  →  x=-b\\pm  []:5",
      "editor.run('insertSqrt')  →  x=-b\\pm\\sqrt{}  [5,1]:0",
      "editor.insert('b')  →  x=-b\\pm\\sqrt{b}  [5,1]:1",
      "editor.run('insertSuperscript')  →  x=-b\\pm\\sqrt{b^{}}  [5,1,1,1]:0",
      "editor.insert('2')  →  x=-b\\pm\\sqrt{b^{2}}  [5,1,1,1]:1",
      "editor.run('moveRight')  →  x=-b\\pm\\sqrt{b^{2}}  [5,1]:2",
      "editor.insert('-')  →  x=-b\\pm\\sqrt{b^{2}-}  [5,1]:3",
      "editor.insert('4')  →  x=-b\\pm\\sqrt{b^{2}-4}  [5,1]:4",
      "editor.insert('a')  →  x=-b\\pm\\sqrt{b^{2}-4a}  [5,1]:5",
      "editor.insert('c')  →  x=-b\\pm\\sqrt{b^{2}-4ac}  [5,1]:6",
      "editor.run('moveRight')  →  x=-b\\pm\\sqrt{b^{2}-4ac}  []:6",
      "editor.run('moveToStart')  →  x=-b\\pm\\sqrt{b^{2}-4ac}  []:0",
      "editor.run('moveRight')  →  x=-b\\pm\\sqrt{b^{2}-4ac}  []:1",
      "editor.run('moveRight')  →  x=-b\\pm\\sqrt{b^{2}-4ac}  []:2",
      "editor.run('extendToEnd')  →  x=-b\\pm\\sqrt{b^{2}-4ac}  []:2..[]:6",
      "editor.run('insertFraction')  →  x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{}  [2,1]:0",
      "editor.insert('2')  →  x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2}  [2,1]:1",
      "editor.insert('a')  →  x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}  [2,1]:2",
      "editor.run('moveUp')  →  x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}  [2,0]:2",
      "editor.run('moveDown')  →  x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}  [2,1]:2",
      "editor.apply({ type: 'SetSelection', selection: makeRangeSelection([2,0,3,1], 0, [2,0,3,1], 6) })  →  x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}  [2,0,3,1]:0..[2,0,3,1]:6",
      "editor.run('moveToEnd')  →  x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}  []:3",
    ]
  `);
});

test('the script selects the discriminant before it finishes', () => {
  const editor = renderEditor();
  const selectStep = QUADRATIC_STEPS.findIndex((step) =>
    step.code.includes("'SetSelection'"),
  );

  for (const step of QUADRATIC_STEPS.slice(0, selectStep + 1)) {
    act(() => step.run(editor));
  }

  const { selection, row } = editor.getState();
  const { path, start, end } = Editor.SelectionUtils.getPathAndRange(selection);
  const radicand = Editor.PathUtils.getNodeAtPath(row, path);
  expect(radicand?.type).toBe('row');
  expect(
    print(
      Editor.builders.row(
        radicand?.type === 'row' ? radicand.children.slice(start, end) : [],
      ),
    ),
  ).toBe('b^{2}-4ac');
});
