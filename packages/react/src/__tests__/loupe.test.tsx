/**
 * @vitest-environment jsdom
 */
// The loupe MathEditor shows while a finger drags the cursor or a
// selection's end, and dragging the cursor itself. See loupe.tsx and
// use-touch-selection.ts. Where the loupe goes is tested in
// loupe-layout.test.ts in @math-blocks/react-common.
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
import { LOUPE_ATTRIBUTE, makeFingerStore } from '../loupe';
import {
  CARET_SLOP,
  LONG_PRESS_MS,
  LONG_PRESS_SLOP,
} from '../use-touch-selection';

const { row, char, frac } = Editor.builders;
const { getPathAndRange, isCollapsed } = Editor.SelectionUtils;

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

// Where jsdom's layout puts the editor: low enough on the page for the loupe
// to go above it.
const TOP = 300;

// Where jsdom's layout puts an element's left edge, which a test can change.
let leftOf = (_: Element): number => 0;

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom doesn't lay anything out. Put each element at (0, TOP) with the
  // size its attributes give it.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const width = Number(this.getAttribute('width') ?? 0);
      const height = Number(this.getAttribute('height') ?? 80);
      return new DOMRect(leftOf(this), TOP, width, height);
    },
  );
});

afterEach(() => {
  leftOf = () => 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const touch = { pointerType: 'touch', pointerId: 7 } as const;

const getLoupe = (): HTMLElement | null =>
  document.body.querySelector(`[${LOUPE_ATTRIBUTE}]`);

// How far the loupe moves the math sideways, which follows the finger. The
// card itself stays put near the edge of the page.
const shownX = (): number =>
  parseFloat(
    /translateX\(([-\d.]+)px\)/.exec(
      getLoupe()?.querySelector<HTMLElement>('[style*="scale"]')?.style
        .transform ?? '',
    )?.[1] ?? 'NaN',
  );

type ClientPoint = { clientX: number; clientY: number };

type Rendered = {
  readonly textbox: Element;
  readonly svg: SVGSVGElement;
  readonly input: HTMLInputElement;
  readonly handle: MathEditorHandle;
  // The middle of the caret, on the page.
  readonly caret: () => ClientPoint;
};

const setup = (
  props: Partial<React.ComponentProps<typeof MathEditor>> = {},
  math = row([char('a'), char('b'), char('c')]),
): Rendered => {
  const ref = React.createRef<MathEditorHandle>();
  const { container } = render(
    <FontDataContext.Provider value={fontData}>
      <MathEditor ref={ref} math={math} readonly={false} {...props} />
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
    input.focus();
    handle.run('moveToEnd');
  });
  const caret = (): ClientPoint => {
    const rect = svg.querySelector('rect.blink');
    if (!rect) {
      throw new Error('no caret');
    }
    const [left] = (svg.getAttribute('viewBox') ?? '').split(' ').map(Number);
    const transform = rect.closest('g')?.getAttribute('transform') ?? '';
    const yAdjust = Number(/,([-\d.]+)\)/.exec(transform)?.[1] ?? 0);
    return {
      clientX:
        Number(rect.getAttribute('x')) -
        left +
        Number(rect.getAttribute('width')) / 2,
      clientY:
        TOP +
        yAdjust +
        Number(rect.getAttribute('y')) +
        Number(rect.getAttribute('height')) / 2,
    };
  };
  return { textbox, svg, input, handle, caret };
};

// Moves the finger sideways by `dx` from `from`.
const moveBy = (target: Element, from: ClientPoint, dx: number): void => {
  fireEvent.pointerMove(target, {
    ...touch,
    clientX: from.clientX + dx,
    clientY: from.clientY,
  });
};

describe('dragging the cursor', () => {
  test('a drag that starts on the caret moves the cursor, with the loupe', () => {
    const { svg, handle, caret } = setup();
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    expect(getLoupe()).toBeNull();

    // A few pixels beside the caret is still on it.
    moveBy(svg, start, -(LONG_PRESS_SLOP + 1));
    expect(getLoupe()).not.toBeNull();
    moveBy(svg, start, -1000);
    expect(handle.getState().selection.focus).toEqual({ path: [], offset: 0 });
    expect(isCollapsed(handle.getState().selection)).toBe(true);

    fireEvent.pointerUp(svg, { ...touch, ...start });
    expect(getLoupe()).toBeNull();
    // The drag isn't a tap.
    expect(fireEvent.touchEnd(svg)).toBe(true);
    expect(handle.getState().selection.focus.offset).toBe(0);
  });

  test('the caret moves as far as the finger, rather than jumping to it', () => {
    const { svg, handle, caret } = setup();
    const start = caret();
    // Grabbed beside the caret, to its right, past the end of the math.
    const grab = {
      clientX: start.clientX + CARET_SLOP - 2,
      clientY: start.clientY,
    };
    fireEvent.pointerDown(svg, { ...touch, ...grab });
    // Moving left by less than a character's width from the grab would
    // still be past the end, but it's measured from the caret.
    moveBy(svg, grab, -(LONG_PRESS_SLOP + 12));
    expect(handle.getState().selection.focus.offset).toBe(2);
  });

  test("the loupe follows the finger, and the page doesn't scroll", () => {
    const { textbox, svg, caret } = setup();
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    // Chrome scrolls unless the touch's start is cancelled too.
    expect(fireEvent.touchStart(svg)).toBe(false);
    const move = new Event('touchmove', { cancelable: true });
    textbox.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(true);

    moveBy(svg, start, -(LONG_PRESS_SLOP + 1));
    const before = shownX();
    moveBy(svg, start, -(LONG_PRESS_SLOP + 20));
    // The math moves right as the finger moves left.
    expect(shownX()).toBeGreaterThan(before);
    fireEvent.pointerUp(svg, touch);
  });

  test('the loupe is above the editor, hidden from screen readers', () => {
    const { svg, caret } = setup();
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    moveBy(svg, start, -(LONG_PRESS_SLOP + 1));
    const loupe = getLoupe();
    expect(loupe?.getAttribute(LOUPE_ATTRIBUTE)).toBe('above');
    expect(loupe?.getAttribute('aria-hidden')).toBe('true');
    expect(loupe?.parentElement).toBe(document.body);
    expect(parseFloat(loupe?.style.top ?? 'NaN')).toBeLessThan(TOP);
    // It shows the math, with a steady cursor.
    expect(loupe?.querySelector('svg rect.blink')).not.toBeNull();
    fireEvent.pointerUp(svg, touch);
  });

  test('a tap on the caret is still a tap', () => {
    const { svg, handle, caret } = setup();
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    moveBy(svg, start, -LONG_PRESS_SLOP);
    fireEvent.pointerUp(svg, { ...touch, ...start });
    expect(fireEvent.touchEnd(svg)).toBe(false);
    expect(getLoupe()).toBeNull();
    expect(handle.getState().selection.focus.offset).toBe(3);
  });

  test('a long press on the caret still selects', () => {
    const { svg, handle, caret } = setup();
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(getLoupe()).not.toBeNull();
    moveBy(svg, start, -1000);
    fireEvent.pointerUp(svg, touch);
    expect(getPathAndRange(handle.getState().selection)).toEqual({
      path: [],
      start: 0,
      end: 3,
    });
    expect(getLoupe()).toBeNull();
  });

  test("the caret can't be grabbed when the editor isn't focused", () => {
    const { svg, input, handle, caret } = setup();
    const start = caret();
    act(() => input.blur());
    fireEvent.pointerDown(svg, { ...touch, ...start });
    // It's a swipe, which scrolls.
    moveBy(svg, start, -1000);
    expect(getLoupe()).toBeNull();
    expect(handle.getState().selection.focus.offset).toBe(3);
  });

  test("the caret can't be grabbed in a read-only editor", () => {
    const { svg, handle, caret } = setup({ readonly: true });
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    moveBy(svg, start, -1000);
    expect(getLoupe()).toBeNull();
    expect(handle.getState().selection.focus.offset).toBe(3);
  });

  test("a touch away from the caret doesn't grab it", () => {
    const { svg, handle, caret } = setup();
    const start = caret();
    const away = {
      clientX: start.clientX - CARET_SLOP - 2,
      clientY: start.clientY,
    };
    fireEvent.pointerDown(svg, { ...touch, ...away });
    expect(fireEvent.touchStart(svg)).toBe(true);
    moveBy(svg, away, -1000);
    expect(getLoupe()).toBeNull();
    expect(handle.getState().selection.focus.offset).toBe(3);
  });

  test("a selection's ends can't be grabbed as a caret", () => {
    const { svg, handle, caret } = setup();
    const start = caret();
    act(() => {
      handle.run('selectAll');
    });
    fireEvent.pointerDown(svg, { ...touch, ...start });
    moveBy(svg, start, -1000);
    expect(getLoupe()).toBeNull();
    expect(isCollapsed(handle.getState().selection)).toBe(false);
  });

  test('the browser cancelling the drag hides the loupe', () => {
    const { svg, caret } = setup();
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    moveBy(svg, start, -(LONG_PRESS_SLOP + 1));
    fireEvent.pointerCancel(svg, touch);
    expect(getLoupe()).toBeNull();
  });
});

describe('the loupe', () => {
  test('shows for a long press and drag, follows it, and hides on release', () => {
    const { svg } = setup();
    const start = { clientX: 1, clientY: TOP + 30 };
    fireEvent.pointerDown(svg, { ...touch, ...start });
    expect(getLoupe()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(getLoupe()).not.toBeNull();
    const before = shownX();
    moveBy(svg, start, 40);
    expect(shownX()).toBeLessThan(before);
    fireEvent.pointerUp(svg, touch);
    expect(getLoupe()).toBeNull();
  });

  test("doesn't show for a mouse drag, a tap or a swipe", () => {
    const { svg, caret } = setup();
    const start = caret();
    fireEvent.mouseDown(svg, { ...start, button: 0 });
    fireEvent.mouseMove(svg, { clientX: 1, clientY: start.clientY });
    fireEvent.pointerDown(svg, { pointerType: 'mouse', ...start });
    fireEvent.pointerMove(svg, {
      pointerType: 'mouse',
      clientX: 1,
      clientY: start.clientY,
    });
    expect(getLoupe()).toBeNull();
    fireEvent.mouseUp(svg);

    const away = { clientX: 1, clientY: TOP + 30 };
    fireEvent.pointerDown(svg, { ...touch, ...away });
    fireEvent.pointerUp(svg, { ...touch, ...away });
    expect(getLoupe()).toBeNull();

    fireEvent.pointerDown(svg, { ...touch, ...away });
    moveBy(svg, away, 100);
    expect(getLoupe()).toBeNull();
  });

  test("draws the math the editor's color, on a card it shows up on", () => {
    const { svg, caret } = setup({ style: { color: 'rgb(240, 240, 240)' } });
    const start = caret();
    // jsdom doesn't inherit color into the SVG; the browser does.
    svg.style.color = 'rgb(240, 240, 240)';
    fireEvent.pointerDown(svg, { ...touch, ...start });
    moveBy(svg, start, -(LONG_PRESS_SLOP + 1));
    const loupe = getLoupe();
    expect(loupe?.style.color).toBe('rgb(240, 240, 240)');
    expect(loupe?.querySelector('rect')?.getAttribute('fill')).toBe('#2c2c2e');
    fireEvent.pointerUp(svg, touch);

    // A new drag reads the colors again.
    svg.style.color = 'rgb(20, 20, 20)';
    fireEvent.pointerDown(svg, { ...touch, ...caret() });
    moveBy(svg, caret(), -(LONG_PRESS_SLOP + 1));
    expect(getLoupe()?.querySelector('rect')?.getAttribute('fill')).toBe(
      '#ffffff',
    );
    fireEvent.pointerUp(svg, touch);
  });

  test('takes its card color from loupeColor', () => {
    const { svg, caret } = setup({ loupeColor: 'papayawhip' });
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    moveBy(svg, start, -(LONG_PRESS_SLOP + 1));
    expect(getLoupe()?.querySelector('rect')?.getAttribute('fill')).toBe(
      'papayawhip',
    );
    fireEvent.pointerUp(svg, touch);
  });

  test("copies the placeholders' colors from the editor", () => {
    const { svg, caret, handle } = setup(
      { emptyRowPlaceholders: 'dashed' },
      row([frac([], [])]),
    );
    act(() => {
      handle.run('moveToEnd');
    });
    svg.style.setProperty('--math-placeholder-border-color', 'red');
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    moveBy(svg, start, -(LONG_PRESS_SLOP + 1));
    expect(
      getLoupe()?.style.getPropertyValue('--math-placeholder-border-color'),
    ).toBe('red');
    fireEvent.pointerUp(svg, touch);
  });

  test('follows the math as it scrolls under it', () => {
    const { svg, caret } = setup();
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    moveBy(svg, start, -(LONG_PRESS_SLOP + 1));
    const scroller = svg.parentElement as HTMLElement;
    const before = shownX();
    // The SVG moves left as the math scrolls.
    leftOf = (element) => (element === svg ? -10 : 0);
    act(() => {
      fireEvent.scroll(scroller);
    });
    expect(shownX()).not.toBe(before);
    fireEvent.pointerUp(svg, touch);
  });
});

describe('the loupe on a zoomed page', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'visualViewport');
  });

  test('stays inside the part of the page that shows', () => {
    // The page is zoomed in on its right half, so the loupe can't go at the
    // left edge.
    const viewport = Object.assign(new EventTarget(), {
      offsetLeft: 500,
      offsetTop: 0,
      width: window.innerWidth - 500,
      height: window.innerHeight,
    });
    Object.defineProperty(window, 'visualViewport', {
      value: viewport,
      configurable: true,
    });
    const { svg, caret } = setup();
    const start = caret();
    fireEvent.pointerDown(svg, { ...touch, ...start });
    moveBy(svg, start, -(LONG_PRESS_SLOP + 1));
    expect(parseFloat(getLoupe()?.style.left ?? 'NaN')).toBeGreaterThan(480);
    fireEvent.pointerUp(svg, touch);
  });
});

describe('makeFingerStore', () => {
  test('tells its listeners when the finger moves, and only then', () => {
    const store = makeFingerStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    expect(store.get()).toBeNull();
    store.set(5);
    store.set(5);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get()).toBe(5);
    unsubscribe();
    store.set(null);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
