/**
 * @vitest-environment jsdom
 */
import fs from 'fs';
import path from 'path';
import * as React from 'react';
import userEvent from '@testing-library/user-event';
import { act, fireEvent, render, screen } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { combineFonts, getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { print } from '@math-blocks/tex';
import { FontDataContext } from '@math-blocks/react-common';

import MathKeypad from '../math-keypad';
import {
  ALGEBRA_KEYPAD_PALETTE,
  DEFAULT_KEYPAD_PALETTES,
  KeypadKeys,
} from '../keypad-palettes';
import type { KeypadPalette } from '../keypad-palettes';
import MathEditor from '../math-editor';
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
    refresh: vi.fn(),
  };
  return { ref: { current: handle }, handle };
};

// The keypad's keys and tabs, by their accessible names.
const key = (name: string): HTMLElement => screen.getByRole('button', { name });
const tab = (name: string): HTMLElement => screen.getByRole('tab', { name });

describe('MathKeypad', () => {
  test('a symbol key inserts its symbol', async () => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(key('Plus or minus'));

    expect(handle.insert).toHaveBeenCalledWith('\u00B1');
  });

  test('a tab switches to its palette', async () => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    expect(tab('Operators')).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'pi' })).toBeNull();

    await userEvent.click(tab('Greek letters'));
    await userEvent.click(key('pi'));

    expect(tab('Greek letters')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Operators')).toHaveAttribute('aria-selected', 'false');
    expect(handle.insert).toHaveBeenCalledWith('\u03C0');
  });

  test('the arrow keys, Home and End move between tabs', async () => {
    const { ref } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    act(() => tab('Operators').focus());
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Structures')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Structures')).toHaveFocus();

    await userEvent.keyboard('{End}');
    expect(tab('Style')).toHaveAttribute('aria-selected', 'true');

    // It wraps around.
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Operators')).toHaveAttribute('aria-selected', 'true');

    await userEvent.keyboard('{ArrowLeft}');
    expect(tab('Style')).toHaveAttribute('aria-selected', 'true');

    await userEvent.keyboard('{Home}');
    expect(tab('Operators')).toHaveAttribute('aria-selected', 'true');
  });

  test.each([
    ['Fraction', 'insertFraction'],
    ['Square root', 'insertSqrt'],
    ['Superscript', 'insertSuperscript'],
    ['Subscript', 'insertSubscript'],
  ])("'%s' runs %s", async (name, command) => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(tab('Structures'));
    await userEvent.click(key(name));

    expect(handle.run).toHaveBeenCalledWith(command);
  });

  test('the nth root key inserts a root with an index', async () => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(tab('Structures'));
    await userEvent.click(key('Nth root'));

    expect(handle.apply).toHaveBeenCalledWith({ type: 'Root', index: true });
  });

  test.each([
    ['Parentheses', '('],
    ['Brackets', '['],
    ['Braces', '{'],
    ['Absolute value', '|'],
  ])("'%s' inserts %s", async (name, char) => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(tab('Structures'));
    await userEvent.click(key(name));

    expect(handle.insert).toHaveBeenCalledWith(char);
  });

  test('the limit key inserts lim with its lower limit, in one step', async () => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(tab('Calculus'));
    await userEvent.click(key('Limit'));

    expect(handle.apply).toHaveBeenCalledTimes(1);
    expect(handle.apply).toHaveBeenCalledWith(Editor.textToActions('\\lim '));
  });

  test.each([
    [
      'Insert 2×2 matrix with brackets',
      { type: 'InsertMatrix', delimiters: 'brackets', rows: 2, columns: 2 },
    ],
    [
      'Insert 2×2 matrix with parentheses',
      { type: 'InsertMatrix', delimiters: 'parens', rows: 2, columns: 2 },
    ],
    [
      'Insert 3×3 matrix with brackets',
      { type: 'InsertMatrix', delimiters: 'brackets', rows: 3, columns: 3 },
    ],
    [
      'Insert 3×3 matrix with parentheses',
      { type: 'InsertMatrix', delimiters: 'parens', rows: 3, columns: 3 },
    ],
    ['Add row above', { type: 'AddRow', side: 'above' }],
    ['Add row below', { type: 'AddRow', side: 'below' }],
    ['Add column left', { type: 'AddColumn', side: 'left' }],
    ['Add column right', { type: 'AddColumn', side: 'right' }],
    ['Delete row', { type: 'DeleteRow' }],
    ['Delete column', { type: 'DeleteColumn' }],
  ])("'%s' applies its matrix action", async (name, action) => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(tab('Matrices'));
    await userEvent.click(key(name));

    expect(handle.apply).toHaveBeenCalledWith(action);
  });

  test.each([
    ['Red', { type: 'Color', color: '#D03B2F' }],
    ['Default color', { type: 'Color', color: null }],
    ['Cancel', { type: 'Cancel' }],
    ['Uncancel', { type: 'Uncancel' }],
  ])("'%s' on the Style tab applies its action", async (name, action) => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(tab('Style'));
    await userEvent.click(key(name));

    expect(handle.apply).toHaveBeenCalledWith(action);
  });

  test('the color picker colors the selection once the color is picked', async () => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} />);

    await userEvent.click(tab('Style'));
    const picker = screen.getByLabelText('Custom color');
    // Dragging in the picker changes its value many times.
    fireEvent.input(picker, { target: { value: '#111111' } });
    fireEvent.input(picker, { target: { value: '#123456' } });
    expect(handle.apply).not.toHaveBeenCalled();

    // Picking the color applies it, once.
    fireEvent.change(picker, { target: { value: '#123456' } });

    expect(handle.apply).toHaveBeenCalledTimes(1);
    expect(handle.apply).toHaveBeenCalledWith({
      type: 'Color',
      color: '#123456',
    });
  });

  test("clicking a key or a tab doesn't take focus", async () => {
    const { ref } = fakeEditor();
    render(
      <div>
        <MathKeypad editor={ref} />
        <input type="text" />
      </div>,
    );

    screen.getByRole('textbox').focus();
    await userEvent.click(tab('Matrices'));
    await userEvent.click(key('Insert 2×2 matrix with brackets'));

    expect(screen.getByRole('textbox')).toHaveFocus();
  });

  test('does nothing before the editor has rendered', async () => {
    render(<MathKeypad editor={{ current: null }} />);

    await userEvent.click(key('Plus'));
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
            math={Editor.builders.row([])}
            readonly={false}
            onChange={(state) => props.onChange('first', state)}
          />
          <MathKeypad editor={first} />
        </div>
        <div data-testid="second">
          <MathEditor
            ref={second}
            math={Editor.builders.row([])}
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

    const [, secondGreek] = screen.getAllByRole('tab', {
      name: 'Greek letters',
    });
    await userEvent.click(secondGreek);
    await userEvent.click(screen.getByRole('button', { name: 'pi' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const [which, state] = onChange.mock.calls[0] as [string, Editor.State];
    expect(which).toBe('second');
    expect(print(state.row)).toBe('\\pi');
  });
});

describe('MathKeypad without an editor', () => {
  let fontData: FontData;

  beforeAll(async () => {
    const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
    const font = await parse(new Blob([fs.readFileSync(fontPath)]));
    fontData = getFontData(font, 'STIX2');
  });

  // One keypad, and two editors it isn't told about.
  const setup = (
    options: { readonly secondReadonly?: boolean } = {},
  ): {
    readonly first: React.RefObject<MathEditorHandle | null>;
    readonly second: React.RefObject<MathEditorHandle | null>;
    readonly onChange: ReturnType<typeof vi.fn>;
  } => {
    const first = React.createRef<MathEditorHandle>();
    const second = React.createRef<MathEditorHandle>();
    const onChange = vi.fn();
    render(
      <FontDataContext.Provider value={fontData}>
        <MathKeypad />
        <MathEditor
          ref={first}
          math={Editor.builders.row([])}
          readonly={false}
          onChange={(state) => onChange('first', state)}
        />
        <MathEditor
          ref={second}
          math={Editor.builders.row([])}
          readonly={options.secondReadonly ?? false}
          onChange={(state) => onChange('second', state)}
        />
      </FontDataContext.Provider>,
    );
    // The Greek letters, for the tests' π and θ keys. A click event doesn't
    // move focus.
    fireEvent.click(screen.getByRole('tab', { name: 'Greek letters' }));
    return { first, second, onChange };
  };

  test('types into the editor that has focus', async () => {
    const { first, second, onChange } = setup();

    act(() => second.current?.focus());
    await userEvent.click(key('pi'));
    act(() => first.current?.focus());
    await userEvent.click(key('theta'));

    expect(onChange.mock.calls.map(([which]) => which)).toEqual([
      'second',
      'first',
    ]);
    expect(print(second.current!.getState().row)).toBe('\\pi');
    expect(print(first.current!.getState().row)).toBe('\\theta');
  });

  test('keeps focus in the editor', async () => {
    const { second } = setup();

    act(() => second.current?.focus());
    await userEvent.click(tab('Matrices'));
    await userEvent.click(key('Insert 2×2 matrix with brackets'));
    await userEvent.click(tab('Greek letters'));
    await userEvent.click(key('pi'));

    expect(print(second.current!.getState().row)).toContain('\\pi');
  });

  test('the color picker colors the editor that had focus when it was opened', () => {
    const { second } = setup();
    act(() => {
      second.current?.focus();
      second.current?.insert('x');
      second.current?.apply({ type: 'SelectAll' });
    });

    fireEvent.click(tab('Style'));
    const picker = screen.getByLabelText('Custom color');
    fireEvent.mouseDown(picker);
    // The picker can take focus from the editor while it's open.
    act(() => second.current?.blur());
    fireEvent.change(picker, { target: { value: '#123456' } });

    expect(second.current!.getState().row.children[0].style.color).toBe(
      '#123456',
    );
  });

  test('does nothing when no editor has focus', async () => {
    const { onChange } = setup();

    await userEvent.click(key('pi'));

    expect(onChange).not.toHaveBeenCalled();
  });

  test("doesn't change a readonly editor, even with focus", async () => {
    const { second, onChange } = setup({ secondReadonly: true });

    act(() => second.current?.focus());
    await userEvent.click(key('pi'));

    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('MathKeypad with a font', () => {
  test('draws its symbols in the math font from FontDataContext', async () => {
    const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
    const font = await parse(new Blob([fs.readFileSync(fontPath)]));
    const fontData = getFontData(font, 'STIX2');
    render(
      <FontDataContext.Provider value={fontData}>
        <MathKeypad editor={{ current: null }} />
      </FontDataContext.Provider>,
    );

    const plus = key('Plus');
    expect(plus.querySelector('svg')).not.toBeNull();
    expect(plus).not.toHaveTextContent('+');
  });

  test('falls back to text without a font', () => {
    render(<MathKeypad editor={{ current: null }} />);

    expect(key('Plus')).toHaveTextContent('+');
  });
});

describe('MathKeypad with palettes of its own', () => {
  const custom: KeypadPalette = {
    id: 'custom',
    name: 'Mine',
    icon: 'm',
    sections: [
      {
        columns: 3,
        keys: [
          KeypadKeys.insert('a', 'Letter a'),
          KeypadKeys.command('undo', 'Undo', <span>undo</span>),
          {
            name: 'Two halves',
            label: '½',
            press: (editor) => editor.insert('1/2'),
          },
        ],
      },
    ],
  };

  test('shows the keys it is given, and they press as they say', async () => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} palettes={[custom]} />);

    await userEvent.click(key('Letter a'));
    await userEvent.click(key('Undo'));
    await userEvent.click(key('Two halves'));

    expect(handle.insert).toHaveBeenNthCalledWith(1, 'a');
    expect(handle.run).toHaveBeenCalledWith('undo');
    expect(handle.insert).toHaveBeenNthCalledWith(2, '1/2');
    expect(key('Undo')).toHaveTextContent('undo');
    expect(screen.queryByRole('button', { name: 'Plus' })).toBeNull();
  });

  test('with one palette, there are no tabs, and the keys are a named group', () => {
    const { ref } = fakeEditor();
    render(<MathKeypad editor={ref} palettes={[custom]} />);

    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('group', { name: 'Mine' })).toContainElement(
      key('Letter a'),
    );
  });

  test('with several palettes, there is a tab for each', async () => {
    const { ref, handle } = fakeEditor();
    render(
      <MathKeypad editor={ref} palettes={[ALGEBRA_KEYPAD_PALETTE, custom]} />,
    );

    expect(
      screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label')),
    ).toEqual(['Algebra', 'Mine']);
    await userEvent.click(tab('Mine'));
    await userEvent.click(key('Letter a'));
    expect(handle.insert).toHaveBeenCalledWith('a');
  });

  test('a section can set how many keys are in a row', () => {
    const { ref } = fakeEditor();
    render(<MathKeypad editor={ref} palettes={[custom]} />);
    expect(key('Letter a').parentElement).toHaveStyle({
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    });
  });

  test('fewer palettes than the selected tab select the last one', async () => {
    const { ref } = fakeEditor();
    const { rerender } = render(<MathKeypad editor={ref} />);
    await userEvent.click(tab('Style'));
    rerender(
      <MathKeypad
        editor={ref}
        palettes={DEFAULT_KEYPAD_PALETTES.slice(0, 2)}
      />,
    );
    expect(tab('Structures')).toHaveAttribute('aria-selected', 'true');
  });

  test('no palettes draws nothing', () => {
    const { ref } = fakeEditor();
    const { container } = render(<MathKeypad editor={ref} palettes={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  test('className and style go on the root', () => {
    const { ref } = fakeEditor();
    const { container } = render(
      <MathKeypad
        editor={ref}
        className="my-keypad"
        style={{ '--keypad-accent': 'red' } as React.CSSProperties}
      />,
    );
    const root = container.firstElementChild;
    expect(root).toHaveClass('my-keypad');
    expect(root).toHaveStyle({ '--keypad-accent': 'red' });
  });
});

describe('ALGEBRA_KEYPAD_PALETTE', () => {
  test('has what solving an equation needs', async () => {
    const { ref, handle } = fakeEditor();
    render(<MathKeypad editor={ref} palettes={[ALGEBRA_KEYPAD_PALETTE]} />);

    for (const digit of '0123456789') {
      await userEvent.click(key(digit));
      expect(handle.insert).toHaveBeenLastCalledWith(digit);
    }
    const inserts: [string, string][] = [
      ['x', 'x'],
      ['y', 'y'],
      ['Plus', '+'],
      ['Minus', '\u2212'],
      ['Times', '\u00D7'],
      ['Divide', '\u00F7'],
      ['Equals', '='],
      ['Decimal point', '.'],
      ['Parentheses', '('],
    ];
    for (const [name, text] of inserts) {
      await userEvent.click(key(name));
      expect(handle.insert).toHaveBeenLastCalledWith(text);
    }
    const commands: [string, Editor.EditorCommand][] = [
      ['Fraction', 'insertFraction'],
      ['Superscript', 'insertSuperscript'],
      ['Square root', 'insertSqrt'],
      ['Left', 'moveLeft'],
      ['Right', 'moveRight'],
      ['Backspace', 'deleteBackward'],
    ];
    for (const [name, command] of commands) {
      await userEvent.click(key(name));
      expect(handle.run).toHaveBeenLastCalledWith(command);
    }
  });
});

describe('a key whose glyph group is not loaded', () => {
  let baseOnly: FontData;

  beforeAll(async () => {
    const subset = path.join(
      __dirname,
      '../../../fonts/subsets/stix-two-math/base.woff',
    );
    const base = await parse(new Blob([fs.readFileSync(subset)]));
    baseOnly = getFontData(combineFonts({ base }), 'STIX2');
  });

  test('shows its symbol as text rather than a placeholder box', () => {
    const { ref } = fakeEditor();
    render(
      <FontDataContext.Provider value={baseOnly}>
        <MathKeypad
          editor={ref}
          palettes={DEFAULT_KEYPAD_PALETTES.slice(3, 4)}
        />
      </FontDataContext.Provider>,
    );
    // ∫ is in the calculus group, which isn't loaded.
    expect(key('Integral').querySelector('svg')).toBeNull();
    expect(key('Integral')).toHaveTextContent('\u222B');
    // The letters of lim are in the base group, so they're drawn in the
    // math font.
    expect(key('Limit').querySelector('svg')).not.toBeNull();
  });
});
