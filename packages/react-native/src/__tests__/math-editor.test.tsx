/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';

import type { MathEditorHandle, MathEditorProps } from '../math-editor';
import { FontProvider } from './font-provider';
import { loadStix, loadStixBaseOnly } from './fonts';

vi.mock('@shopify/react-native-skia', () => import('./skia-mock'));

const { MathEditor } = await import('../math-editor');

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});

const tex = (state: Editor.State): string => Tex.print(state.row);

type Rendered = {
  readonly handle: React.RefObject<MathEditorHandle | null>;
  // The hidden input that takes the keys.
  readonly input: HTMLInputElement;
  readonly editor: HTMLElement;
  readonly rerender: (props: Partial<MathEditorProps>) => void;
};

const renderEditor = (props: Partial<MathEditorProps> = {}): Rendered => {
  const handle = React.createRef<MathEditorHandle>();
  const element = (more: Partial<MathEditorProps>): React.ReactElement => (
    <FontProvider value={stix}>
      <MathEditor
        ref={handle}
        math={Editor.builders.row([])}
        testID="editor"
        {...props}
        {...more}
      />
    </FontProvider>
  );
  const result = render(element({}));
  return {
    handle,
    input: screen.getByTestId<HTMLInputElement>('editor-input'),
    editor: screen.getByTestId('editor'),
    rerender: (more) => result.rerender(element(more)),
  };
};

// A key press on a hardware keyboard, which react-native-web passes to
// onKeyPress. On the web the editor keeps the character out of the input, so
// no text change follows.
const press = (input: HTMLElement, key: string, init: object = {}): void => {
  fireEvent.keyDown(input, { key, ...init });
};

const type = (input: HTMLElement, keys: string): void => {
  for (const key of keys) {
    press(input, key);
  }
};

// Text that reaches the input without key presses, as from autocomplete,
// dictation or an IME.
const changeText = (input: HTMLElement, text: string): void => {
  fireEvent.change(input, { target: { value: text } });
};

// The cursor, drawn as a filled rect in the selection layer, is the only
// rect in an editor with no selection, placeholders or hitboxes.
const cursorIsDrawn = (): boolean =>
  screen.getByTestId('canvas').querySelector('sk-rect') !== null;

describe('MathEditor', () => {
  describe('typing', () => {
    test('types characters', () => {
      const onChange = vi.fn();
      const { handle, input } = renderEditor({ onChange });
      type(input, 'x+1');
      expect(tex(handle.current!.getState())).toEqual('x+1');
      expect(tex(onChange.mock.lastCall![0])).toEqual('x+1');
    });

    test('Backspace deletes', () => {
      const { handle, input } = renderEditor({ math: Tex.parse('ab') });
      act(() => {
        handle.current!.run('moveToEnd');
      });
      press(input, 'Backspace');
      expect(tex(handle.current!.getState())).toEqual('a');
    });

    test('the arrow keys move the cursor', () => {
      const { handle, input } = renderEditor({ math: Tex.parse('ab') });
      act(() => {
        handle.current!.run('moveToEnd');
      });
      press(input, 'ArrowLeft');
      type(input, 'c');
      expect(tex(handle.current!.getState())).toEqual('acb');
      press(input, 'ArrowRight');
      type(input, 'd');
      expect(tex(handle.current!.getState())).toEqual('acbd');
    });

    test('ArrowUp and ArrowDown move between a numerator and denominator', () => {
      const { handle, input } = renderEditor();
      type(input, '1/2');
      press(input, 'ArrowUp');
      type(input, '0');
      expect(tex(handle.current!.getState())).toEqual('\\frac{10}{2}');
      press(input, 'ArrowDown');
      type(input, '3');
      expect(tex(handle.current!.getState())).toEqual('\\frac{10}{23}');
    });

    test('/ makes a fraction, ^ a superscript and _ a subscript', () => {
      const { handle, input } = renderEditor();
      type(input, '1/2');
      press(input, 'ArrowRight');
      type(input, '+x^2');
      press(input, 'ArrowRight');
      type(input, '+a_n');
      expect(tex(handle.current!.getState())).toEqual(
        '\\frac{1}{2}+x^{2}+a_{n}',
      );
    });

    test("a letter with Ctrl or Cmd held isn't typed", () => {
      const { handle, input } = renderEditor();
      press(input, 'z', { ctrlKey: true });
      press(input, 'r', { metaKey: true });
      expect(tex(handle.current!.getState())).toEqual('');
    });

    test('Shift on its own does nothing', () => {
      const { handle, input } = renderEditor({ math: Tex.parse('ab') });
      act(() => {
        handle.current!.run('moveToEnd');
      });
      press(input, 'Shift');
      press(input, 'ArrowLeft');
      expect(
        Editor.SelectionUtils.isCollapsed(handle.current!.getState().selection),
      ).toBe(true);
    });
  });

  describe('text without key presses', () => {
    test('is inserted, and the input is cleared', () => {
      const { handle, input } = renderEditor();
      changeText(input, 'x-1');
      expect(tex(handle.current!.getState())).toEqual('x-1');
      expect(input.value).toEqual('');
    });

    // On the web, key presses keep their characters out of the input, so
    // text that comes later, such as a paste, is all typed. How iOS and
    // Android differ is tested in math-editor.native.test.tsx.
    test('text after key presses is typed in full on the web', () => {
      const { handle, input } = renderEditor();
      type(input, 'xy');
      changeText(input, 'xy');
      expect(tex(handle.current!.getState())).toEqual('xyxy');
    });
  });

  test('Enter calls onSubmit with the state and keeps the focus', () => {
    const onSubmit = vi.fn();
    const { input } = renderEditor({ math: Tex.parse('x'), onSubmit });
    act(() => input.focus());
    press(input, 'Enter');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(tex(onSubmit.mock.calls[0][0])).toEqual('x');
    expect(document.activeElement).toBe(input);
  });

  describe('focus', () => {
    test('focusing draws the cursor, and blurring hides it', () => {
      const onFocus = vi.fn();
      const onBlur = vi.fn();
      const { input } = renderEditor({
        math: Tex.parse('x'),
        onFocus,
        onBlur,
      });
      expect(cursorIsDrawn()).toBe(false);
      act(() => input.focus());
      expect(cursorIsDrawn()).toBe(true);
      expect(onFocus).toHaveBeenCalledTimes(1);
      act(() => input.blur());
      expect(cursorIsDrawn()).toBe(false);
      expect(onBlur).toHaveBeenCalledTimes(1);
    });

    test('pressing the editor focuses it', () => {
      const { editor, input } = renderEditor();
      fireEvent.click(editor);
      expect(document.activeElement).toBe(input);
    });

    test('the cursor blinks while focused, and shows again on each change', () => {
      vi.useFakeTimers();
      try {
        const { input } = renderEditor({ math: Tex.parse('x') });
        act(() => input.focus());
        expect(cursorIsDrawn()).toBe(true);
        act(() => {
          vi.advanceTimersByTime(500);
        });
        expect(cursorIsDrawn()).toBe(false);
        act(() => {
          vi.advanceTimersByTime(500);
        });
        expect(cursorIsDrawn()).toBe(true);
        act(() => {
          vi.advanceTimersByTime(500);
        });
        expect(cursorIsDrawn()).toBe(false);
        press(input, 'y');
        expect(cursorIsDrawn()).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    test('showSoftInputOnFocus is passed to the input', () => {
      // On the web, inputmode="none" keeps the soft keyboard down.
      const { input } = renderEditor({ showSoftInputOnFocus: false });
      expect(input).toHaveAttribute('inputmode', 'none');
    });
  });

  test("readonly: keys and text change nothing, and the input isn't editable", () => {
    const onChange = vi.fn();
    const { handle, input } = renderEditor({
      math: Tex.parse('x'),
      readonly: true,
      onChange,
    });
    type(input, 'ab');
    press(input, 'Backspace');
    changeText(input, 'c');
    expect(tex(handle.current!.getState())).toEqual('x');
    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveAttribute('readonly');
  });

  test('turns off autocorrect and autocapitalize', () => {
    const { input } = renderEditor();
    expect(input).toHaveAttribute('autocorrect', 'off');
    expect(input).toHaveAttribute('autocapitalize', 'none');
    expect(input).toHaveAttribute('spellcheck', 'false');
  });

  describe('the handle', () => {
    test('focus and blur focus the input', () => {
      const { handle, input } = renderEditor();
      act(() => handle.current!.focus());
      expect(document.activeElement).toBe(input);
      act(() => handle.current!.blur());
      expect(document.activeElement).not.toBe(input);
    });

    test('refresh does nothing', () => {
      const onChange = vi.fn();
      const { handle } = renderEditor({ onChange });
      act(() => handle.current!.refresh());
      expect(onChange).not.toHaveBeenCalled();
    });

    test('insert, run and apply change the state that getState returns, call onChange once each, re-render the editor and can be undone', () => {
      const onChange = vi.fn();
      const { handle, editor } = renderEditor({ onChange });
      act(() => {
        handle.current!.insert('x+1');
      });
      expect(tex(handle.current!.getState())).toEqual('x+1');
      act(() => {
        handle.current!.run('moveToStart');
      });
      expect(handle.current!.getState().selection.focus.offset).toEqual(0);
      act(() => {
        handle.current!.apply({ type: 'InsertChar', char: '2' });
      });
      expect(tex(handle.current!.getState())).toEqual('2x+1');
      expect(onChange).toHaveBeenCalledTimes(3);
      // The label follows the math.
      expect(editor).toHaveAttribute('aria-label', '2x+1');
      act(() => {
        handle.current!.run('undo');
      });
      expect(tex(handle.current!.getState())).toEqual('x+1');
    });
  });

  describe('accessibility', () => {
    test("the math's TeX is the label", () => {
      const { editor } = renderEditor({ math: Tex.parse('\\frac{1}{2}') });
      expect(editor).toHaveAttribute('aria-label', '\\frac{1}{2}');
    });

    test('aria-label names it, and the TeX is its value', () => {
      const { editor } = renderEditor({
        math: Tex.parse('x'),
        'aria-label': 'Answer',
      });
      expect(editor).toHaveAttribute('aria-label', 'Answer');
      expect(editor).toHaveAttribute('aria-valuetext', 'x');
    });

    test('the input is hidden from screen readers', () => {
      const { input } = renderEditor();
      expect(input).toHaveAttribute('aria-hidden', 'true');
    });
  });

  test('onCursorMove gets the cursor in window coordinates', async () => {
    const onCursorMove = vi.fn();
    const { input } = renderEditor({ onCursorMove });
    // The editor is measured asynchronously.
    await waitFor(() => expect(onCursorMove).toHaveBeenCalled());
    onCursorMove.mockClear();
    type(input, 'x');
    await waitFor(() => expect(onCursorMove).toHaveBeenCalled());
    const rect = onCursorMove.mock.lastCall![0];
    // jsdom puts everything at (0, 0), so the box is the cursor's place in
    // the drawing, after the x.
    expect(rect.left).toBeGreaterThan(10);
    expect(rect.width).toBeGreaterThan(0);
    expect(rect.right).toBeCloseTo(rect.left + rect.width);
    expect(rect.bottom).toBeCloseTo(rect.top + rect.height);
  });

  test('a new row starts the editor over', () => {
    const { handle, input, rerender } = renderEditor({ math: Tex.parse('a') });
    type(input, 'b');
    rerender({ math: Tex.parse('c') });
    expect(tex(handle.current!.getState())).toEqual('c');
  });
});

describe('onMissingGlyph', () => {
  test('reports each character the font can’t draw once, as the math changes', async () => {
    const base = await loadStixBaseOnly();
    const onMissingGlyph = vi.fn();
    const element = (callback: typeof onMissingGlyph): React.ReactElement => (
      <FontProvider value={base}>
        <MathEditor
          math={Tex.parse('\\theta+\\theta')}
          onMissingGlyph={callback}
          testID="editor"
        />
      </FontProvider>
    );
    const { rerender } = render(element(onMissingGlyph));
    expect(onMissingGlyph).toHaveBeenCalledTimes(1);
    expect(onMissingGlyph).toHaveBeenCalledWith('θ', 'trig-geometry');

    // Typing changes the math, but not what's missing from it.
    const input = screen.getByTestId<HTMLInputElement>('editor-input');
    fireEvent.focus(input);
    type(input, 'x');
    expect(onMissingGlyph).toHaveBeenCalledTimes(1);

    // A new callback is called with the same characters only once they
    // change.
    const next = vi.fn();
    rerender(element(next));
    expect(next).not.toHaveBeenCalled();
  });
});
