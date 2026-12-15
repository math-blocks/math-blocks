// The handles at the ends of a selection made by touch, on iOS and Android.
// These run in Jest with React Native's preset; see
// math-editor.native.test.tsx. Platform.OS is 'ios', so the handles are bars
// with dots.
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals';
import * as React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native/pure';
import { Platform, StyleSheet, View } from 'react-native';
import { PointerType } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import type { GestureController } from 'react-native-gesture-handler/jest-utils';

import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';

import { MathEditor } from '../math-editor';
import type { MathEditorHandle } from '../math-editor';
import { MathProvider } from '../math-provider';
import { HANDLE_TEST_IDS } from '../selection-handles';
import { GESTURE_TEST_IDS } from '../use-touch-selection';
import { FontProvider } from './font-provider';
import { loadStix } from './fonts';

// What the native driver is asked to do, which has no types of its own.
const { API: nativeAnimated } = jest.requireActual<{
  readonly default: {
    readonly API: {
      startListeningToAnimatedNodeValue: (tag: number) => void;
      dropAnimatedNode: (tag: number) => void;
    };
  };
}>('react-native/src/private/animated/NativeAnimatedHelper').default;

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});

// Where each view, by testID, is in the window: x, y, width and height. Jest
// lays nothing out, and React Native's preset mocks View as a class whose
// measureInWindow does nothing. Views not listed are at the top-left and
// 390 wide, a phone's width.
let boxes: Record<string, readonly [number, number, number, number]> = {};
beforeEach(() => {
  boxes = {};
  const MockView = View as unknown as {
    prototype: {
      measureInWindow: (
        callback: (x: number, y: number, w: number, h: number) => void,
      ) => void;
    };
  };
  jest
    .spyOn(MockView.prototype, 'measureInWindow')
    .mockImplementation(function (
      this: { props: { testID?: string } },
      callback,
    ) {
      callback(...(boxes[this.props.testID ?? ''] ?? [0, 0, 390, 100]));
    });
});
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

type Point = { readonly x: number; readonly y: number };

// Far left and far right of the math, in the math's view. Touches past the
// math are clamped to it.
const START = { x: -100, y: 20 };
const END = { x: 10000, y: 20 };

const hidden = { includeHiddenElements: true };

// Waits for the handles to measure where the editor is, which they do each
// frame.
const frame = (): Promise<void> =>
  act(() => new Promise((resolve) => setTimeout(resolve, 50)));

const renderEditor = async (
  options: { provider?: boolean; handleColor?: string; tex?: string } = {},
): Promise<React.RefObject<MathEditorHandle | null>> => {
  const { provider = true, tex = 'abc' } = options;
  const handle = React.createRef<MathEditorHandle>();
  const editor = (
    <MathEditor
      ref={handle}
      math={Tex.parse(tex)}
      selectionHandleColor={options.handleColor}
      testID="editor"
    />
  );
  await render(
    <FontProvider value={stix}>
      {provider ? (
        <MathProvider testID="provider">{editor}</MathProvider>
      ) : (
        editor
      )}
    </FontProvider>,
  );
  await fireEvent(screen.getByTestId('editor-input', hidden), 'focus');
  return handle;
};

type Step = readonly [keyof GestureController, Record<string, unknown>];
const fire = async (
  testID: string,
  steps: readonly Step[],
  controller: GestureController = createGestureController(testID),
): Promise<void> => {
  for (const [method, event] of steps) {
    await act(() => {
      controller[method](event);
    });
  }
  await frame();
};

const longPressDrag = (
  from: Point,
  to: Point,
  pointerType = PointerType.TOUCH,
): Promise<void> =>
  fire(GESTURE_TEST_IDS.drag, [
    ['begin', { ...from, pointerType }],
    ['activate', { ...from, pointerType }],
    ['update', { ...to, pointerType }],
    ['end', { ...to, pointerType }],
  ]);

const doubleTap = (pointerType = PointerType.TOUCH): Promise<void> =>
  fire(GESTURE_TEST_IDS.doubleTap, [
    ['begin', { ...START, pointerType }],
    ['activate', { ...START, pointerType }],
    ['end', { ...START, pointerType }],
  ]);

// Drags a handle by `dx` and `dy`, through each of `moves`, as the window
// measures the touch.
const dragHandle = (
  side: keyof typeof HANDLE_TEST_IDS,
  moves: readonly Point[],
): Promise<void> =>
  fire(HANDLE_TEST_IDS[side], [
    ['begin', { absoluteX: 200, absoluteY: 200 }],
    ['activate', { absoluteX: 200, absoluteY: 200 }],
    ...moves.map(({ x, y }): Step => [
      'update',
      { absoluteX: 200 + x, absoluteY: 200 + y },
    ]),
    ['end', { absoluteX: 200, absoluteY: 200 }],
  ]);

const queryHandle = (
  side: keyof typeof HANDLE_TEST_IDS,
): ReturnType<typeof screen.queryByTestId> =>
  screen.queryByTestId(HANDLE_TEST_IDS[side], hidden);

const handlesShown = (): boolean =>
  queryHandle('start') !== null && queryHandle('end') !== null;

const selection = (
  handle: React.RefObject<MathEditorHandle | null>,
): [number, number] => {
  const { anchor, focus } = handle.current!.getState().selection;
  return [anchor.offset, focus.offset];
};

const mathWidth = (): number =>
  (
    StyleSheet.flatten(screen.getByTestId('editor-math').props.style) as {
      readonly width: number;
    }
  ).width;

describe('selection handles', () => {
  test('show after a long press and a drag select', async () => {
    const handle = await renderEditor();
    expect(handlesShown()).toBe(false);
    await longPressDrag(START, END);
    expect(selection(handle)).toEqual([0, 3]);
    expect(handlesShown()).toBe(true);
  });

  test('show after a double tap selects all', async () => {
    await renderEditor();
    await doubleTap();
    expect(handlesShown()).toBe(true);
  });

  test("don't show for a selection a mouse made", async () => {
    await renderEditor();
    await longPressDrag(START, END, PointerType.MOUSE);
    expect(handlesShown()).toBe(false);
    await doubleTap(PointerType.MOUSE);
    expect(handlesShown()).toBe(false);
  });

  test('sit at the ends of the selection', async () => {
    await renderEditor();
    await doubleTap();
    const left = (side: keyof typeof HANDLE_TEST_IDS): number =>
      (StyleSheet.flatten(queryHandle(side)!.props.style) as { left: number })
        .left;
    // The touch targets are 44 wide, centred on the ends: the end handle is
    // as far right of the start's as the math is wide, give or take the
    // room the drawing leaves for a cursor.
    expect(left('start')).toBeGreaterThan(-23);
    expect(left('start')).toBeLessThan(-20);
    expect(left('end') - left('start')).toBeGreaterThan(mathWidth() - 4);
    expect(left('end') - left('start')).toBeLessThan(mathWidth());
  });

  test('take their color from selectionHandleColor', async () => {
    await renderEditor({ handleColor: '#ff8800' });
    await doubleTap();
    const knob = screen.getByTestId(`${HANDLE_TEST_IDS.start}-knob`, hidden);
    expect(StyleSheet.flatten(knob.props.style)).toMatchObject({
      backgroundColor: '#ff8800',
    });
  });

  test('hide when the user types', async () => {
    const handle = await renderEditor();
    await doubleTap();
    await act(() => {
      handle.current!.insert('x');
    });
    await frame();
    expect(handlesShown()).toBe(false);
  });

  test('hide when the editor loses the focus', async () => {
    await renderEditor();
    await doubleTap();
    await fireEvent(screen.getByTestId('editor-input', hidden), 'blur');
    await frame();
    expect(handlesShown()).toBe(false);
  });

  test("don't show without a MathProvider", async () => {
    await renderEditor({ provider: false });
    await doubleTap();
    expect(handlesShown()).toBe(false);
  });

  test("grabbing a handle off centre doesn't move its end", async () => {
    const handle = await renderEditor();
    await doubleTap();
    // The touch went down 200 from the window's corner, nowhere near the
    // end, and hasn't moved.
    await dragHandle('end', [{ x: 0, y: 0 }]);
    expect(selection(handle)).toEqual([0, 3]);
    expect(handlesShown()).toBe(true);
  });

  // Types over the selection, to check that the editor still works after a
  // drag, and returns the math as TeX.
  const typeOver = async (
    handle: React.RefObject<MathEditorHandle | null>,
  ): Promise<string> => {
    await act(() => {
      handle.current!.insert('x');
    });
    return Tex.print(handle.current!.getState().row);
  };

  test('dragging the end handle moves the end and keeps the start', async () => {
    const handle = await renderEditor();
    await doubleTap();
    const controller = createGestureController(HANDLE_TEST_IDS.end);
    await fire(
      HANDLE_TEST_IDS.end,
      [
        ['begin', { absoluteX: 0, absoluteY: 0 }],
        ['activate', { absoluteX: 0, absoluteY: 0 }],
        ['update', { absoluteX: -mathWidth() / 2, absoluteY: 0 }],
      ],
      controller,
    );
    const [, middle] = selection(handle);
    expect([1, 2]).toContain(middle);
    expect(selection(handle)[0]).toBe(0);
    await fire(
      HANDLE_TEST_IDS.end,
      [
        ['update', { absoluteX: 10000, absoluteY: 0 }],
        ['end', { absoluteX: 10000, absoluteY: 0 }],
      ],
      controller,
    );
    expect(selection(handle)).toEqual([0, 3]);
    expect(handlesShown()).toBe(true);
  });

  describe.each(['ios', 'web'] as const)('on %s', (os) => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', os);
    });

    test('a dragged end stops at the other one, keeping one node', async () => {
      const handle = await renderEditor();
      await doubleTap();
      // The end handle, back past the start: "a" stays selected.
      await dragHandle('end', [{ x: -10000, y: 0 }]);
      expect(selection(handle)).toEqual([0, 1]);
      expect(handlesShown()).toBe(true);
      // The start handle, on past the end: "c" stays selected.
      await doubleTap();
      await dragHandle('start', [{ x: 10000, y: 0 }]);
      expect(selection(handle)).toEqual([3, 2]);
      expect(handlesShown()).toBe(true);
      expect(await typeOver(handle)).toBe('abx');
    });

    test('a dragged end that stops next to a fraction keeps it whole', async () => {
      const handle = await renderEditor({ tex: '\\frac{1}{2}+a' });
      await doubleTap();
      // The end handle, back past the start: the node next to the start is
      // the fraction, which stays selected whole.
      await dragHandle('end', [{ x: -10000, y: 0 }]);
      expect(handlesShown()).toBe(true);
      expect(await typeOver(handle)).toBe('x+a');
    });
  });

  describe('on Android', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'android');
    });

    test('the ends can meet, and the handles stay while the drag goes on', async () => {
      const handle = await renderEditor();
      await doubleTap();
      const controller = createGestureController(HANDLE_TEST_IDS.end);
      await fire(
        HANDLE_TEST_IDS.end,
        [
          ['begin', { absoluteX: 0, absoluteY: 0 }],
          ['activate', { absoluteX: 0, absoluteY: 0 }],
          ['update', { absoluteX: -10000, absoluteY: 0 }],
        ],
        controller,
      );
      expect(selection(handle)).toEqual([0, 0]);
      expect(handlesShown()).toBe(true);
      await fire(
        HANDLE_TEST_IDS.end,
        [
          ['update', { absoluteX: 10000, absoluteY: 0 }],
          ['end', { absoluteX: 10000, absoluteY: 0 }],
        ],
        controller,
      );
      expect(selection(handle)).toEqual([0, 3]);
      expect(handlesShown()).toBe(true);
    });

    test('a drag that ends with the selection collapsed hides them', async () => {
      const handle = await renderEditor();
      await doubleTap();
      await dragHandle('end', [{ x: -10000, y: 0 }]);
      expect(handlesShown()).toBe(false);
      expect(await typeOver(handle)).toBe('xabc');
    });

    test('dragging one end past the other flips the selection', async () => {
      const handle = await renderEditor();
      // From the end to the middle of the math, which selects "c", or "bc".
      await longPressDrag(END, { x: mathWidth() / 2, y: 20 });
      const [, middle] = selection(handle);
      expect([1, 2]).toContain(middle);
      // The start handle, past the end: the end stays, as the anchor, and
      // the start goes to the end of the math.
      await dragHandle('start', [{ x: 10000, y: 0 }]);
      expect(selection(handle)).toEqual([3, 3]);
      // The end handle, past the start.
      await longPressDrag(END, { x: mathWidth() / 2, y: 20 });
      await dragHandle('end', [{ x: -10000, y: 0 }]);
      expect(selection(handle)).toEqual([middle, 0]);
      expect(handlesShown()).toBe(true);
      expect(await typeOver(handle)).toBe(middle === 1 ? 'xbc' : 'xc');
    });
  });

  test('grabbing either end keeps a selection widened to a whole fraction', async () => {
    const handle = await renderEditor({ tex: 'a+\\frac{1}{2}' });
    // From the start into the fraction's numerator, which selects up to the
    // whole fraction.
    await longPressDrag(START, { x: mathWidth() - 3, y: 2 });
    expect(handle.current!.getState().selection.focus.path).toEqual([2, 0]);
    // Grabbing an end, without moving it, keeps the whole fraction: the ends
    // become carets in the top row, around it.
    await dragHandle('start', [{ x: 0, y: 0 }]);
    expect(handle.current!.getState().selection).toEqual({
      anchor: { path: [], offset: 3 },
      focus: { path: [], offset: 0 },
    });
    expect(handlesShown()).toBe(true);
    await dragHandle('end', [{ x: 0, y: 0 }]);
    expect(handle.current!.getState().selection).toEqual({
      anchor: { path: [], offset: 0 },
      focus: { path: [], offset: 3 },
    });
    expect(handlesShown()).toBe(true);
  });

  test('are drawn with the math, and move as it scrolls', async () => {
    // Jest has no UI thread to set the offset on, as iOS and Android do. The
    // web follows the scroll events in JavaScript.
    jest.replaceProperty(Platform, 'OS', 'web');
    await renderEditor();
    await doubleTap();
    const knob = screen.getByTestId(`${HANDLE_TEST_IDS.start}-knob`, hidden);
    // The math's view starts where the ScrollView does, and the start's dot
    // is over the start of the math.
    const { left } = StyleSheet.flatten(knob.props.style) as {
      readonly left: number;
    };
    expect(left).toBeGreaterThan(-5);
    expect(left).toBeLessThan(0);
    await fireEvent.scroll(screen.getByTestId('editor-scroll'), {
      nativeEvent: { contentOffset: { x: 12, y: 0 } },
    });
    const layer = screen.getByTestId('selection-handles', hidden);
    expect(StyleSheet.flatten(layer.props.style)).toMatchObject({
      transform: [{ translateX: -12 }],
    });
  });

  test('keep moving with the math after they hide and show again', async () => {
    // On iOS and Android the ScrollView sets the offset's node on the UI
    // thread. That node has to last as long as the editor: one made again
    // when the handles show is one that the ScrollView doesn't set, which
    // leaves the handles where the math was when they hid.
    const listened: number[] = [];
    const dropped: number[] = [];
    jest
      .spyOn(nativeAnimated, 'startListeningToAnimatedNodeValue')
      .mockImplementation((tag: number) => {
        listened.push(tag);
      });
    jest
      .spyOn(nativeAnimated, 'dropAnimatedNode')
      .mockImplementation((tag: number) => {
        dropped.push(tag);
      });
    const handle = await renderEditor();
    // The ScrollView's onScroll listens to the offset's node, to send its
    // value to JavaScript.
    expect(listened).toHaveLength(1);
    const [scrollTag] = listened;
    await doubleTap();
    expect(handlesShown()).toBe(true);
    // Typing hides the handles, and a double tap shows them again.
    await typeOver(handle);
    expect(handlesShown()).toBe(false);
    await doubleTap();
    expect(handlesShown()).toBe(true);
    expect(dropped).not.toContain(scrollTag);
  });

  test('a handle scrolled out of the editor is hidden', async () => {
    await renderEditor();
    // The editor shows only the first 20 points of the math.
    boxes = { editor: [0, 0, 20, 100] };
    await fireEvent(screen.getByTestId('editor-scroll'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 20, height: 100 } },
    });
    await doubleTap();
    // The handles are drawn with the math, and fade as it scrolls.
    const opacity = (side: keyof typeof HANDLE_TEST_IDS): unknown =>
      (
        StyleSheet.flatten(
          screen.getByTestId(`${HANDLE_TEST_IDS[side]}-mark`, hidden).props
            .style,
        ) as { readonly opacity: unknown }
      ).opacity;
    expect(opacity('start')).toBe(1);
    expect(opacity('end')).toBe(0);
    // Their touch targets, in the overlay, can't be grabbed.
    expect(queryHandle('start')!.props.pointerEvents).toBe('auto');
    expect(queryHandle('end')!.props.pointerEvents).toBe('none');
  });

  test('on Android, are teardrops under the ends, with bigger targets', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderEditor();
    await doubleTap();
    const style = (testID: string): Record<string, unknown> =>
      StyleSheet.flatten(screen.getByTestId(testID, hidden).props.style);
    // The square corner of each points up at its end of the selection.
    expect(style(`${HANDLE_TEST_IDS.start}-knob`)).toMatchObject({
      borderTopRightRadius: 0,
    });
    expect(style(`${HANDLE_TEST_IDS.end}-knob`)).toMatchObject({
      borderTopLeftRadius: 0,
    });
    expect(style(HANDLE_TEST_IDS.start)).toMatchObject({
      width: 48,
      height: 48,
    });
  });
});
