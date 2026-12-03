/**
 * @vitest-environment jsdom
 */
// Dragging to select in MathEditor when the mouse leaves the editor: moves
// outside extend the selection to the edge of the math, and letting go
// outside ends the drag.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { fireEvent, render } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';

import MathEditor from '../math-editor';
import { FontDataContext } from '../font-data-context';
import type { MathEditorHandle } from '../editor-handle';

const { row, char } = Editor.builders;
const { isCollapsed } = Editor.SelectionUtils;

const ASSETS = path.join(__dirname, '../../../../assets');

let fontData: FontData;

beforeAll(async () => {
  const font = await parse(
    new Blob([fs.readFileSync(path.join(ASSETS, 'STIX2Math.otf'))]),
  );
  fontData = getFontData(font, 'STIX2');
});

const setup = (): {
  readonly textbox: Element;
  readonly input: HTMLInputElement;
  readonly handle: MathEditorHandle;
} => {
  const ref = React.createRef<MathEditorHandle>();
  const { container } = render(
    <FontDataContext.Provider value={fontData}>
      <MathEditor
        ref={ref}
        row={row([char('a'), char('b'), char('c')])}
        readonly={false}
      />
    </FontDataContext.Provider>,
  );
  const textbox = container.querySelector('[role="textbox"]');
  const input = container.querySelector('input');
  if (!textbox || !input || !ref.current) {
    throw new Error('MathEditor did not render');
  }
  return { textbox, input, handle: ref.current };
};

// jsdom puts every element at (0, 0), so these are points in the SVG: x = 1
// is before the first character, and x = 1000 is far past the math.
const START = { clientX: 1, clientY: 30 };
const PAST_THE_END = { clientX: 1000, clientY: 30 };

// A point over the math's last character, which a drag would select to.
const overLastChar = (
  textbox: Element,
): { readonly clientX: number; readonly clientY: number } => {
  const width = Number(textbox.querySelector('svg')?.getAttribute('width'));
  return { clientX: width - 8, clientY: 30 };
};

test('a mouse down focuses the editor', () => {
  const { textbox, input } = setup();
  fireEvent.mouseDown(textbox, START);
  expect(input).toHaveFocus();
});

test('a drag inside the math selects', () => {
  // Checks overLastChar: the other tests rely on a move there selecting.
  const { textbox, handle } = setup();
  fireEvent.mouseDown(textbox, START);
  fireEvent.mouseMove(textbox, overLastChar(textbox));
  expect(isCollapsed(handle.getState().selection)).toBe(false);
});

test('dragging past the math selects to its end', () => {
  const { textbox, handle } = setup();
  fireEvent.mouseDown(textbox, START);
  // Outside the editor.
  fireEvent.mouseMove(document.body, PAST_THE_END);
  fireEvent.mouseUp(document.body, PAST_THE_END);

  const { selection } = handle.getState();
  expect(Editor.SelectionUtils.getPathAndRange(selection)).toEqual({
    path: [],
    start: 0,
    end: 3,
  });
});

test('letting go outside the editor ends the drag', () => {
  const { textbox, handle } = setup();
  fireEvent.mouseDown(textbox, START);
  fireEvent.mouseUp(document.body, PAST_THE_END);
  const after = handle.getState().selection;

  // The mouse comes back over the math with the button up. The selection
  // stays where the drag left it, instead of following the mouse.
  fireEvent.mouseMove(textbox, overLastChar(textbox));
  expect(handle.getState().selection).toEqual(after);
  expect(isCollapsed(after)).toBe(true);
});

test('moves after the drag ends change nothing', () => {
  const { textbox, handle } = setup();
  fireEvent.mouseDown(textbox, START);
  fireEvent.mouseUp(textbox, START);
  const after = handle.getState().selection;

  fireEvent.mouseMove(document.body, PAST_THE_END);
  fireEvent.mouseMove(textbox, overLastChar(textbox));
  expect(handle.getState().selection).toEqual(after);
});
