/**
 * @vitest-environment jsdom
 */
// Driving MathEditor through its ref: MathEditorHandle's methods, and how they
// interact with focus, `readonly`, undo and a new `row`.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { print } from '@math-blocks/tex';

import MathEditor from '../math-editor';
import { FontDataContext } from '../font-data-context';
import type { MathEditorHandle } from '../editor-handle';

const { row, char, frac } = Editor.builders;
const { makeSelection, makeRangeSelection } = Editor.SelectionUtils;

const ASSETS = path.join(__dirname, '../../../../assets');

let fontData: FontData;

beforeAll(async () => {
  const font = await parse(
    new Blob([fs.readFileSync(path.join(ASSETS, 'STIX2Math.otf'))]),
  );
  fontData = getFontData(font, 'STIX2');
});

type Setup = {
  readonly handle: MathEditorHandle;
  readonly input: HTMLInputElement;
  readonly container: HTMLElement;
  readonly onChange: ReturnType<typeof vi.fn>;
  // Runs `fn` against the handle inside act(), so the editor re-renders.
  readonly run: <T>(fn: (handle: MathEditorHandle) => T) => T;
  readonly rerender: (math: Editor.types.CharRow) => void;
};

const setup = (
  math: Editor.types.CharRow = row([]),
  props: {
    readonly readonly?: boolean;
    readonly onSubmit?: (state: Editor.State) => unknown;
  } = {},
): Setup => {
  const onChange = vi.fn();
  const ref = React.createRef<MathEditorHandle>();
  const element = (math: Editor.types.CharRow): React.ReactElement => (
    <FontDataContext.Provider value={fontData}>
      <MathEditor
        ref={ref}
        row={math}
        readonly={props.readonly ?? false}
        onChange={onChange}
        onSubmit={props.onSubmit}
      />
    </FontDataContext.Provider>
  );
  const { container, rerender } = render(element(math));
  const input = container.querySelector('input');
  if (!input || !ref.current) {
    throw new Error('MathEditor did not render');
  }
  const handle = ref.current;
  return {
    handle,
    input,
    container,
    onChange,
    run: (fn) => {
      let result: ReturnType<typeof fn> | undefined;
      act(() => {
        result = fn(handle);
      });
      return result as ReturnType<typeof fn>;
    },
    rerender: (math) => rerender(element(math)),
  };
};

const tex = (state: Editor.State): string => print(state.row);

const select = (
  handle: MathEditorHandle,
  selection: Editor.Selection,
): Editor.State => handle.apply({ type: 'SetSelection', selection });

describe('MathEditorHandle', () => {
  describe('apply', () => {
    test('applies a batch of actions as one update and one undo step', () => {
      const { run, onChange, handle } = setup();

      const state = run((handle) =>
        handle.apply([
          { type: 'InsertChar', char: 'x' },
          { type: 'Superscript' },
          { type: 'InsertChar', char: '2' },
          { type: 'ArrowRight' },
        ]),
      );

      expect(tex(state)).toBe('x^{2}');
      expect(state.selection).toEqual(makeSelection([], 2));
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith(state);
      expect(handle.getState()).toBe(state);

      // One undo step takes the whole batch back.
      const undone = run((handle) => handle.run('undo'));
      expect(undone.row.children).toEqual([]);
      expect(handle.canUndo()).toBe(false);
    });

    test('takes a single action', () => {
      const { run } = setup();

      const state = run((handle) =>
        handle.apply({ type: 'InsertChar', char: 'y' }),
      );

      expect(tex(state)).toBe('y');
    });

    test("doesn't call onChange when nothing changes", () => {
      const { run, onChange } = setup();

      run((handle) => handle.run('deleteBackward'));

      expect(onChange).not.toHaveBeenCalled();
    });

    test('calls in a row each see the state the last one left', async () => {
      const { handle, onChange, container } = setup();
      const glyphs = (): number => container.querySelectorAll('use').length;
      const before = glyphs();

      // Outside act(), React doesn't re-render between the calls, so nothing
      // new is drawn. If each call read the state from the last render, they
      // would all start from the empty row and the last would give 'c'.
      handle.insert('a');
      handle.insert('b');
      const state = handle.insert('c');

      expect(glyphs()).toBe(before);
      expect(tex(state)).toBe('abc');
      expect(onChange).toHaveBeenCalledTimes(3);

      // Once React re-renders, the editor draws all three.
      await waitFor(() => expect(glyphs()).toBe(before + 3));
    });

    test('draws the new state', () => {
      const { run, container } = setup();
      const glyphs = (): number => container.querySelectorAll('use').length;
      const before = glyphs();

      run((handle) => handle.insert('xyz'));

      expect(glyphs()).toBe(before + 3);
    });
  });

  test('insert inserts text at the cursor, replacing the selection', () => {
    const { run } = setup(row([char('a'), char('b'), char('c')]));

    run((handle) => select(handle, makeRangeSelection([], 1, [], 2)));
    const state = run((handle) => handle.insert('2-x'));

    // Like typing, '-' becomes a minus sign. Tex.print writes it as '-'.
    expect(
      state.row.children.map((node) =>
        node.type === 'char' ? node.value : '',
      ),
    ).toEqual(['a', '2', '−', 'x', 'c']);
    expect(state.selection).toEqual(makeSelection([], 4));
  });

  test('insert enters a command like \\pm, as typing does', () => {
    const { run } = setup(row([]));

    const state = run((handle) => handle.insert('\\pm '));

    expect(tex(state)).toBe('\\pm');
    expect(state.selection).toEqual(makeSelection([], 1));
  });

  test('insert enters a command one character at a time', () => {
    const { run } = setup(row([]));

    for (const char of '\\pm ') {
      run((handle) => handle.insert(char));
    }

    expect(tex(run((handle) => handle.getState()))).toBe('\\pm');
  });

  test("run('deleteBackward') deletes before the cursor", () => {
    const { run } = setup(row([char('a'), char('b')]));

    run((handle) => handle.run('moveToRowEnd'));
    const state = run((handle) => handle.run('deleteBackward'));

    expect(tex(state)).toBe('a');
  });

  test("run('deleteForward') deletes after the cursor", () => {
    const { run } = setup(row([char('a'), char('b')]));

    const state = run((handle) => handle.run('deleteForward'));

    expect(tex(state)).toBe('b');
    expect(state.selection).toEqual(makeSelection([], 0));
  });

  describe('run: moving', () => {
    // a 1/2 b: the fraction is at index 1.
    const math = row([char('a'), frac([char('1')], [char('2')]), char('b')]);

    test('moveRight and moveLeft move into and out of nodes', () => {
      const { run } = setup(math);

      run((handle) => handle.run('moveRight'));
      expect(run((handle) => handle.run('moveRight')).selection).toEqual(
        makeSelection([1, 0], 0),
      );
      expect(run((handle) => handle.run('moveLeft')).selection).toEqual(
        makeSelection([], 1),
      );
    });

    test('extendRight and extendLeft extend the selection', () => {
      const { run } = setup(math);

      run((handle) => handle.run('extendRight'));
      run((handle) => handle.run('extendRight'));
      expect(run((handle) => handle.getState()).selection).toEqual(
        makeRangeSelection([], 0, [], 2),
      );
      expect(run((handle) => handle.run('extendLeft')).selection).toEqual(
        makeRangeSelection([], 0, [], 1),
      );
    });

    test('moveDown and moveUp move between the parts of a fraction', () => {
      const { run } = setup(math);

      run((handle) => select(handle, makeSelection([1, 0], 1)));
      expect(
        run((handle) => handle.run('moveDown')).selection.focus.path,
      ).toEqual([1, 1]);
      expect(
        run((handle) => handle.run('moveUp')).selection.focus.path,
      ).toEqual([1, 0]);
    });

    test('moveToRowStart and moveToRowEnd move within the row', () => {
      const numerator = row([
        frac([char('1'), char('2'), char('3')], [char('4')]),
      ]);
      const { run } = setup(numerator);

      run((handle) => select(handle, makeSelection([0, 0], 1)));
      expect(run((handle) => handle.run('moveToRowEnd')).selection).toEqual(
        makeSelection([0, 0], 3),
      );
      expect(run((handle) => handle.run('moveToRowStart')).selection).toEqual(
        makeSelection([0, 0], 0),
      );
    });

    test('moveToStart and moveToEnd move to the ends of everything', () => {
      const { run } = setup(math);

      run((handle) => select(handle, makeSelection([1, 0], 0)));
      expect(run((handle) => handle.run('moveToEnd')).selection).toEqual(
        makeSelection([], 3),
      );
      expect(run((handle) => handle.run('moveToStart')).selection).toEqual(
        makeSelection([], 0),
      );
    });

    test('extendToStart and extendToEnd extend the selection to the ends of everything', () => {
      const { run } = setup(math);

      run((handle) => handle.run('moveRight'));
      expect(run((handle) => handle.run('extendToEnd')).selection).toEqual(
        makeRangeSelection([], 1, [], 3),
      );

      run((handle) => select(handle, makeSelection([], 2)));
      expect(run((handle) => handle.run('extendToStart')).selection).toEqual(
        makeRangeSelection([], 2, [], 0),
      );
    });

    test('exitRowForward and exitRowBackward move out of the row the cursor is in', () => {
      const { run } = setup(math);

      run((handle) => select(handle, makeSelection([1, 1], 0)));
      expect(run((handle) => handle.run('exitRowForward')).selection).toEqual(
        makeSelection([], 2),
      );
      run((handle) => select(handle, makeSelection([1, 1], 0)));
      expect(run((handle) => handle.run('exitRowBackward')).selection).toEqual(
        makeSelection([], 1),
      );
    });
  });

  describe('selecting', () => {
    test('a SetSelection action sets the selection', () => {
      const { run, onChange } = setup(row([char('a'), char('b')]));

      const state = run((handle) =>
        select(handle, makeRangeSelection([], 0, [], 2)),
      );

      expect(state.selection).toEqual(makeRangeSelection([], 0, [], 2));
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    test('a SetSelection action ignores a selection outside the math', () => {
      const { run, onChange } = setup(row([char('a')]));

      const state = run((handle) => select(handle, makeSelection([], 5)));

      expect(state.selection).toEqual(makeSelection([], 0));
      expect(onChange).not.toHaveBeenCalled();
    });

    test("run('selectAll') selects everything", () => {
      const { run } = setup(row([char('a'), char('b')]));

      expect(run((handle) => handle.run('selectAll')).selection).toEqual(
        makeRangeSelection([], 0, [], 2),
      );
    });

    test("changing the selection isn't an undo step", () => {
      const { run, handle } = setup(row([char('a')]));

      run((handle) => handle.run('selectAll'));

      expect(handle.canUndo()).toBe(false);
    });
  });

  describe('run: structures', () => {
    test('insertFraction takes the term before the cursor as the numerator', () => {
      const { run } = setup();

      run((handle) => handle.insert('x=2'));
      const state = run((handle) => handle.run('insertFraction'));

      expect(tex(state)).toBe('x=\\frac{2}{}');
      expect(state.selection).toEqual(makeSelection([2, 1], 0));
    });

    test('insertFraction with nothing to take puts the cursor in the numerator', () => {
      const { run } = setup();

      run((handle) => handle.insert('x='));
      const state = run((handle) => handle.run('insertFraction'));

      expect(tex(state)).toBe('x=\\frac{}{}');
      expect(state.selection).toEqual(makeSelection([2, 0], 0));
    });

    test('insertFraction makes the selection the numerator', () => {
      const { run } = setup(row([char('a'), char('+'), char('b')]));

      run((handle) => handle.run('selectAll'));
      const state = run((handle) => handle.run('insertFraction'));

      expect(tex(state)).toBe('\\frac{a+b}{}');
      expect(state.selection).toEqual(makeSelection([0, 1], 0));
    });

    test('insertSqrt puts the cursor in the radicand', () => {
      const { run } = setup();

      const state = run((handle) => handle.run('insertSqrt'));

      expect(tex(state)).toBe('\\sqrt{}');
      expect(state.selection).toEqual(makeSelection([0, 1], 0));
    });

    test('insertSqrt makes the selection the radicand', () => {
      const { run } = setup(row([char('a'), char('b')]));

      run((handle) => handle.run('selectAll'));
      const state = run((handle) => handle.run('insertSqrt'));

      expect(tex(state)).toBe('\\sqrt{ab}');
    });

    test('insertSuperscript and insertSubscript move into the new script', () => {
      const { run } = setup(row([char('x')]));

      run((handle) => handle.run('moveToRowEnd'));
      const sup = run((handle) => handle.run('insertSuperscript'));
      expect(sup.selection).toEqual(makeSelection([1, 1], 0));

      run((handle) => handle.insert('2'));
      run((handle) => handle.run('exitRowBackward'));
      const sub = run((handle) => handle.run('insertSubscript'));
      expect(sub.selection).toEqual(makeSelection([1, 0], 0));

      const state = run((handle) => handle.insert('i'));
      expect(tex(state)).toBe('x_{i}^{2}');
    });
  });

  describe('run: undo and redo', () => {
    test('undo and redo step through changes to the content', () => {
      const { run, handle, onChange } = setup();

      run((handle) => handle.insert('a'));
      run((handle) => handle.insert('b'));
      expect(handle.canUndo()).toBe(true);
      expect(handle.canRedo()).toBe(false);

      expect(tex(run((handle) => handle.run('undo')))).toBe('a');
      expect(handle.canRedo()).toBe(true);
      expect(tex(run((handle) => handle.run('redo')))).toBe('ab');
      expect(onChange).toHaveBeenCalledTimes(4);
    });

    test('undo with nothing to undo returns the state and does nothing', () => {
      const { run, handle, onChange } = setup(row([char('a')]));

      const state = run((handle) => handle.run('undo'));

      expect(state).toBe(handle.getState());
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe('focus', () => {
    test("methods don't move focus", () => {
      const { run, input } = setup();

      run((handle) => handle.insert('x'));

      expect(document.activeElement).not.toBe(input);
    });

    test('focus and blur focus and blur the input', () => {
      const { run, input } = setup();

      run((handle) => handle.focus());
      expect(document.activeElement).toBe(input);

      run((handle) => handle.blur());
      expect(document.activeElement).not.toBe(input);
    });
  });

  test('works while the editor is readonly', () => {
    const { run } = setup(row([]), { readonly: true });

    expect(tex(run((handle) => handle.insert('x')))).toBe('x');
  });

  test('a new row replaces the state the handle reads', () => {
    const { run, rerender, handle } = setup(row([char('a')]));

    run((handle) => handle.insert('b'));
    act(() => rerender(row([char('z')])));

    expect(tex(handle.getState())).toBe('z');
    expect(handle.canUndo()).toBe(false);
  });
});

// Typing, the mouse, shortcuts and the handle all change the editor the same
// way: against the latest state, through the undo history, with onChange.
describe('one path for every input', () => {
  test('typing right after a handle call builds on what the call did', () => {
    const { handle, input } = setup();
    act(() => input.focus());

    // Neither change waits for a render in between.
    handle.insert('a');
    fireEvent.keyDown(input, { key: 'b' });

    expect(tex(handle.getState())).toBe('ab');
  });

  test('typing calls onChange with the new state', () => {
    const { handle, input, onChange } = setup();
    act(() => input.focus());

    fireEvent.keyDown(input, { key: 'x' });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(handle.getState());
  });

  test('typing maps characters the way insert does', () => {
    const { handle, input } = setup();
    act(() => input.focus());

    for (const key of ['(', '-', '*', ')']) {
      fireEvent.keyDown(input, { key });
    }

    // The brackets pair up into one delimited node holding − and ·.
    const [node] = handle.getState().row.children;
    expect(node.type).toBe('delimited');
    expect(
      node.type === 'delimited'
        ? node.children[0].children.map((child) =>
            child.type === 'char' ? child.value : child.type,
          )
        : [],
    ).toEqual(['\u2212', '\u00B7']);
  });

  test('a shortcut and a handle call share the undo history', () => {
    const { handle, input } = setup();
    act(() => input.focus());

    handle.insert('a');
    fireEvent.keyDown(input, { key: 'b' });
    // Undo through the handle takes back the typed b, then the inserted a.
    expect(tex(run((h) => h.run('undo')))).toBe('a');
    expect(tex(run((h) => h.run('undo')))).toBe('');

    function run(fn: (h: MathEditorHandle) => Editor.State): Editor.State {
      let result = handle.getState();
      act(() => {
        result = fn(handle);
      });
      return result;
    }
  });

  test('Enter submits the latest state, including a handle call just before it', () => {
    const onSubmit = vi.fn();
    const { handle, input } = setup(row([]), { onSubmit });
    act(() => input.focus());

    handle.insert('x');
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(tex(onSubmit.mock.calls[0][0] as Editor.State)).toBe('x');
  });

  test('holding Shift selects with the arrow keys, and releasing it stops', () => {
    const { handle, input } = setup(row([char('a'), char('b')]));
    act(() => input.focus());

    fireEvent.keyDown(input, { key: 'Shift' });
    expect(handle.getState().selecting).toBe(true);
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    fireEvent.keyUp(input, { key: 'Shift' });

    expect(handle.getState().selecting).toBe(false);
    expect(handle.getState().selection).toEqual(
      makeRangeSelection([], 0, [], 1),
    );
  });

  test('selecting with the mouse calls onChange', () => {
    const { container, onChange } = setup(
      row([char('a'), char('b'), char('c')]),
    );
    const textbox = container.querySelector('[role="textbox"]') as Element;

    // jsdom puts every element at (0, 0), so these are points in the SVG.
    fireEvent.mouseDown(textbox, { clientX: 1, clientY: 30 });
    fireEvent.mouseUp(textbox, { clientX: 1, clientY: 30 });

    expect(onChange).toHaveBeenCalled();
  });
});
