/**
 * @vitest-environment jsdom
 */
// The handles MathEditor draws at the ends of a selection made with a finger
// or a pen, which drag its ends. See selection-handles.tsx.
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
import type { MathEditorHandle } from '../editor-handle';
import { LOUPE_ATTRIBUTE } from '../loupe';
import {
  DEFAULT_SELECTION_HANDLE_COLOR,
  HANDLE_ATTRIBUTE,
} from '../selection-handles';
import { LONG_PRESS_MS } from '../use-touch-selection';

const { row, char, frac } = Editor.builders;
const { getPathAndRange, isCollapsed } = Editor.SelectionUtils;

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

// Where jsdom's layout puts the editor's scroller: its left and right edges,
// which a test can change.
let scrollerBox = { left: 0, right: 10_000 };

beforeEach(() => {
  vi.useFakeTimers();
  scrollerBox = { left: 0, right: 10_000 };
  // jsdom doesn't lay anything out. Put each element at (0, 0) with the size
  // its attributes give it, and the scroller where the test says.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      if (this.firstElementChild?.tagName === 'svg') {
        return new DOMRect(
          scrollerBox.left,
          0,
          scrollerBox.right - scrollerBox.left,
          80,
        );
      }
      const width = Number(this.getAttribute('width') ?? 0);
      const height = Number(this.getAttribute('height') ?? 0);
      return new DOMRect(0, 0, width, height);
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const touch = { pointerType: 'touch', pointerId: 7 } as const;
const handleTouch = { pointerType: 'touch', pointerId: 9 } as const;

type ClientPoint = { clientX: number; clientY: number };

type Rendered = {
  readonly textbox: Element;
  readonly svg: SVGSVGElement;
  readonly input: HTMLInputElement;
  readonly handle: MathEditorHandle;
  readonly rerender: (
    props?: Partial<React.ComponentProps<typeof MathEditor>>,
  ) => void;
};

const setup = (
  props: Partial<React.ComponentProps<typeof MathEditor>> = {},
  math = row([char('a'), char('b'), char('c'), char('d')]),
): Rendered => {
  const ref = React.createRef<MathEditorHandle>();
  const ui = (
    more: Partial<React.ComponentProps<typeof MathEditor>>,
  ): React.ReactElement => (
    <FontDataContext.Provider value={fontData}>
      <MathEditor ref={ref} math={math} readonly={false} {...props} {...more} />
    </FontDataContext.Provider>
  );
  const { container, rerender } = render(ui({}));
  const textbox = container.querySelector('[role="textbox"]');
  const svg = container.querySelector('svg');
  const input = container.querySelector('input');
  if (!textbox || !svg || !input || !ref.current) {
    throw new Error('MathEditor did not render');
  }
  // The editor draws the cursor while it's focused.
  act(() => {
    input.focus();
  });
  return {
    textbox,
    svg,
    input,
    handle: ref.current,
    rerender: (more = {}) => rerender(ui(more)),
  };
};

// Where the caret before the character at `offset` is, in client
// coordinates, read from where the editor draws the cursor there.
const caretAt = (r: Rendered, offset: number): ClientPoint => {
  act(() => {
    r.handle.apply({
      type: 'SetSelection',
      selection: {
        anchor: { path: [], offset },
        focus: { path: [], offset },
      },
    });
  });
  const rect = r.svg.querySelector('rect.blink');
  if (!rect) {
    throw new Error('no caret');
  }
  const [left] = (r.svg.getAttribute('viewBox') ?? '').split(' ').map(Number);
  return {
    clientX:
      Number(rect.getAttribute('x')) -
      left +
      Number(rect.getAttribute('width')) / 2,
    clientY: 30,
  };
};

// Selects with a long press at `from` and a drag to `to`, then lifts the
// finger.
const touchSelect = (
  svg: Element,
  from: ClientPoint,
  to: ClientPoint,
): void => {
  fireEvent.pointerDown(svg, { ...touch, ...from });
  act(() => {
    vi.advanceTimersByTime(LONG_PRESS_MS);
  });
  fireEvent.pointerMove(svg, { ...touch, ...to });
  fireEvent.pointerUp(svg, { ...touch, ...to });
};

const getTarget = (side: 'start' | 'end'): HTMLElement | null =>
  document.querySelector(`[${HANDLE_ATTRIBUTE}="${side}"]`);

const target = (side: 'start' | 'end'): HTMLElement => {
  const element = getTarget(side);
  if (!element) {
    throw new Error(`no ${side} handle`);
  }
  return element;
};

// The centre of a handle's touch target, in the editor.
const centreOf = (element: HTMLElement): ClientPoint => ({
  clientX: parseFloat(element.style.left) + parseFloat(element.style.width) / 2,
  clientY: parseFloat(element.style.top) + parseFloat(element.style.height) / 2,
});

// Whether a handle shows: it's drawn and not hidden.
const isShown = (side: 'start' | 'end'): boolean => {
  const element = getTarget(side);
  return element !== null && element.parentElement?.className === '';
};

// Drags a handle by `dx` and lets it go.
const dragHandle = (side: 'start' | 'end', dx: number): void => {
  const element = target(side);
  const from = centreOf(element);
  fireEvent.pointerDown(element, { ...handleTouch, ...from });
  fireEvent.pointerMove(element, {
    ...handleTouch,
    clientX: from.clientX + dx,
    clientY: from.clientY,
  });
  fireEvent.pointerUp(element, handleTouch);
};

// Selects b and c with a finger.
const selectBC = (r: Rendered): void => {
  const b = caretAt(r, 1);
  const d = caretAt(r, 3);
  touchSelect(r.svg, b, d);
  expect(getPathAndRange(r.handle.getState().selection)).toEqual({
    path: [],
    start: 1,
    end: 3,
  });
};

describe('selection handles', () => {
  test('show at the ends of a selection made with a finger', () => {
    const r = setup();
    selectBC(r);
    expect(isShown('start')).toBe(true);
    expect(isShown('end')).toBe(true);
    const start = target('start');
    const end = target('end');
    // The start's dot is above the math, and the end's below it.
    expect(parseFloat(start.style.left)).toBeLessThan(
      parseFloat(end.style.left),
    );
    expect(parseFloat(start.style.top)).toBeLessThan(parseFloat(end.style.top));
    // A 44 px target, and hidden from screen readers.
    expect(start.style.width).toBe('44px');
    expect(start.closest('[aria-hidden="true"]')).not.toBeNull();
    const dot = start.previousElementSibling as HTMLElement;
    expect(dot.style.background).toBe('rgb(0, 122, 255)');
    expect(DEFAULT_SELECTION_HANDLE_COLOR).toBe('#007aff');
  });

  test('take their color from selectionHandleColor', () => {
    const r = setup({ selectionHandleColor: 'rgb(255, 0, 0)' });
    selectBC(r);
    const bar = target('end').parentElement?.firstElementChild as HTMLElement;
    expect(bar.style.background).toBe('rgb(255, 0, 0)');
  });

  test("don't show for a selection made with a mouse", () => {
    const r = setup();
    const b = caretAt(r, 1);
    const d = caretAt(r, 3);
    fireEvent.mouseDown(r.svg, { ...b, button: 0 });
    fireEvent.mouseMove(r.svg, { ...d, buttons: 1 });
    fireEvent.mouseUp(r.svg, d);
    expect(isCollapsed(r.handle.getState().selection)).toBe(false);
    expect(getTarget('start')).toBeNull();
  });

  test("don't show while the finger is still selecting", () => {
    const r = setup();
    const b = caretAt(r, 1);
    fireEvent.pointerDown(r.svg, { ...touch, ...b });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    fireEvent.pointerMove(r.svg, { ...touch, ...caretAt(r, 3) });
    expect(getTarget('start')).toBeNull();
  });

  test('dragging the end handle moves the end, both ways', () => {
    const r = setup();
    const c = caretAt(r, 2);
    const d = caretAt(r, 3);
    selectBC(r);
    dragHandle('end', 1000);
    expect(getPathAndRange(r.handle.getState().selection)).toEqual({
      path: [],
      start: 1,
      end: 4,
    });
    // Still shown after the drag.
    expect(isShown('end')).toBe(true);
    dragHandle('end', -(d.clientX - c.clientX) * 2);
    expect(getPathAndRange(r.handle.getState().selection)).toEqual({
      path: [],
      start: 1,
      end: 2,
    });
  });

  test('dragging the start handle moves the start, both ways', () => {
    const r = setup();
    selectBC(r);
    dragHandle('start', -1000);
    expect(getPathAndRange(r.handle.getState().selection)).toEqual({
      path: [],
      start: 0,
      end: 3,
    });
    const a = caretAt(r, 0);
    const b = caretAt(r, 1);
    selectBC(r);
    dragHandle('start', (b.clientX - a.clientX) * 1.2);
    expect(getPathAndRange(r.handle.getState().selection)).toEqual({
      path: [],
      start: 2,
      end: 3,
    });
  });

  test('a dragged end stops next to the other one, keeping a node selected', () => {
    const r = setup();
    selectBC(r);
    dragHandle('end', -1000);
    expect(getPathAndRange(r.handle.getState().selection)).toEqual({
      path: [],
      start: 1,
      end: 2,
    });
    selectBC(r);
    dragHandle('start', 1000);
    expect(getPathAndRange(r.handle.getState().selection)).toEqual({
      path: [],
      start: 2,
      end: 3,
    });
  });

  test("the end moves as far as the finger, so grabbing off centre doesn't move it", () => {
    const r = setup();
    selectBC(r);
    const element = target('end');
    const centre = centreOf(element);
    // Grabbed 15 px right of the centre, and moved 3 px: the end stays.
    const grab = { clientX: centre.clientX + 15, clientY: centre.clientY };
    fireEvent.pointerDown(element, { ...handleTouch, ...grab });
    fireEvent.pointerMove(element, {
      ...handleTouch,
      clientX: grab.clientX + 3,
      clientY: grab.clientY,
    });
    fireEvent.pointerUp(element, handleTouch);
    expect(getPathAndRange(r.handle.getState().selection)).toEqual({
      path: [],
      start: 1,
      end: 3,
    });
  });

  test('a whole fraction stays selected when a handle is grabbed', () => {
    const r = setup(
      {},
      row([char('a'), frac([char('1')], [char('2')]), char('b')]),
    );
    // A finger selects from after b back into the numerator, which selects
    // the whole fraction.
    const before = caretAt(r, 1);
    const after = caretAt(r, 2);
    const end = caretAt(r, 3);
    act(() => {
      r.handle.run('moveToStart');
    });
    touchSelect(r.svg, end, {
      clientX: (before.clientX + after.clientX) / 2,
      clientY: 5,
    });
    expect(r.handle.getState().selection.focus.path).toEqual([1, 0]);
    const element = target('start');
    fireEvent.pointerDown(element, { ...handleTouch, ...centreOf(element) });
    const { selection } = r.handle.getState();
    expect(selection.anchor).toEqual({ path: [], offset: 3 });
    expect(selection.focus).toEqual({ path: [], offset: 1 });
    fireEvent.pointerUp(element, handleTouch);
  });

  test("a press on a handle doesn't start the editor's long press", () => {
    const r = setup();
    selectBC(r);
    const element = target('end');
    fireEvent.pointerDown(element, { ...handleTouch, ...centreOf(element) });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    });
    fireEvent.pointerUp(element, handleTouch);
    expect(getPathAndRange(r.handle.getState().selection)).toEqual({
      path: [],
      start: 1,
      end: 3,
    });
    expect(fireEvent.contextMenu(element)).toBe(false);
  });

  test('the loupe shows while a handle is dragged', () => {
    const r = setup();
    selectBC(r);
    const element = target('end');
    const from = centreOf(element);
    fireEvent.pointerDown(element, { ...handleTouch, ...from });
    expect(document.querySelector(`[${LOUPE_ATTRIBUTE}]`)).not.toBeNull();
    // Another pointer's moves are ignored.
    fireEvent.pointerMove(element, { ...touch, clientX: 0, clientY: 30 });
    fireEvent.pointerUp(element, touch);
    expect(document.querySelector(`[${LOUPE_ATTRIBUTE}]`)).not.toBeNull();
    fireEvent.pointerUp(element, handleTouch);
    expect(document.querySelector(`[${LOUPE_ATTRIBUTE}]`)).toBeNull();
  });

  test('captures the pointer, and still drags if it cannot', () => {
    const r = setup();
    selectBC(r);
    const element = target('end');
    const capture = vi.fn((_: number) => {
      throw new DOMException('No active pointer', 'NotFoundError');
    });
    Object.assign(element, { setPointerCapture: capture });
    dragHandle('end', 1000);
    expect(capture).toHaveBeenCalledWith(handleTouch.pointerId);
    expect(getPathAndRange(r.handle.getState().selection).end).toBe(4);
  });

  test('a second finger on the other handle is ignored', () => {
    const r = setup();
    selectBC(r);
    const end = target('end');
    const start = target('start');
    fireEvent.pointerDown(end, { ...handleTouch, ...centreOf(end) });
    fireEvent.pointerDown(start, { ...touch, ...centreOf(start) });
    fireEvent.pointerMove(start, { ...touch, clientX: 0, clientY: 30 });
    fireEvent.pointerUp(end, handleTouch);
    expect(getPathAndRange(r.handle.getState().selection)).toEqual({
      path: [],
      start: 1,
      end: 3,
    });
  });

  test('a dragged handle stays if the selection collapses under it', () => {
    const r = setup();
    selectBC(r);
    const end = target('end');
    fireEvent.pointerDown(end, { ...handleTouch, ...centreOf(end) });
    act(() => {
      r.handle.apply({
        type: 'SetSelection',
        selection: {
          anchor: { path: [], offset: 2 },
          focus: { path: [], offset: 2 },
        },
      });
    });
    // Both handles are at the cursor.
    expect(target('start').style.left).toBe(target('end').style.left);
    fireEvent.pointerUp(target('end'), handleTouch);
    expect(getTarget('end')).toBeNull();
  });

  describe('hide', () => {
    test('on typing', () => {
      const r = setup();
      selectBC(r);
      act(() => {
        r.handle.apply({ type: 'InsertChar', char: 'x' });
      });
      expect(getTarget('start')).toBeNull();
    });

    test('when the selection collapses', () => {
      const r = setup();
      selectBC(r);
      caretAt(r, 2);
      expect(getTarget('start')).toBeNull();
    });

    test('on blur', () => {
      const r = setup();
      selectBC(r);
      act(() => {
        r.input.blur();
      });
      expect(getTarget('start')).toBeNull();
    });

    test('when an end is scrolled out of the editor, unless dragged', () => {
      const r = setup();
      selectBC(r);
      const end = target('end');
      const x = centreOf(end).clientX;
      // The scroller now ends left of the end handle.
      scrollerBox = { left: 0, right: x - 10 };
      const scroller = r.svg.parentElement as HTMLElement;
      act(() => {
        fireEvent.scroll(scroller);
      });
      expect(isShown('end')).toBe(false);
      expect(isShown('start')).toBe(true);
    });
  });

  test('a handle held at the edge of the math scrolls it', () => {
    const r = setup();
    selectBC(r);
    const scroller = r.svg.parentElement as HTMLElement;
    const width = Number(r.svg.getAttribute('width'));
    // The scroller shows only the math's first 40 px.
    scrollerBox = { left: 0, right: 40 };
    Object.defineProperties(scroller, {
      clientWidth: { value: 40, configurable: true },
      scrollWidth: { value: width, configurable: true },
    });
    const element = target('start');
    const from = centreOf(element);
    fireEvent.pointerDown(element, { ...handleTouch, ...from });
    // Held at the scroller's right edge.
    fireEvent.pointerMove(element, {
      ...handleTouch,
      clientX: from.clientX + (39 - from.clientX),
      clientY: from.clientY,
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(scroller.scrollLeft).toBeGreaterThan(0);
    fireEvent.pointerUp(element, handleTouch);
    const after = scroller.scrollLeft;
    act(() => {
      vi.advanceTimersByTime(500);
    });
    // Letting go stops it.
    expect(scroller.scrollLeft).toBe(after);
  });
});
