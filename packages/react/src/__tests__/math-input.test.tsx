/**
 * @vitest-environment jsdom
 */
// MathInput: its placeholder, the data attributes for its state, click to
// focus, `unstyled` and the textbox's accessible name.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';

import MathInput from '../math-input';
import type { MathInputProps } from '../math-input';
import { FontDataContext } from '../font-data-context';
import type { MathEditorHandle } from '../editor-handle';

const { row, char } = Editor.builders;
const { makeSelection } = Editor.SelectionUtils;

const ASSETS = path.join(__dirname, '../../../../assets');

let fontData: FontData;

beforeAll(async () => {
  const font = await parse(
    new Blob([fs.readFileSync(path.join(ASSETS, 'STIX2Math.otf'))]),
  );
  fontData = getFontData(font, 'STIX2');
});

type Setup = {
  readonly root: HTMLElement;
  readonly textbox: HTMLElement;
  readonly input: HTMLInputElement;
  readonly handle: MathEditorHandle;
  readonly rerender: (props: MathInputProps) => void;
};

const setup = (props: MathInputProps = {}): Setup => {
  const ref = React.createRef<MathEditorHandle>();
  const element = (p: MathInputProps): React.ReactElement => (
    <FontDataContext.Provider value={fontData}>
      <MathInput ref={ref} {...p} />
    </FontDataContext.Provider>
  );
  const { container, rerender } = render(element(props));
  const root = container.querySelector<HTMLElement>('[data-part="root"]');
  const textbox = container.querySelector<HTMLElement>('[role="textbox"]');
  const input = container.querySelector('input');
  if (!root || !textbox || !input || !ref.current) {
    throw new Error('MathInput did not render');
  }
  return {
    root,
    textbox,
    input,
    handle: ref.current,
    rerender: (p) => rerender(element(p)),
  };
};

const abc = (): Editor.types.CharRow => row([char('a'), char('b'), char('c')]);

// Stands in for layout, which jsdom doesn't do: the math part's box.
const placeMath = (root: HTMLElement, left: number, right: number): void => {
  // The editor's element, whose position decides which end of the math a
  // click on the box's padding goes to.
  const editor = root.querySelector<HTMLElement>('[role="textbox"]');
  if (!editor) {
    throw new Error('No editor');
  }
  editor.getBoundingClientRect = () =>
    ({
      left,
      right,
      top: 0,
      bottom: 40,
      width: right - left,
      height: 40,
      x: left,
      y: 0,
    }) as DOMRect;
};

describe('placeholder', () => {
  test('shows while the row is empty', () => {
    const { root } = setup({ placeholder: 'Enter an expression' });
    const placeholder = root.querySelector('[data-part="placeholder"]');
    expect(placeholder).toHaveTextContent('Enter an expression');
    expect(placeholder).toHaveAttribute('aria-hidden', 'true');
  });

  test('is hidden while there is math', () => {
    const { root } = setup({ placeholder: 'Enter an expression', row: abc() });
    expect(root.querySelector('[data-part="placeholder"]')).toBeNull();
  });

  test('goes once something is typed, and comes back once it is deleted', () => {
    const { root, handle } = setup({ placeholder: 'x = …' });
    act(() => {
      handle.insert('x');
    });
    expect(root.querySelector('[data-part="placeholder"]')).toBeNull();
    act(() => {
      handle.run('deleteBackward');
    });
    expect(root.querySelector('[data-part="placeholder"]')).not.toBeNull();
  });

  test('follows a new row', () => {
    const { root, rerender } = setup({ placeholder: '?' });
    rerender({ placeholder: '?', row: abc() });
    expect(root.querySelector('[data-part="placeholder"]')).toBeNull();
    rerender({ placeholder: '?', row: row([]) });
    expect(root.querySelector('[data-part="placeholder"]')).not.toBeNull();
  });

  test('can be any node', () => {
    const { textbox } = setup({
      placeholder: (
        <>
          <svg data-testid="icon" /> Type here
        </>
      ),
      'aria-placeholder': 'Type here',
    });
    expect(screen.getByTestId('icon')).toBeInTheDocument();
    expect(textbox).toHaveAttribute('aria-placeholder', 'Type here');
  });

  test('a string placeholder is the textbox’s aria-placeholder', () => {
    const { textbox } = setup({ placeholder: 'Enter an expression' });
    expect(textbox).toHaveAttribute('aria-placeholder', 'Enter an expression');
  });
});

describe('data attributes', () => {
  test('default to a medium, outlined, empty input', () => {
    const { root } = setup();
    expect(root).toHaveAttribute('data-size', 'medium');
    expect(root).toHaveAttribute('data-variant', 'outlined');
    expect(root).toHaveAttribute('data-empty', '');
    for (const name of [
      'data-focused',
      'data-invalid',
      'data-disabled',
      'data-readonly',
      'data-inline',
    ]) {
      expect(root).not.toHaveAttribute(name);
    }
  });

  test('match the props', () => {
    const { root, textbox } = setup({
      row: abc(),
      size: 'large',
      variant: 'underlined',
      invalid: true,
      disabled: true,
      readOnly: true,
      inline: true,
    });
    expect(root).toHaveAttribute('data-size', 'large');
    expect(root).toHaveAttribute('data-variant', 'underlined');
    expect(root).not.toHaveAttribute('data-empty');
    expect(root).toHaveAttribute('data-invalid', '');
    expect(root).toHaveAttribute('data-disabled', '');
    expect(root).toHaveAttribute('data-readonly', '');
    expect(root).toHaveAttribute('data-inline', '');
    expect(textbox).toHaveAttribute('aria-invalid', 'true');
    expect(textbox).toHaveAttribute('aria-disabled', 'true');
    expect(textbox).toHaveAttribute('aria-readonly', 'true');
  });

  test('data-focused follows focus', () => {
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    const { root, input } = setup({ onFocus, onBlur });
    act(() => {
      input.focus();
    });
    expect(root).toHaveAttribute('data-focused', '');
    expect(onFocus).toHaveBeenCalledTimes(1);
    act(() => {
      input.blur();
    });
    expect(root).not.toHaveAttribute('data-focused');
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  test('data-empty follows the row', () => {
    const { root, handle } = setup();
    act(() => {
      handle.insert('1');
    });
    expect(root).not.toHaveAttribute('data-empty');
  });

  test('every part has data-scope and a data-part', () => {
    const { root } = setup({ placeholder: '?', suffix: 'cm' });
    const parts = [root, ...root.querySelectorAll('[data-part]')];
    expect(parts.map((part) => part.getAttribute('data-part'))).toEqual([
      'root',
      'math',
      'placeholder',
      'suffix',
    ]);
    for (const part of parts) {
      expect(part).toHaveAttribute('data-scope', 'math-input');
    }
    expect(root.querySelector('[data-part="math"]')).not.toBeNull();
    expect(root.querySelector('[data-part="placeholder"]')).not.toBeNull();
    expect(root.querySelector('[data-part="suffix"]')).toHaveTextContent('cm');
  });
});

describe('click to focus', () => {
  test('a click after the math focuses the editor at the end', () => {
    const { root, input, handle } = setup({ row: abc() });
    placeMath(root, 20, 60);
    fireEvent.mouseDown(root, { button: 0, clientX: 200 });
    expect(input).toHaveFocus();
    expect(handle.getState().selection).toEqual(makeSelection([], 3));
  });

  test('a click before the math focuses the editor at the start', () => {
    const { root, input, handle } = setup({ row: abc() });
    act(() => {
      handle.run('moveToEnd');
    });
    placeMath(root, 20, 60);
    fireEvent.mouseDown(root, { button: 0, clientX: 5 });
    expect(input).toHaveFocus();
    expect(handle.getState().selection).toEqual(makeSelection([], 0));
  });

  test('keeps focus from going to the page', () => {
    const { root } = setup({ row: abc() });
    placeMath(root, 20, 60);
    const event = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
      button: 0,
      clientX: 200,
    });
    act(() => {
      root.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
  });

  test('dragging from the padding into the math selects from that end', () => {
    const { root, handle } = setup({ row: abc() });
    placeMath(root, 20, 60);
    // After the math, so the drag starts at its end.
    fireEvent.mouseDown(root, { button: 0, clientX: 200, clientY: 30 });
    expect(handle.getState().selection).toEqual(makeSelection([], 3));

    // jsdom puts the editor's SVG at (0, 0), so x = 1 is before the first
    // character.
    fireEvent.mouseMove(document.body, {
      buttons: 1,
      clientX: 1,
      clientY: 30,
    });
    fireEvent.mouseUp(document.body, { clientX: 1, clientY: 30 });
    expect(
      Editor.SelectionUtils.getPathAndRange(handle.getState().selection),
    ).toEqual({ path: [], start: 0, end: 3 });

    // The drag has ended.
    fireEvent.mouseMove(document.body, { clientX: 1000, clientY: 30 });
    expect(
      Editor.SelectionUtils.getPathAndRange(handle.getState().selection),
    ).toEqual({ path: [], start: 0, end: 3 });
  });

  test('a click on the math is left to the editor', () => {
    const { textbox, handle } = setup({ row: abc() });
    const run = vi.spyOn(handle, 'run');
    // The editor puts the cursor where the math was clicked, rather than at
    // an end of it.
    fireEvent.mouseDown(textbox, { button: 0, clientX: 200 });
    expect(run).not.toHaveBeenCalled();
  });

  test('a click on a control in the suffix is left to it', () => {
    const { root, input } = setup({
      row: abc(),
      suffix: <button type="button">Clear</button>,
    });
    placeMath(root, 20, 60);
    const button = screen.getByRole('button', { name: 'Clear' });
    const event = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
      button: 0,
      clientX: 200,
    });
    act(() => {
      button.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(input).not.toHaveFocus();
  });

  test('a click on text in the suffix focuses the editor', () => {
    const { root, input } = setup({ row: abc(), suffix: 'cm' });
    placeMath(root, 20, 60);
    const suffix = root.querySelector('[data-part="suffix"]') as HTMLElement;
    fireEvent.mouseDown(suffix, { button: 0, clientX: 200 });
    expect(input).toHaveFocus();
  });

  test('does nothing for a disabled or read-only input, or another button', () => {
    for (const props of [{ disabled: true }, { readOnly: true }, {}]) {
      const { root, input } = setup({ row: abc(), ...props });
      placeMath(root, 20, 60);
      const button = 'disabled' in props || 'readOnly' in props ? 0 : 2;
      fireEvent.mouseDown(root, { button, clientX: 200 });
      expect(input).not.toHaveFocus();
    }
  });
});

describe('styling', () => {
  test('adds className, style and classNames to the parts', () => {
    const { root } = setup({
      placeholder: '?',
      suffix: '!',
      className: 'mine',
      style: { width: 300 },
      classNames: {
        root: 'root',
        math: 'math',
        placeholder: 'hint',
        suffix: 'end',
      },
    });
    expect(root).toHaveClass('mine', 'root');
    expect(root.style.width).toBe('300px');
    expect(root.querySelector('[data-part="math"]')).toHaveClass('math');
    expect(root.querySelector('[data-part="placeholder"]')).toHaveClass('hint');
    expect(root.querySelector('[data-part="suffix"]')).toHaveClass('end');
  });

  test('a custom fontSize scales the size’s padding and minimum height', () => {
    // The stylesheet multiplies the size's padding and minimum height by
    // --_math-input-scale, so this checks the factor MathInput sets.
    const scale = (props: MathInputProps): string =>
      setup(props).root.style.getPropertyValue('--_math-input-scale');
    expect(scale({})).toBe('');
    expect(scale({ size: 'small', fontSize: 32 })).toBe('2');
    expect(scale({ fontSize: 11 })).toBe('0.5');
    expect(scale({ inline: true, fontSize: 27 })).toBe('1.5');
    expect(scale({ fontSize: 44, unstyled: true })).toBe('');
    // A size that isn't positive leaves the padding and minimum height alone.
    expect(scale({ fontSize: 0 })).toBe('');
    expect(scale({ fontSize: -10 })).toBe('');
  });

  test('style still applies alongside a custom fontSize', () => {
    const { root } = setup({ fontSize: 44, style: { width: 300 } });
    expect(root.style.width).toBe('300px');
    expect(root.style.getPropertyValue('--_math-input-scale')).toBe('2');
  });

  test('unstyled drops the built-in classes and keeps the behaviour', () => {
    const styled = setup({ placeholder: '?', suffix: '!' }).root;
    const builtIn = (selector: string): readonly string[] => [
      ...(styled.querySelector(selector) ?? styled).classList,
    ];
    expect(builtIn('[data-part="root"]').length).toBeGreaterThan(0);

    const { root, input } = setup({
      placeholder: '?',
      suffix: '!',
      unstyled: true,
      className: 'mine',
      classNames: { placeholder: 'hint' },
    });
    expect([...root.classList]).toEqual(['mine']);
    expect([...root.querySelector('[data-part="math"]')!.classList]).toEqual(
      [],
    );
    expect([
      ...root.querySelector('[data-part="placeholder"]')!.classList,
    ]).toEqual(['hint']);
    expect([...root.querySelector('[data-part="suffix"]')!.classList]).toEqual(
      [],
    );

    // The placeholder, the data attributes and click to focus still work.
    expect(root).toHaveAttribute('data-empty', '');
    placeMath(root, 20, 60);
    fireEvent.mouseDown(root, { button: 0, clientX: 200 });
    expect(input).toHaveFocus();
  });
});

describe('accessibility', () => {
  test('aria-label names the textbox', () => {
    setup({ 'aria-label': 'The root' });
    expect(
      screen.getByRole('textbox', { name: 'The root' }),
    ).toBeInTheDocument();
  });

  test('aria-labelledby and aria-describedby point at the page’s text', () => {
    render(
      <>
        <span id="label">Formula</span>
        <span id="help">Write the general formula.</span>
      </>,
    );
    setup({ 'aria-labelledby': 'label', 'aria-describedby': 'help' });
    const textbox = screen.getByRole('textbox', { name: 'Formula' });
    expect(textbox).toHaveAccessibleDescription('Write the general formula.');
  });
});

describe('editing', () => {
  test('forwards onChange and onSubmit', () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    const { input, handle } = setup({ onChange, onSubmit });
    act(() => {
      handle.insert('2');
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ row: expect.objectContaining({}) }),
    );
    act(() => {
      input.focus();
    });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
