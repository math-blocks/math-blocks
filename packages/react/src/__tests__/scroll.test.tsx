/**
 * @vitest-environment jsdom
 */
// MathEditor scrolls math that's wider than the editor and keeps the cursor in
// view. See https://github.com/math-blocks/math-blocks/issues/904.
//
// The "scroller" is the <div> inside the editor that wraps the math's <svg>.
// It has `overflow-x: auto`, so it's the element that scrolls; its scrollLeft
// is how far the math is scrolled.
//
// jsdom doesn't lay anything out, so these tests give the editor's scroller a
// width and a working scrollLeft. Every bounding box is at (0, 0), so
// onCursorMove reports the cursor's position in the scroller's content, which
// is enough to check that it's in view. e2e/scroll.spec.ts checks the real
// thing in browsers.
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

import MathEditor from '../math-editor';
import type { CursorRect } from '../math-editor';
import { FontDataContext } from '../font-data-context';
import { getCursorMargin, getScrollLeftToShow } from '../scroll-to-cursor';

const { row, char } = Editor.builders;

const ASSETS = path.join(__dirname, '../../../../assets');

let fontData: FontData;

beforeAll(async () => {
  const font = await parse(
    new Blob([fs.readFileSync(path.join(ASSETS, 'STIX2Math.otf'))]),
  );
  fontData = getFontData(font, 'STIX2');
});

const WIDTH = 200;
const FONT_SIZE = 64;
const MARGIN = getCursorMargin(FONT_SIZE, WIDTH);

// Gives every element a clientWidth of WIDTH and a scrollLeft that keeps what
// it's set to (jsdom's is always 0). A real browser also clamps scrollLeft to
// the content's width; these tests don't rely on that.
const scrollLefts = new WeakMap<Element, number>();
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(WIDTH);
  vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockImplementation(function (
    this: Element,
  ) {
    return scrollLefts.get(this) ?? 0;
  });
  vi.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation(function (
    this: Element,
    value: number,
  ) {
    scrollLefts.set(this, value);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const chars = (text: string): Editor.types.CharAtom[] =>
  [...text].map((c) => char(c));

// Much wider than WIDTH at FONT_SIZE.
const long = row(chars('2x+5=10+3y+7z+8w+4v'));

type Props = Partial<React.ComponentProps<typeof MathEditor>>;

type KeyModifiers = {
  readonly ctrlKey?: boolean;
  readonly shiftKey?: boolean;
};

const found = <T,>(element: T | null): T => {
  if (!element) {
    throw new Error('Element not found');
  }
  return element;
};

type Setup = {
  // The editor's box, the element with role="textbox".
  readonly editor: HTMLElement;
  // The <div> inside the editor that scrolls the math (see the top of the
  // file).
  readonly scroller: HTMLElement;
  readonly svg: SVGSVGElement;
  readonly press: (key: string, modifiers?: KeyModifiers) => void;
  // The cursor's box from the latest onCursorMove call.
  readonly cursor: () => CursorRect;
  readonly expectCursorInView: () => void;
  readonly onCursorMove: ReturnType<typeof vi.fn<(rect: CursorRect) => void>>;
  readonly rerender: (newProps: Props) => void;
};

const setup = (props: Props = {}): Setup => {
  const onCursorMove = vi.fn<(rect: CursorRect) => void>();
  const ui = (props: Props): React.ReactElement => (
    <FontDataContext.Provider value={fontData}>
      <MathEditor
        row={long}
        readonly={false}
        fontSize={FONT_SIZE}
        onCursorMove={onCursorMove}
        {...props}
      />
    </FontDataContext.Provider>
  );
  const { container, rerender } = render(ui(props));
  const editor = found(container.querySelector<HTMLElement>('[role=textbox]'));
  const svg = found(editor.querySelector('svg'));
  const scroller = found(svg.parentElement);
  const input = found(editor.querySelector('input'));
  act(() => input.focus());

  const press = (key: string, modifiers: KeyModifiers = {}): void => {
    act(() => {
      fireEvent.keyDown(input, { key, ...modifiers });
      fireEvent.keyUp(input, { key, ...modifiers });
    });
  };

  const cursor = (): CursorRect => {
    const calls = onCursorMove.mock.calls;
    if (calls.length === 0) {
      throw new Error('onCursorMove was never called');
    }
    return calls[calls.length - 1][0];
  };

  // The cursor's position in the scroller's visible part.
  const cursorInView = (): { left: number; right: number } => ({
    left: cursor().left - scroller.scrollLeft,
    right: cursor().right - scroller.scrollLeft,
  });

  // Checks that the cursor shows, with the margin on both sides (or on one
  // side, at either end of the math).
  const expectCursorInView = (): void => {
    const { left, right } = cursorInView();
    expect(left).toBeGreaterThanOrEqual(Math.min(MARGIN, cursor().left) - 0.01);
    expect(right).toBeLessThanOrEqual(WIDTH - MARGIN + 0.01);
  };

  return {
    editor,
    scroller,
    svg,
    press,
    cursor,
    expectCursorInView,
    onCursorMove,
    rerender: (newProps: Props) => rerender(ui({ ...props, ...newProps })),
  };
};

describe('getScrollLeftToShow', () => {
  const view = { scrollLeft: 100, clientWidth: 200 };

  test("doesn't scroll when the span shows with its margin", () => {
    expect(getScrollLeftToShow(view, 150, 151, 20)).toBe(100);
    expect(getScrollLeftToShow(view, 120, 121, 20)).toBe(100);
    expect(getScrollLeftToShow(view, 279, 280, 20)).toBe(100);
  });

  test('scrolls just enough to show the span past the right edge', () => {
    expect(getScrollLeftToShow(view, 299, 300, 20)).toBe(120);
    expect(getScrollLeftToShow(view, 999, 1000, 20)).toBe(820);
  });

  test('scrolls just enough to show the span past the left edge', () => {
    expect(getScrollLeftToShow(view, 110, 111, 20)).toBe(90);
    expect(getScrollLeftToShow(view, 0, 1, 20)).toBe(0);
  });

  test('never scrolls before the start', () => {
    expect(getScrollLeftToShow(view, 5, 6, 20)).toBe(0);
  });

  test("shrinks the margin when the view can't fit it on both sides", () => {
    // A 21px-wide view, scrolled to the start, and a 1px cursor at 100-101,
    // past its right edge. A 20px margin on both sides would need a view
    // 20 + 1 + 20 = 41px wide, so the margin shrinks to (21 - 1) / 2 = 10px.
    const narrow = { scrollLeft: 0, clientWidth: 21 };
    // Scrolling to 90 shows 90-111: 10px, the cursor, then 10px.
    expect(getScrollLeftToShow(narrow, 100, 101, 20)).toBe(90);
    // With the full 20px margin, it would scroll to 101 + 20 - 21 = 100,
    // putting the cursor at the left edge with no margin there. The next call
    // would then scroll back left to make room, and so on. With the shrunk
    // margin, the next call leaves the view where it is.
    expect(
      getScrollLeftToShow({ ...narrow, scrollLeft: 90 }, 100, 101, 20),
    ).toBe(90);
  });
});

describe('getCursorMargin', () => {
  test('is half an em, but at most a quarter of the width', () => {
    expect(getCursorMargin(64, 1000)).toBe(32);
    expect(getCursorMargin(64, 100)).toBe(25);
  });
});

describe('MathEditor markup', () => {
  test("scrolls inside the editor's box", () => {
    const { editor, scroller } = setup();
    expect(scroller).not.toBe(editor);
    // CSS module class names look like _scroll_5ca723.
    expect(editor.className).toMatch(/_scroll_/);
    expect(scroller.className).toMatch(/_scroller_/);
  });

  test("adds `className` to the editor's box", () => {
    // e.g. a class that sets the editor's max-width.
    const { editor } = setup({ className: 'app-narrow' });
    expect(editor.classList.contains('app-narrow')).toBe(true);
    expect(editor.className).toMatch(/_scroll_/);
  });

  test('clicking the editor focuses its hidden input', () => {
    const { editor } = setup();
    const input = found(editor.querySelector('input'));
    act(() => input.blur());
    expect(document.activeElement).not.toBe(input);
    act(() => {
      fireEvent.click(editor);
    });
    expect(document.activeElement).toBe(input);
  });

  // A press can take away the element under the pointer, such as a selection's
  // highlight, and then the browser fires no click.
  test('pressing the mouse on the editor focuses its hidden input', () => {
    const { editor } = setup();
    const input = found(editor.querySelector('input'));
    act(() => input.blur());
    expect(document.activeElement).not.toBe(input);
    act(() => {
      fireEvent.mouseDown(editor);
    });
    expect(document.activeElement).toBe(input);
  });

  test("keeps an editable editor's scrolling <div> out of the tab order", () => {
    expect(setup().scroller.getAttribute('tabindex')).toBe('-1');
  });

  test("leaves a read-only editor's scrolling <div> focusable, as browsers make it", () => {
    expect(setup({ readonly: true }).scroller.hasAttribute('tabindex')).toBe(
      false,
    );
  });
});

describe('MathEditor scroll to cursor', () => {
  test('starts scrolled to the start, with the cursor there', () => {
    const { scroller, expectCursorInView } = setup();
    expect(scroller.scrollLeft).toBe(0);
    expectCursorInView();
  });

  test('typing at the end keeps the cursor in view', () => {
    const { scroller, press, cursor, expectCursorInView } = setup();
    press('End', { ctrlKey: true });
    const scrolledToEnd = scroller.scrollLeft;
    expect(scrolledToEnd).toBeGreaterThan(0);
    expectCursorInView();
    // The cursor sits one margin from the right edge.
    expect(cursor().right - scrolledToEnd).toBeCloseTo(WIDTH - MARGIN);

    for (const key of ['+', '1', '2', '3']) {
      press(key);
      expectCursorInView();
    }
    expect(scroller.scrollLeft).toBeGreaterThan(scrolledToEnd);
  });

  test('arrow keys scroll only once the cursor reaches an edge', () => {
    const { scroller, press, expectCursorInView } = setup();
    press('End', { ctrlKey: true });
    const atEnd = scroller.scrollLeft;

    // Moving left within the view doesn't scroll.
    press('ArrowLeft');
    expect(scroller.scrollLeft).toBe(atEnd);
    expectCursorInView();

    // Moving further left eventually does, and the cursor stays in view.
    for (let i = 0; i < 18; i++) {
      press('ArrowLeft');
      expectCursorInView();
    }
    expect(scroller.scrollLeft).toBeLessThan(atEnd);
    expect(scroller.scrollLeft).toBe(0);

    for (let i = 0; i < 19; i++) {
      press('ArrowRight');
      expectCursorInView();
    }
    expect(scroller.scrollLeft).toBeCloseTo(atEnd);
  });

  test('deleting keeps the cursor in view', () => {
    const { scroller, press, expectCursorInView } = setup();
    // At the end: each Backspace moves the cursor left as the math shrinks.
    press('End', { ctrlKey: true });
    const atEnd = scroller.scrollLeft;
    for (let i = 0; i < 4; i++) {
      press('Backspace');
      expectCursorInView();
    }
    expect(scroller.scrollLeft).toBeLessThan(atEnd);

    // At the left edge of the view, with math scrolled out of view to the
    // left: deleting moves the cursor past the edge, so the view follows it.
    for (let i = 0; i < 6; i++) {
      press('ArrowLeft');
    }
    const before = scroller.scrollLeft;
    for (let i = 0; i < 4; i++) {
      press('Backspace');
      expectCursorInView();
    }
    expect(scroller.scrollLeft).toBeLessThan(before);
  });

  test('Home and End scroll to the cursor', () => {
    const { scroller, press, expectCursorInView } = setup();
    press('End');
    expect(scroller.scrollLeft).toBeGreaterThan(0);
    expectCursorInView();
    press('Home');
    expect(scroller.scrollLeft).toBe(0);
    expectCursorInView();
  });

  test("keeps a selection's focus in view", () => {
    const { scroller, press, expectCursorInView } = setup();
    press('End', { ctrlKey: true });
    // Select backwards to the start: the focus is at the start.
    press('Home', { ctrlKey: true, shiftKey: true });
    expect(scroller.scrollLeft).toBe(0);
    expectCursorInView();
  });

  test('a new row scrolls to the cursor', () => {
    const { scroller, press, rerender, expectCursorInView } = setup();
    press('End', { ctrlKey: true });
    expect(scroller.scrollLeft).toBeGreaterThan(0);

    rerender({ row: row(chars('1+2+3+4+5+6+7+8+9+10')) });
    // A new row puts the cursor at its start.
    expect(scroller.scrollLeft).toBe(0);
    expectCursorInView();
  });

  test("re-rendering without a change keeps the user's scroll position", () => {
    const { scroller, rerender, onCursorMove } = setup();
    // As if the user scrolled with a trackpad, which doesn't move the cursor.
    scroller.scrollLeft = 123;
    onCursorMove.mockClear();

    rerender({ style: { marginTop: 8 }, onCursorMove: vi.fn() });
    expect(scroller.scrollLeft).toBe(123);
    expect(onCursorMove).not.toHaveBeenCalled();
  });

  test('getting narrower scrolls to the cursor, but getting taller does not', () => {
    // jsdom has no ResizeObserver. This one lets the test say when the
    // scroller resized.
    const callbacks: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          callbacks.push(callback);
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    const resize = (): void => {
      act(() => {
        for (const callback of callbacks) {
          callback();
        }
      });
    };
    try {
      const { scroller, press, cursor } = setup();
      press('End', { ctrlKey: true });
      const wide = scroller.scrollLeft;

      // As if the user scrolled away from the cursor, then the editor got
      // taller but not wider: nothing changes.
      scroller.scrollLeft = 0;
      resize();
      expect(scroller.scrollLeft).toBe(0);
      scroller.scrollLeft = wide;

      // The editor gets narrower, which would put the cursor past its right
      // edge.
      const narrow = WIDTH / 2;
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(
        narrow,
      );
      resize();
      const margin = getCursorMargin(FONT_SIZE, narrow);
      expect(scroller.scrollLeft).toBeGreaterThan(wide);
      expect(cursor().right - scroller.scrollLeft).toBeCloseTo(narrow - margin);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('a new font size scrolls to the cursor', () => {
    const { scroller, press, rerender, expectCursorInView } = setup();
    press('End', { ctrlKey: true });
    const at64 = scroller.scrollLeft;
    rerender({ fontSize: 96 });
    expect(scroller.scrollLeft).toBeGreaterThan(at64);
    expectCursorInView();
  });
});

describe('onCursorMove', () => {
  test("reports the cursor's box in the viewport", () => {
    const { press, cursor, svg } = setup();
    const bounds = { x: 1000, y: 500, width: 0, height: 0 };
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      ...bounds,
      left: 1000,
      top: 500,
      right: 1000,
      bottom: 500,
      toJSON: () => bounds,
    });
    const before = cursor();
    press('ArrowRight');
    const after = cursor();
    expect(after.left).toBeGreaterThan(1000);
    expect(after.left).toBeGreaterThan(before.left + 1000);
    expect(after.top).toBeGreaterThanOrEqual(500);
    expect(after.right - after.left).toBe(after.width);
    expect(after.bottom - after.top).toBe(after.height);
    expect(after.height).toBe(FONT_SIZE);
  });

  test('is called after each change to the state', () => {
    const { press, onCursorMove } = setup();
    onCursorMove.mockClear();
    press('ArrowRight');
    press('x');
    expect(onCursorMove).toHaveBeenCalledTimes(2);
  });
});
