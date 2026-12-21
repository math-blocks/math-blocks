/**
 * @vitest-environment jsdom
 */
// MathEditor and an app's own on-screen keypad: keys the editor doesn't use
// reach the page's listeners, and with keypad="custom" the editor keeps the
// phone's keyboard closed and says when the app's keypad should open and
// close.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react-common';

import MathEditor from '../math-editor';
import type { KeypadKind } from '../math-editor';
import MathInput from '../math-input';

const { row, char } = Editor.builders;

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

afterEach(() => {
  vi.restoreAllMocks();
});

const math = row([char('a'), char('b')]);

type EditorProps = {
  readonly keypad?: KeypadKind;
  readonly readonly?: boolean;
  readonly onKeypadRequest?: (open: boolean) => void;
  readonly onSubmit?: () => void;
};

const renderEditors = (...editors: EditorProps[]) => {
  const { container } = render(
    <FontDataContext.Provider value={fontData}>
      {editors.map((props, i) => (
        <MathEditor key={i} math={math} readonly={false} {...props} />
      ))}
    </FontDataContext.Provider>,
  );
  return Array.from(container.querySelectorAll('[role="textbox"]')).map(
    (textbox) => {
      const input = textbox.querySelector('input');
      if (!input) {
        throw new Error('No <input>');
      }
      return { textbox, input };
    },
  );
};

const renderEditor = (props: EditorProps = {}) => renderEditors(props)[0];

// What a browser sends for a tap of a finger: pointer events, then the mouse
// events the tap stands for, which focus the editor.
const tap = (textbox: Element, pointerType = 'touch'): void => {
  const point = { clientX: 5, clientY: 5, pointerId: 3, pointerType };
  fireEvent.pointerDown(textbox, point);
  fireEvent.pointerUp(textbox, point);
  fireEvent.mouseDown(textbox, point);
  fireEvent.mouseUp(textbox, point);
};

describe('keys the editor does not use', () => {
  // A listener of the page's, in the bubble phase on window, as an app's
  // keypad would add to close on Escape.
  const listen = () => {
    const keys: string[] = [];
    const listener = (e: KeyboardEvent): void => {
      keys.push(e.key);
    };
    window.addEventListener('keydown', listener);
    onTestFinished(() => window.removeEventListener('keydown', listener));
    return keys;
  };

  test('reach the page: Escape and Tab', () => {
    const { input } = renderEditor();
    act(() => input.focus());
    const keys = listen();
    fireEvent.keyDown(input, { key: 'Escape' });
    fireEvent.keyDown(input, { key: 'Tab' });
    expect(keys).toEqual(['Escape', 'Tab']);
  });

  test("keys it does use don't reach the page", () => {
    const { input } = renderEditor({ onSubmit: () => undefined });
    act(() => input.focus());
    const keys = listen();
    fireEvent.keyDown(input, { key: 'x' });
    fireEvent.keyDown(input, { key: 'ArrowLeft' });
    fireEvent.keyDown(input, { key: '/' });
    // Enter submits, when there's an onSubmit.
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(keys).toEqual([]);
  });
});

describe('keypad="custom"', () => {
  test("keeps the phone's keyboard closed", () => {
    expect(renderEditor({ keypad: 'custom' }).input).toHaveAttribute(
      'inputmode',
      'none',
    );
    for (const keypad of ['native', undefined] as const) {
      expect(renderEditors({ keypad })[0].input).not.toHaveAttribute(
        'inputmode',
      );
    }
  });

  test('a tap asks for the keypad once the editor has the focus', () => {
    const focused: boolean[] = [];
    const { textbox, input } = renderEditor({
      keypad: 'custom',
      onKeypadRequest: (open) => {
        expect(open).toBe(true);
        focused.push(document.activeElement === input);
      },
    });
    tap(textbox);
    expect(focused).toEqual([true]);
  });

  test('a tap on the focused editor asks again, e.g. after Escape', () => {
    const onKeypadRequest = vi.fn();
    const { textbox, input } = renderEditor({
      keypad: 'custom',
      onKeypadRequest,
    });
    tap(textbox);
    fireEvent.keyDown(input, { key: 'Escape' });
    tap(textbox);
    expect(onKeypadRequest.mock.calls).toEqual([[true], [false], [true]]);
  });

  test('a pen tap asks too', () => {
    const onKeypadRequest = vi.fn();
    const { textbox } = renderEditor({ keypad: 'custom', onKeypadRequest });
    tap(textbox, 'pen');
    expect(onKeypadRequest.mock.calls).toEqual([[true]]);
  });

  test("a mouse click, a swipe or a scroll doesn't ask", () => {
    const onKeypadRequest = vi.fn();
    const { textbox } = renderEditor({ keypad: 'custom', onKeypadRequest });
    tap(textbox, 'mouse');

    const finger = { pointerId: 4, pointerType: 'touch' };
    fireEvent.pointerDown(textbox, { ...finger, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(textbox, { ...finger, clientX: 60, clientY: 5 });

    fireEvent.pointerDown(textbox, { ...finger, clientX: 5, clientY: 5 });
    fireEvent.pointerCancel(textbox, finger);
    fireEvent.pointerUp(textbox, { ...finger, clientX: 5, clientY: 5 });

    expect(onKeypadRequest).not.toHaveBeenCalled();
  });

  test('Escape and losing the focus ask to close it', () => {
    const onKeypadRequest = vi.fn();
    const { textbox, input } = renderEditor({
      keypad: 'custom',
      onKeypadRequest,
    });
    tap(textbox);
    fireEvent.keyDown(input, { key: 'Escape' });
    act(() => input.blur());
    expect(onKeypadRequest.mock.calls).toEqual([[true], [false], [false]]);
  });

  test('moving to another editor closes, then opens', () => {
    const calls: string[] = [];
    const [first, second] = renderEditors(
      { keypad: 'custom', onKeypadRequest: (open) => calls.push(`1 ${open}`) },
      { keypad: 'custom', onKeypadRequest: (open) => calls.push(`2 ${open}`) },
    );
    tap(first.textbox);
    tap(second.textbox);
    expect(second.input).toHaveFocus();
    expect(calls).toEqual(['1 true', '1 false', '2 true']);
  });

  test("a read-only editor doesn't ask", () => {
    const onKeypadRequest = vi.fn();
    const { textbox, input } = renderEditor({
      keypad: 'custom',
      readonly: true,
      onKeypadRequest,
    });
    tap(textbox);
    fireEvent.keyDown(input, { key: 'Escape' });
    act(() => input.blur());
    expect(onKeypadRequest).not.toHaveBeenCalled();
  });
});

test('without keypad="custom", the editor doesn\'t ask', () => {
  const onKeypadRequest = vi.fn();
  const { textbox, input } = renderEditor({ onKeypadRequest });
  tap(textbox);
  fireEvent.keyDown(input, { key: 'Escape' });
  act(() => input.blur());
  expect(onKeypadRequest).not.toHaveBeenCalled();
});

test('MathInput passes keypad and onKeypadRequest to its editor', () => {
  const onKeypadRequest = vi.fn();
  const { container } = render(
    <FontDataContext.Provider value={fontData}>
      <MathInput keypad="custom" onKeypadRequest={onKeypadRequest} />
    </FontDataContext.Provider>,
  );
  const textbox = container.querySelector('[role="textbox"]');
  if (!textbox) {
    throw new Error('No textbox');
  }
  expect(textbox.querySelector('input')).toHaveAttribute('inputmode', 'none');
  tap(textbox);
  expect(onKeypadRequest.mock.calls).toEqual([[true]]);
});
