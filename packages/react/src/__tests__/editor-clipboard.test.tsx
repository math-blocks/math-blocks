/**
 * @vitest-environment jsdom
 */
// Copying, cutting and pasting in MathEditor. See
// https://github.com/math-blocks/math-blocks/issues/933 and
// https://github.com/math-blocks/math-blocks/issues/959.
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
import { print } from '@math-blocks/tex';
import { FontDataContext } from '@math-blocks/react-common';

import MathEditor from '../math-editor';

const { row, char, frac } = Editor.builders;

const MATH_NS = 'xmlns="http://www.w3.org/1998/Math/MathML"';

let fontData: FontData;

beforeAll(async () => {
  const font = await parse(
    new Blob([
      fs.readFileSync(path.join(__dirname, '../../../../assets/STIX2Math.otf')),
    ]),
  );
  fontData = getFontData(font, 'STIX2');
});

// 2x+(a+b)/c
const math = row([
  char('2'),
  char('x'),
  char('+'),
  frac([char('a'), char('+'), char('b')], [char('c')]),
]);

type KeyModifiers = {
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
};

type Setup = {
  readonly container: HTMLElement;
  readonly input: HTMLInputElement;
  readonly onChange: ReturnType<typeof vi.fn>;
  // Sends a key to the focused editor, with its keyup.
  readonly press: (key: string, modifiers?: KeyModifiers) => void;
};

const setup = (
  props: {
    readonly row?: Editor.types.CharRow;
    readonly readonly?: boolean;
    readonly inline?: boolean;
  } = {},
): Setup => {
  const onChange = vi.fn();
  const { container } = render(
    <FontDataContext.Provider value={fontData}>
      <MathEditor
        math={props.row ?? math}
        readonly={props.readonly ?? false}
        inline={props.inline}
        onChange={onChange}
      />
    </FontDataContext.Provider>,
  );
  const input = container.querySelector('input');
  if (!input) {
    throw new Error('No <input>');
  }
  act(() => input.focus());
  const press = (key: string, modifiers: KeyModifiers = {}): void => {
    act(() => {
      fireEvent.keyDown(input, { key, ...modifiers });
      fireEvent.keyUp(input, { key, ...modifiers });
    });
  };
  return { container, input, onChange, press };
};

// Selects the last `count` nodes of the top-level row, from the end.
const selectFromEnd = (setup: Setup, count: number): void => {
  setup.press('End', { ctrlKey: true });
  for (let i = 0; i < count; i++) {
    setup.press('ArrowLeft', { shiftKey: true });
  }
};

// A `copy` or `cut` event with a clipboard to write to. jsdom's events have
// no clipboardData.
const clipboardEvent = (
  type: 'copy' | 'cut',
): { event: ClipboardEvent; data: Map<string, string> } => {
  const data = new Map<string, string>();
  const event = new Event(type, {
    bubbles: true,
    cancelable: true,
  }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', {
    value: {
      setData: (format: string, value: string) => data.set(format, value),
    },
  });
  return { event, data };
};

const dispatch = (
  target: Element,
  type: 'copy' | 'cut',
): { event: ClipboardEvent; data: Map<string, string> } => {
  const result = clipboardEvent(type);
  act(() => {
    target.dispatchEvent(result.event);
  });
  return result;
};

// 2x+5=10. With a 64px font, x=67 is over the '+' and x=257 is over the '1'.
const linear = row([
  char('2'),
  char('x'),
  char('+'),
  char('5'),
  char('='),
  char('1'),
  char('0'),
]);

// Drags across the editor's math with the mouse. A read-only editor ignores
// keys, but can still be selected this way.
const drag = (container: HTMLElement, fromX: number, toX: number): void => {
  const editor = container.querySelector('[role="textbox"]') as Element;
  fireEvent.mouseDown(editor, { clientX: fromX, clientY: 30 });
  fireEvent.mouseMove(editor, { buttons: 1, clientX: toX, clientY: 30 });
  fireEvent.mouseUp(editor);
};

beforeEach(() => {
  // jsdom has no layout. Give each element the size its width and height
  // attributes say, at the top left of the page, so that the SVG can be
  // hit-tested.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const width = Number(this.getAttribute('width') ?? 0);
      const height = Number(this.getAttribute('height') ?? 0);
      return new DOMRect(0, 0, width, height);
    },
  );
  // MathEditor logs the selection on mouse up.
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const latest = (onChange: ReturnType<typeof vi.fn>): Editor.State =>
  onChange.mock.calls[onChange.mock.calls.length - 1][0] as Editor.State;

describe('copying', () => {
  test('copies the selection as TeX and MathML', () => {
    const editor = setup();
    // Select the fraction and the '+' before it.
    selectFromEnd(editor, 2);

    const { event, data } = dispatch(editor.input, 'copy');

    expect(event.defaultPrevented).toBe(true);
    expect(Object.fromEntries(data)).toEqual({
      'text/plain': '+\\frac{a+b}{c}',
      'text/html':
        `<math ${MATH_NS} display="block"><mo>+</mo>` +
        '<mfrac><mrow><mi>a</mi><mo>+</mo><mi>b</mi></mrow><mi>c</mi></mfrac>' +
        '</math>',
    });
  });

  test('copies inline math as inline MathML', () => {
    const editor = setup({ inline: true });
    selectFromEnd(editor, 1);

    expect(dispatch(editor.input, 'copy').data.get('text/html')).toContain(
      'display="inline"',
    );
  });

  test('leaves copying alone when nothing is selected', () => {
    const editor = setup();

    const { event, data } = dispatch(editor.input, 'copy');

    expect(event.defaultPrevented).toBe(false);
    expect(data.size).toBe(0);
  });

  test('changes nothing in the editor', () => {
    const editor = setup();
    selectFromEnd(editor, 2);
    const calls = editor.onChange.mock.calls.length;

    dispatch(editor.input, 'copy');

    expect(editor.onChange.mock.calls.length).toBe(calls);
  });

  test('works in a read-only editor', () => {
    const editor = setup({ row: linear, readonly: true });
    drag(editor.container, 67, 257);

    expect(dispatch(editor.input, 'copy').data.get('text/plain')).toBe('+5=');
  });

  test('keeps page copy handlers from replacing what it copied', () => {
    const editor = setup();
    selectFromEnd(editor, 1);
    const onDocumentCopy = vi.fn();
    document.addEventListener('copy', onDocumentCopy);

    dispatch(editor.input, 'copy');

    document.removeEventListener('copy', onDocumentCopy);
    expect(onDocumentCopy).not.toHaveBeenCalled();
  });
});

describe('cutting', () => {
  test('copies the selection and deletes it', () => {
    const editor = setup();
    selectFromEnd(editor, 2);

    const { event, data } = dispatch(editor.input, 'cut');

    expect(event.defaultPrevented).toBe(true);
    expect(data.get('text/plain')).toBe('+\\frac{a+b}{c}');
    expect(print(latest(editor.onChange).row)).toBe('2x');
  });

  test('is one undo step', () => {
    const editor = setup();
    selectFromEnd(editor, 2);
    dispatch(editor.input, 'cut');

    editor.press('z', { ctrlKey: true });

    expect(print(latest(editor.onChange).row)).toBe('2x+\\frac{a+b}{c}');
  });

  test('does nothing when nothing is selected', () => {
    const editor = setup();
    const calls = editor.onChange.mock.calls.length;

    const { event } = dispatch(editor.input, 'cut');

    expect(event.defaultPrevented).toBe(false);
    expect(editor.onChange.mock.calls.length).toBe(calls);
  });

  test('only copies in a read-only editor', () => {
    const editor = setup({ row: linear, readonly: true });
    drag(editor.container, 67, 257);
    const calls = editor.onChange.mock.calls.length;

    const { event, data } = dispatch(editor.input, 'cut');

    // Like a read-only text field, which can't be cut from.
    expect(event.defaultPrevented).toBe(false);
    expect(data.size).toBe(0);
    expect(editor.onChange.mock.calls.length).toBe(calls);
  });

  test('does nothing when there is no clipboard to write to', () => {
    const editor = setup();
    selectFromEnd(editor, 2);
    const calls = editor.onChange.mock.calls.length;

    act(() => {
      editor.input.dispatchEvent(
        new Event('cut', { bubbles: true, cancelable: true }),
      );
    });

    expect(editor.onChange.mock.calls.length).toBe(calls);
  });
});

// A `paste` event carrying `text` as text/plain, or with no clipboard.
const paste = (target: Element, text: string | null): ClipboardEvent => {
  const event = new Event('paste', {
    bubbles: true,
    cancelable: true,
  }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', {
    value:
      text === null
        ? null
        : {
            getData: (format: string) => (format === 'text/plain' ? text : ''),
          },
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};

describe('pasting', () => {
  test('inserts pasted TeX at the cursor', () => {
    const editor = setup();
    editor.press('End', { ctrlKey: true });

    const event = paste(editor.input, '-y^{2}');

    expect(event.defaultPrevented).toBe(true);
    expect(print(latest(editor.onChange).row)).toBe('2x+\\frac{a+b}{c}-y^{2}');
    // The cursor is after what was pasted.
    expect(latest(editor.onChange).selection).toEqual(
      Editor.SelectionUtils.makeSelection([], 7),
    );
  });

  test('replaces the selection', () => {
    const editor = setup();
    selectFromEnd(editor, 2);

    paste(editor.input, '$=y$');

    expect(print(latest(editor.onChange).row)).toBe('2x=y');
  });

  test('pastes what copying put on the clipboard', () => {
    const editor = setup();
    selectFromEnd(editor, 2);
    const copied = dispatch(editor.input, 'copy').data.get('text/plain') ?? '';
    editor.press('End', { ctrlKey: true });

    paste(editor.input, copied);

    expect(print(latest(editor.onChange).row)).toBe(
      '2x+\\frac{a+b}{c}+\\frac{a+b}{c}',
    );
  });

  test('is one undo step', () => {
    const editor = setup();
    editor.press('End', { ctrlKey: true });
    paste(editor.input, '+1+2');

    editor.press('z', { ctrlKey: true });

    expect(print(latest(editor.onChange).row)).toBe('2x+\\frac{a+b}{c}');
  });

  test.each([['\\left\\notadelimiter x\\right)'], [''], ['   ']])(
    'changes nothing for %j, but keeps it out of the hidden input',
    (text) => {
      const editor = setup();
      const calls = editor.onChange.mock.calls.length;

      const event = paste(editor.input, text);

      expect(event.defaultPrevented).toBe(true);
      expect(editor.onChange.mock.calls.length).toBe(calls);
    },
  );

  test('changes nothing without a clipboard', () => {
    const editor = setup();
    const calls = editor.onChange.mock.calls.length;

    paste(editor.input, null);

    expect(editor.onChange.mock.calls.length).toBe(calls);
  });

  test('changes nothing in a read-only editor', () => {
    const editor = setup({ readonly: true });

    const event = paste(editor.input, 'x');

    expect(event.defaultPrevented).toBe(true);
    expect(editor.onChange).not.toHaveBeenCalled();
  });
});
