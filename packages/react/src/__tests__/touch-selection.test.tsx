/**
 * @vitest-environment jsdom
 */
// Selecting with a finger or a pen in MathEditor and MathView: a long press,
// then a drag. A swipe or a tap doesn't select. See use-touch-selection.ts.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react-common';

import MathEditor from '../math-editor';
import MathView from '../math-view';
import type { MathEditorHandle } from '../editor-handle';
import {
  DOUBLE_TAP_MS,
  DOUBLE_TAP_SLOP,
  LONG_PRESS_MS,
  LONG_PRESS_SLOP,
  useTouchSelection,
} from '../use-touch-selection';

const { row, char } = Editor.builders;
const { getPathAndRange, isCollapsed } = Editor.SelectionUtils;

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom doesn't lay anything out. Put each SVG at (0, 0) with the size its
  // attributes give it, so that dragging off the math has an edge to stop at.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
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

// abc: x = 1 is before the first character, and x = 1000 is far past the
// math.
const START = { clientX: 1, clientY: 30 };
const PAST_THE_END = { clientX: 1000, clientY: 30 };

// A point over the math's last character, which a drag would select to.
const overLastChar = (svg: Element) => ({
  clientX: Number(svg.getAttribute('width')) - 8,
  clientY: 30,
});

const touch = { pointerType: 'touch', pointerId: 7 } as const;

// A finger going down and lifting at a point, and the touchend the browser
// sends after the pointer up. Returns whether the touchend was cancelled,
// which keeps the browser from sending the mouse events for the tap.
const tap = (target: Element, point: { clientX: number; clientY: number }) => {
  fireEvent.pointerDown(target, { ...touch, ...point });
  fireEvent.pointerUp(target, { ...touch, ...point });
  return !fireEvent.touchEnd(target);
};

const wait = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const waitForLongPress = (): void => {
  act(() => {
    vi.advanceTimersByTime(LONG_PRESS_MS);
  });
};

describe('MathEditor', () => {
  const setup = () => {
    const ref = React.createRef<MathEditorHandle>();
    const { container } = render(
      <FontDataContext.Provider value={fontData}>
        <MathEditor
          ref={ref}
          math={row([char('a'), char('b'), char('c')])}
          readonly={false}
        />
      </FontDataContext.Provider>,
    );
    const textbox = container.querySelector('[role="textbox"]');
    const svg = container.querySelector('svg');
    const input = container.querySelector('input');
    if (!textbox || !svg || !input || !ref.current) {
      throw new Error('MathEditor did not render');
    }
    const handle = ref.current;
    act(() => {
      handle.run('moveToEnd');
    });
    return { textbox, svg, input, handle };
  };

  test('a long press focuses the editor and puts the cursor there', () => {
    const { svg, input, handle } = setup();
    fireEvent.pointerDown(svg, { ...touch, ...START });
    // Nothing happens until the press has lasted long enough.
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    });
    expect(input).not.toHaveFocus();
    expect(handle.getState().selection.focus.offset).toBe(3);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(input).toHaveFocus();
    const { selection } = handle.getState();
    expect(isCollapsed(selection)).toBe(true);
    expect(selection.focus).toEqual({ path: [], offset: 0 });
  });

  test('a drag after a long press selects, and lifting the finger ends it', () => {
    const { svg, handle } = setup();
    fireEvent.pointerDown(svg, { ...touch, ...START });
    waitForLongPress();
    fireEvent.pointerMove(svg, { ...touch, ...overLastChar(svg) });
    fireEvent.pointerUp(svg, { ...touch, ...overLastChar(svg) });
    // Moves after the finger lifts don't change the selection.
    fireEvent.pointerMove(svg, { ...touch, ...START });

    expect(getPathAndRange(handle.getState().selection)).toEqual({
      path: [],
      start: 0,
      end: 3,
    });
  });

  test('the drag captures the pointer, and still selects if it cannot', () => {
    const { textbox, svg, handle } = setup();
    // jsdom has no pointer capture.
    const capture = vi.fn((_: number) => {
      throw new DOMException('No active pointer', 'NotFoundError');
    });
    Object.assign(textbox, { setPointerCapture: capture });
    fireEvent.pointerDown(svg, { ...touch, ...START });
    waitForLongPress();
    expect(capture).toHaveBeenCalledWith(touch.pointerId);
    fireEvent.pointerMove(svg, { ...touch, ...PAST_THE_END });

    expect(isCollapsed(handle.getState().selection)).toBe(false);
  });

  test('dragging past the math selects to its end', () => {
    const { svg, handle } = setup();
    fireEvent.pointerDown(svg, { ...touch, ...START });
    waitForLongPress();
    fireEvent.pointerMove(svg, { ...touch, ...PAST_THE_END });
    fireEvent.pointerUp(svg, { ...touch, ...PAST_THE_END });

    expect(getPathAndRange(handle.getState().selection)).toEqual({
      path: [],
      start: 0,
      end: 3,
    });
  });

  test('a pen selects the same way', () => {
    const { svg, handle } = setup();
    const pen = { pointerType: 'pen', pointerId: 2 } as const;
    fireEvent.pointerDown(svg, { ...pen, ...START });
    waitForLongPress();
    fireEvent.pointerMove(svg, { ...pen, ...PAST_THE_END });
    fireEvent.pointerUp(svg, { ...pen, ...PAST_THE_END });

    expect(isCollapsed(handle.getState().selection)).toBe(false);
  });

  test("a swipe before the long press doesn't move the cursor or select", () => {
    const { svg, input, handle } = setup();
    fireEvent.pointerDown(svg, { ...touch, ...START });
    fireEvent.pointerMove(svg, {
      ...touch,
      clientX: START.clientX + LONG_PRESS_SLOP + 1,
      clientY: START.clientY,
    });
    waitForLongPress();
    fireEvent.pointerMove(svg, { ...touch, ...PAST_THE_END });
    fireEvent.pointerUp(svg, { ...touch, ...PAST_THE_END });

    expect(input).not.toHaveFocus();
    const { selection } = handle.getState();
    expect(isCollapsed(selection)).toBe(true);
    expect(selection.focus.offset).toBe(3);
  });

  test('a small wobble during the long press still selects', () => {
    const { svg, handle } = setup();
    fireEvent.pointerDown(svg, { ...touch, ...START });
    fireEvent.pointerMove(svg, {
      ...touch,
      clientX: START.clientX + LONG_PRESS_SLOP,
      clientY: START.clientY,
    });
    waitForLongPress();
    fireEvent.pointerMove(svg, { ...touch, ...PAST_THE_END });

    expect(isCollapsed(handle.getState().selection)).toBe(false);
  });

  test('the browser taking the touch to scroll ends the press', () => {
    const { svg, handle } = setup();
    fireEvent.pointerDown(svg, { ...touch, ...START });
    fireEvent.pointerCancel(svg, touch);
    waitForLongPress();

    expect(handle.getState().selection.focus.offset).toBe(3);
  });

  test('a second finger, as for a pinch, ends the press', () => {
    const { svg, handle } = setup();
    fireEvent.pointerDown(svg, { ...touch, ...START });
    fireEvent.pointerDown(svg, { ...touch, pointerId: 8, ...PAST_THE_END });
    waitForLongPress();

    expect(handle.getState().selection.focus.offset).toBe(3);
  });

  test('a mouse press is left to the mouse events', () => {
    const { svg, handle } = setup();
    fireEvent.pointerDown(svg, { pointerType: 'mouse', ...START });
    waitForLongPress();

    expect(handle.getState().selection.focus.offset).toBe(3);
  });

  test('a tap focuses the editor and puts the cursor at the nearest place', () => {
    const { svg, input, handle } = setup();
    // The editor places the cursor itself, so the browser's mouse events for
    // the tap are cancelled.
    expect(tap(svg, START)).toBe(true);
    expect(input).toHaveFocus();
    expect(handle.getState().selection.focus).toEqual({ path: [], offset: 0 });

    wait(DOUBLE_TAP_MS + 1);
    tap(svg, PAST_THE_END);
    expect(handle.getState().selection.focus).toEqual({ path: [], offset: 3 });
  });

  test('a double tap selects all of the math', () => {
    const { svg, handle } = setup();
    tap(svg, START);
    wait(DOUBLE_TAP_MS - 50);
    // The browser's mouse events for the second tap would put the cursor
    // back, so they're cancelled.
    expect(tap(svg, START)).toBe(true);

    expect(getPathAndRange(handle.getState().selection)).toEqual({
      path: [],
      start: 0,
      end: 3,
    });
    // The next tap is a single one again.
    wait(DOUBLE_TAP_MS + 1);
    tap(svg, START);
    expect(isCollapsed(handle.getState().selection)).toBe(true);
  });

  test('two taps too far apart in time or space are two single taps', () => {
    const { svg, handle } = setup();
    tap(svg, START);
    wait(DOUBLE_TAP_MS + 1);
    tap(svg, START);
    expect(isCollapsed(handle.getState().selection)).toBe(true);
    wait(50);
    tap(svg, { clientX: START.clientX + DOUBLE_TAP_SLOP + 1, clientY: 30 });

    const { selection } = handle.getState();
    expect(isCollapsed(selection)).toBe(true);
    expect(selection.focus.offset).toBeGreaterThan(0);
  });

  test("a swipe between taps doesn't make a double tap", () => {
    const { svg, handle } = setup();
    tap(svg, START);
    fireEvent.pointerDown(svg, { ...touch, ...START });
    fireEvent.pointerCancel(svg, touch);
    tap(svg, START);

    expect(isCollapsed(handle.getState().selection)).toBe(true);
  });

  test("a swipe's touchend isn't cancelled", () => {
    const { svg, handle } = setup();
    fireEvent.pointerDown(svg, { ...touch, ...START });
    fireEvent.pointerCancel(svg, touch);
    expect(fireEvent.touchEnd(svg)).toBe(true);
    expect(handle.getState().selection.focus.offset).toBe(3);
  });

  test("a touch move after the long press doesn't scroll", () => {
    const { textbox, svg } = setup();
    const before = new Event('touchmove', { cancelable: true });
    fireEvent.pointerDown(svg, { ...touch, ...START });
    textbox.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(false);

    waitForLongPress();
    const after = new Event('touchmove', { cancelable: true });
    textbox.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(true);
  });

  test("a long press doesn't open the context menu, but a right-click does", () => {
    const { textbox, svg } = setup();
    fireEvent.pointerDown(svg, { ...touch, ...START });
    waitForLongPress();
    expect(fireEvent.contextMenu(textbox)).toBe(false);
    fireEvent.pointerUp(svg, { ...touch, ...START });

    expect(fireEvent.contextMenu(textbox)).toBe(true);
  });

  test("the math can't start a text selection or a callout while a finger is down", () => {
    const { svg } = setup();
    // jsdom drops -webkit-touch-callout, which only Safari has, so watch it
    // being set instead.
    const setProperty = vi.spyOn(svg.style, 'setProperty');
    const callout = (): unknown =>
      setProperty.mock.calls.findLast(
        ([name]) => name === '-webkit-touch-callout',
      )?.[1];

    fireEvent.pointerDown(svg, { ...touch, ...START });
    expect(svg.style.getPropertyValue('user-select')).toBe('none');
    expect(callout()).toBe('none');

    fireEvent.pointerUp(svg, { ...touch, ...START });
    expect(svg.style.getPropertyValue('user-select')).toBe('');
    expect(callout()).toBe('');
  });
});

describe('MathView', () => {
  const math = row([char('a'), char('b'), char('c')]);

  const setup = (element: React.ReactElement) => {
    const { container } = render(
      <FontDataContext.Provider value={fontData}>
        <p>Solve {element} for x.</p>
      </FontDataContext.Provider>,
    );
    const svg = container.querySelector('svg');
    if (!svg) {
      throw new Error('MathView did not render');
    }
    return { svg };
  };

  // The selection is drawn as rectangles behind the glyphs, and nothing else
  // in the math is a rectangle.
  const highlights = (svg: Element) => svg.querySelectorAll('rect');

  test('a long press and drag selects', () => {
    const { svg } = setup(<MathView math={math} />);
    fireEvent.pointerDown(svg, { ...touch, ...START });
    waitForLongPress();
    fireEvent.pointerMove(svg, { ...touch, ...PAST_THE_END });
    fireEvent.pointerUp(svg, { ...touch, ...PAST_THE_END });

    expect(highlights(svg).length).toBeGreaterThan(0);
  });

  test('a tap is left to the mouse events the browser sends for it', () => {
    const { svg } = setup(<MathView math={math} />);
    expect(tap(svg, START)).toBe(false);
    expect(highlights(svg)).toHaveLength(0);
  });

  test('a double tap selects all of the math', () => {
    const { svg } = setup(<MathView math={math} />);
    tap(svg, START);
    expect(highlights(svg)).toHaveLength(0);
    tap(svg, START);

    expect(highlights(svg).length).toBeGreaterThan(0);
  });

  test("a swipe doesn't select", () => {
    const { svg } = setup(<MathView math={math} />);
    fireEvent.pointerDown(svg, { ...touch, ...START });
    fireEvent.pointerMove(svg, { ...touch, ...PAST_THE_END });
    waitForLongPress();
    fireEvent.pointerUp(svg, { ...touch, ...PAST_THE_END });

    expect(highlights(svg)).toHaveLength(0);
  });

  test("math that isn't selectable doesn't select", () => {
    const { svg } = setup(<MathView math={math} selectable={false} />);
    fireEvent.pointerDown(svg, { ...touch, ...START });
    waitForLongPress();
    fireEvent.pointerMove(svg, { ...touch, ...PAST_THE_END });

    expect(highlights(svg)).toHaveLength(0);
  });

  test('math inside a link is left to the link', () => {
    const { svg } = setup(
      <a href="#somewhere">
        <MathView math={math} />
      </a>,
    );
    fireEvent.pointerDown(svg, { ...touch, ...START });
    waitForLongPress();
    fireEvent.pointerMove(svg, { ...touch, ...PAST_THE_END });

    expect(highlights(svg)).toHaveLength(0);
  });
});

test('before the math is drawn, a long press selects nothing', () => {
  const dispatch = vi.fn();
  const onStart = vi.fn();
  const { result } = renderHook(() =>
    useTouchSelection({
      targetRef: { current: null },
      svgRef: { current: null },
      getScene: () => {
        throw new Error('There is no scene');
      },
      dispatch,
      enabled: true,
      onStart,
    }),
  );
  act(() => {
    result.current.onPointerDown({
      ...touch,
      ...START,
      currentTarget: document.createElement('div'),
    } as unknown as React.PointerEvent);
  });
  waitForLongPress();

  expect(onStart).toHaveBeenCalled();
  expect(dispatch).not.toHaveBeenCalled();
});
