/**
 * @vitest-environment jsdom
 */
import fs from 'fs';
import path from 'path';
import * as React from 'react';
import userEvent from '@testing-library/user-event';
import { render, screen } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { print } from '@math-blocks/tex';

import MathKeypad from '../math-keypad';
import MathEditor from '../math-editor';
import { FontDataContext } from '../font-data-context';
import type { MathEditorHandle } from '../editor-handle';

// A stand-in for MathEditor's handle that records the calls the keypad makes.
const fakeEditor = (): {
  readonly ref: React.RefObject<MathEditorHandle | null>;
  readonly handle: MathEditorHandle;
} => {
  const state: Editor.State = {
    row: Editor.builders.row([]),
    selecting: false,
    selection: Editor.SelectionUtils.makeSelection([], 0),
  };
  const handle: MathEditorHandle = {
    apply: vi.fn(() => state),
    run: vi.fn(() => state),
    insert: vi.fn(() => state),
    getState: () => state,
    canUndo: () => false,
    canRedo: () => false,
    focus: vi.fn(),
    blur: vi.fn(),
  };
  return { ref: { current: handle }, handle };
};

describe('MathKeypad', () => {
  test('a symbol key inserts its symbol', async () => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(screen.getByText('π'));

    expect(handle.insert).toHaveBeenCalledWith('π');
  });

  test('the square root key inserts a square root', async () => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(screen.getByText('√'));

    expect(handle.run).toHaveBeenCalledWith('insertSqrt');
    expect(handle.insert).not.toHaveBeenCalled();
  });

  test.each([
    ['+ bmatrix', { type: 'InsertMatrix', delimiters: 'brackets' }],
    ['+ pmatrix', { type: 'InsertMatrix', delimiters: 'parens' }],
    ['+ row above', { type: 'AddRow', side: 'above' }],
    ['+ row below', { type: 'AddRow', side: 'below' }],
    ['+ col left', { type: 'AddColumn', side: 'left' }],
    ['+ col right', { type: 'AddColumn', side: 'right' }],
    ['- row', { type: 'DeleteRow' }],
    ['- col', { type: 'DeleteColumn' }],
  ])("'%s' applies its matrix action", async (label, action) => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(screen.getByText(label));

    expect(handle.apply).toHaveBeenCalledWith(action);
  });

  test("clicking a key doesn't take focus", async () => {
    const { ref } = fakeEditor();
    render(
      <div>
        <MathKeypad editor={ref} />
        <input type="text" />
      </div>,
    );

    screen.getByRole('textbox').focus();
    await userEvent.click(screen.getByText('+ bmatrix'));

    expect(screen.getByRole('textbox')).toHaveFocus();
  });

  test('does nothing before the editor has rendered', async () => {
    render(<MathKeypad editor={{ current: null }} />);

    await userEvent.click(screen.getByText('π'));
  });
});

describe('MathKeypad with MathEditor', () => {
  let fontData: FontData;

  beforeAll(async () => {
    const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
    const font = await parse(new Blob([fs.readFileSync(fontPath)]));
    fontData = getFontData(font, 'STIX2');
  });

  // Two editors, each with its own keypad.
  const TwoEditors = (props: {
    readonly onChange: (which: string, state: Editor.State) => void;
  }): React.ReactElement => {
    const first = React.useRef<MathEditorHandle>(null);
    const second = React.useRef<MathEditorHandle>(null);
    return (
      <FontDataContext.Provider value={fontData}>
        <div data-testid="first">
          <MathEditor
            ref={first}
            row={Editor.builders.row([])}
            readonly={false}
            onChange={(state) => props.onChange('first', state)}
          />
          <MathKeypad editor={first} />
        </div>
        <div data-testid="second">
          <MathEditor
            ref={second}
            row={Editor.builders.row([])}
            readonly={false}
            onChange={(state) => props.onChange('second', state)}
          />
          <MathKeypad editor={second} />
        </div>
      </FontDataContext.Provider>
    );
  };

  test("a key changes only its own editor, which doesn't need focus", async () => {
    const onChange = vi.fn();
    render(<TwoEditors onChange={onChange} />);

    const [, secondPi] = screen.getAllByText('π');
    await userEvent.click(secondPi);

    expect(onChange).toHaveBeenCalledTimes(1);
    const [which, state] = onChange.mock.calls[0] as [string, Editor.State];
    expect(which).toBe('second');
    expect(print(state.row)).toBe('\\pi');
  });
});
