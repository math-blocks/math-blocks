// The loupe that shows the math under a finger while it moves the cursor or
// drags a selection, and the drag that moves the cursor. These run in Jest
// with React Native's preset; see math-editor.native.test.tsx.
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
import * as Skia from '@shopify/react-native-skia';
import type { SkPicture } from '@shopify/react-native-skia';
import { StyleSheet, View } from 'react-native';
import { PointerType, State } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import type { GestureController } from 'react-native-gesture-handler/jest-utils';

import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';

import { LOUPE_TEST_ID } from '../loupe';
import { SHADOW_MARGIN } from '../loupe-layout';
import { MathEditor } from '../math-editor';
import type { MathEditorHandle } from '../math-editor';
import { MathProvider } from '../math-provider';
import { HANDLE_TEST_IDS } from '../selection-handles';
import { GESTURE_TEST_IDS } from '../use-touch-selection';
import { FontProvider } from './font-provider';
import { loadStix } from './fonts';

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});

// Where each view, by testID, is in the window: x, y, width and height. The
// app fills a phone's screen, with the editor halfway down it, so that the
// loupe fits above it. See selection-handles.native.test.tsx.
const EDITOR_TOP = 300;
const boxes: Record<string, readonly [number, number, number, number]> = {
  'provider-overlay': [0, 0, 390, 800],
  editor: [0, EDITOR_TOP, 390, 100],
  'editor-math': [0, EDITOR_TOP, 390, 100],
};
// What the cursor drag set its gesture's state to, by handler tag. On iOS
// and Android, gesture-handler's native module installs this function, which
// GestureStateManager calls.
let gestureStates: number[] = [];
beforeEach(() => {
  gestureStates = [];
  (
    globalThis as unknown as {
      _setGestureStateSync?: (tag: number, state: number) => void;
    }
  )._setGestureStateSync = (_tag, state) => {
    gestureStates.push(state);
  };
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
  delete (globalThis as unknown as { _setGestureStateSync?: unknown })
    ._setGestureStateSync;
  await cleanup();
  jest.restoreAllMocks();
});

type Point = { readonly x: number; readonly y: number };

const START = { x: -100, y: 20 };
const END = { x: 10000, y: 20 };

const hidden = { includeHiddenElements: true };

// Waits for the loupe to measure where the editor is, which it does each
// frame.
const frame = (): Promise<void> =>
  act(() => new Promise((resolve) => setTimeout(resolve, 50)));

const renderEditor = async (
  options: { focus?: boolean; tex?: string; fontSize?: number } = {},
): Promise<React.RefObject<MathEditorHandle | null>> => {
  const { focus = true, tex = 'abc', fontSize } = options;
  const handle = React.createRef<MathEditorHandle>();
  await render(
    <FontProvider value={stix}>
      <MathProvider testID="provider">
        <MathEditor
          ref={handle}
          row={Tex.parse(tex)}
          fontSize={fontSize}
          testID="editor"
        />
      </MathProvider>
    </FontProvider>,
  );
  // The cursor starts at the end, as after typing the math.
  await act(() => handle.current!.run('moveToEnd'));
  if (focus) {
    await fireEvent(screen.getByTestId('editor-input', hidden), 'focus');
  }
  return handle;
};

type Step = readonly [keyof GestureController, Record<string, unknown>];

// Starts a gesture, which the test then moves and ends.
const startGesture = (testID: string): ((steps: Step[]) => Promise<void>) => {
  const controller = createGestureController(testID);
  return async (steps) => {
    for (const [method, event] of steps) {
      await act(() => {
        controller[method](event);
      });
    }
    await frame();
  };
};

const loupeShown = (): boolean =>
  screen.queryByTestId(LOUPE_TEST_ID, hidden) !== null;

const scrollEnabled = (): boolean =>
  screen.getByTestId('editor-scroll', hidden).props.scrollEnabled !== false;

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

// Where the caret is, in the math's view, when it's at the end of the math.
const caretAtEnd = (): Point => ({ x: mathWidth() - 1, y: 30 });

describe('the loupe', () => {
  test('shows while a long press drags to select, and hides on release', async () => {
    const handle = await renderEditor();
    const drag = startGesture(GESTURE_TEST_IDS.drag);
    await drag([
      ['begin', { ...START, pointerType: PointerType.TOUCH }],
      ['activate', { ...START, pointerType: PointerType.TOUCH }],
    ]);
    expect(loupeShown()).toBe(true);
    await drag([['update', { ...END, pointerType: PointerType.TOUCH }]]);
    expect(loupeShown()).toBe(true);
    await drag([['end', { ...END, pointerType: PointerType.TOUCH }]]);
    expect(loupeShown()).toBe(false);
    expect(selection(handle)).toEqual([0, 3]);
  });

  test("doesn't show for a mouse", async () => {
    await renderEditor();
    const drag = startGesture(GESTURE_TEST_IDS.drag);
    await drag([
      ['begin', { ...START, pointerType: PointerType.MOUSE }],
      ['activate', { ...START, pointerType: PointerType.MOUSE }],
      ['update', { ...END, pointerType: PointerType.MOUSE }],
    ]);
    expect(loupeShown()).toBe(false);
    await drag([['end', { ...END, pointerType: PointerType.MOUSE }]]);
  });

  test("doesn't show for a tap", async () => {
    await renderEditor();
    const tap = startGesture(GESTURE_TEST_IDS.tap);
    await tap([
      ['begin', START],
      ['activate', START],
    ]);
    expect(loupeShown()).toBe(false);
    await tap([['end', START]]);
    expect(loupeShown()).toBe(false);
  });

  test('shows while a handle is dragged', async () => {
    await renderEditor();
    const doubleTap = startGesture(GESTURE_TEST_IDS.doubleTap);
    await doubleTap([
      ['begin', START],
      ['activate', START],
      ['end', START],
    ]);
    expect(loupeShown()).toBe(false);
    const drag = startGesture(HANDLE_TEST_IDS.end);
    await drag([
      ['begin', { absoluteX: 200, absoluteY: 200 }],
      ['activate', { absoluteX: 200, absoluteY: 200 }],
      ['update', { absoluteX: 180, absoluteY: 200 }],
    ]);
    expect(loupeShown()).toBe(true);
    await drag([['end', { absoluteX: 180, absoluteY: 200 }]]);
    expect(loupeShown()).toBe(false);
  });

  test("a move that leaves the cursor where it was doesn't change the state", async () => {
    const handle = await renderEditor();
    const drag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    const from = caretAtEnd();
    await drag([
      ['begin', from],
      ['activate', from],
      ['update', { translationX: -mathWidth() / 2, translationY: 0 }],
    ]);
    const state = handle.current!.getState();
    await drag([
      ['update', { translationX: -mathWidth() / 2 + 0.5, translationY: 0 }],
    ]);
    // The same state, so the editor doesn't render, or lay out its math,
    // again.
    expect(handle.current!.getState()).toBe(state);
    expect(loupeShown()).toBe(true);
    await drag([['end', {}]]);
  });

  test('draws a picture of the math, made once it changes', async () => {
    const picture = {} as SkPicture;
    // The module itself, rather than the copy `import * as` makes of it.
    const skia = jest.requireMock<typeof Skia>('@shopify/react-native-skia');
    const draw = jest
      .spyOn(skia, 'drawAsPicture')
      .mockReturnValue(Promise.resolve(picture));
    try {
      await renderEditor();
      const drag = startGesture(GESTURE_TEST_IDS.cursorDrag);
      const from = caretAtEnd();
      await drag([
        ['begin', from],
        ['activate', from],
        ['update', { translationX: -mathWidth() / 2, translationY: 0 }],
      ]);
      expect(loupeShown()).toBe(true);
      expect(draw).toHaveBeenCalled();
      // Once the picture is made, the loupe draws it, rather than the scene.
      await act(() => Promise.resolve());
      const drawsPicture = (node: unknown): boolean => {
        if (Array.isArray(node)) {
          return node.some(drawsPicture);
        }
        if (node === null || typeof node !== 'object') {
          return false;
        }
        const { props, children } = node as {
          readonly props?: { readonly picture?: unknown };
          readonly children?: unknown;
        };
        return props?.picture === picture || drawsPicture(children ?? null);
      };
      expect(drawsPicture(screen.toJSON())).toBe(true);
      await drag([['end', {}]]);
    } finally {
      draw.mockRestore();
    }
  });

  test('sits above the editor', async () => {
    await renderEditor();
    const drag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    const from = caretAtEnd();
    await drag([
      ['begin', from],
      ['activate', from],
      ['update', { translationX: -30, translationY: 0 }],
    ]);
    const style = StyleSheet.flatten(
      screen.getByTestId(LOUPE_TEST_ID, hidden).props.style,
    ) as { top: number; height: number };
    // Its canvas leaves room around the card and the pointer for the
    // shadow. The pointer's tip is 12 pt above the editor.
    expect(style.top + style.height - SHADOW_MARGIN).toBe(EDITOR_TOP - 12);
    expect(style.top).toBeGreaterThan(EDITOR_TOP - 160);
    await drag([['end', {}]]);
  });

  test('follows the cursor to another row, sliding to it', async () => {
    // Taller than the loupe, which then shows the cursor's row.
    const handle = await renderEditor({
      tex: '\\frac{\\frac{a}{b}}{\\frac{c}{d}}',
    });
    const select = startGesture(GESTURE_TEST_IDS.drag);
    await select([
      ['begin', { ...END, pointerType: PointerType.TOUCH }],
      ['activate', { ...END, pointerType: PointerType.TOUCH }],
    ]);
    expect(loupeShown()).toBe(true);
    // Dragging down moves the selection's end into the denominator, whose
    // row is lower down.
    const loupe = screen.getByTestId(LOUPE_TEST_ID, hidden);
    const before = StyleSheet.flatten(loupe.props.style) as { top: number };
    await select([
      [
        'update',
        { x: mathWidth() - 5, y: 1000, pointerType: PointerType.TOUCH },
      ],
    ]);
    await frame();
    expect(loupeShown()).toBe(true);
    // The card stays put above the editor while the math slides in it.
    const after = StyleSheet.flatten(
      screen.getByTestId(LOUPE_TEST_ID, hidden).props.style,
    ) as { top: number };
    expect(after.top).toBe(before.top);
    expect(
      handle.current!.getState().selection.focus.path.length,
    ).toBeGreaterThan(0);
    await select([['end', { ...END, pointerType: PointerType.TOUCH }]]);
  });
  test('keeps its zoom when the caret changes size', async () => {
    // Small enough for the card to grow with the zoom rather than stop at
    // its tallest, if it changed.
    const handle = await renderEditor({ tex: 'x^{2}a', fontSize: 20 });
    const drag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    const from = caretAtEnd();
    // Past the end, which leaves the cursor there.
    await drag([
      ['begin', from],
      ['activate', from],
      ['update', { translationX: 20, translationY: 0 }],
    ]);
    expect(handle.current!.getState().selection.focus.path).toEqual([]);
    expect(loupeShown()).toBe(true);
    const height = (): number =>
      (
        StyleSheet.flatten(
          screen.getByTestId(LOUPE_TEST_ID, hidden).props.style,
        ) as { height: number }
      ).height;
    const before = height();
    // Into the superscript, whose caret is smaller.
    await act(() => handle.current!.run('moveLeft'));
    await act(() => handle.current!.run('moveLeft'));
    expect(handle.current!.getState().selection.focus.path.length).toBe(2);
    await frame();
    expect(height()).toBe(before);
    await drag([['end', {}]]);
  });
});

describe('a drag that starts on the caret', () => {
  test('moves the cursor at once, without selecting, and shows the loupe', async () => {
    const handle = await renderEditor();
    expect(selection(handle)).toEqual([3, 3]);
    const drag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    const from = caretAtEnd();
    await drag([
      ['begin', from],
      ['activate', from],
    ]);
    // It takes the touch straight away, but until it moves, it may be a tap.
    expect(gestureStates).toEqual([State.ACTIVE]);
    expect(loupeShown()).toBe(false);
    await drag([
      ['update', { translationX: -mathWidth() / 2, translationY: 0 }],
    ]);
    const [anchor, focus] = selection(handle);
    expect(anchor).toBe(focus);
    expect(focus === 1 || focus === 2).toBe(true);
    expect(loupeShown()).toBe(true);
    await drag([['update', { translationX: -mathWidth(), translationY: 0 }]]);
    expect(selection(handle)).toEqual([0, 0]);
    await drag([['end', {}]]);
    expect(loupeShown()).toBe(false);
    expect(selection(handle)).toEqual([0, 0]);

    // The editor still types where the cursor went.
    await act(() => handle.current!.insert('x'));
    expect(Tex.print(handle.current!.getState().row)).toBe('xabc');
  });

  test("keeps the editor's scroll view from scrolling while it moves", async () => {
    await renderEditor();
    const drag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    expect(scrollEnabled()).toBe(true);
    await drag([
      ['begin', caretAtEnd()],
      ['activate', caretAtEnd()],
    ]);
    expect(scrollEnabled()).toBe(false);
    await drag([['end', {}]]);
    expect(scrollEnabled()).toBe(true);
  });

  test('also starts a little way from the caret', async () => {
    const handle = await renderEditor();
    const drag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    const from = { x: caretAtEnd().x - 15, y: 30 };
    await drag([
      ['begin', from],
      ['activate', from],
      ['update', { translationX: -mathWidth(), translationY: 0 }],
      ['end', {}],
    ]);
    expect(selection(handle)).toEqual([0, 0]);
  });

  test("a long press after it has moved the cursor doesn't select", async () => {
    const handle = await renderEditor();
    const cursorDrag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    const drag = startGesture(GESTURE_TEST_IDS.drag);
    const from = caretAtEnd();
    await cursorDrag([
      ['begin', from],
      ['activate', from],
      ['update', { translationX: -40, translationY: 0 }],
    ]);
    await drag([
      ['begin', from],
      ['activate', from],
      ['update', START],
    ]);
    await cursorDrag([
      ['update', { translationX: -mathWidth(), translationY: 0 }],
    ]);
    const [anchor, focus] = selection(handle);
    expect(anchor).toBe(focus);
    await drag([['end', START]]);
    await cursorDrag([['end', {}]]);
  });

  test('a long press on the caret that stays still selects instead', async () => {
    const handle = await renderEditor();
    const cursorDrag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    const drag = startGesture(GESTURE_TEST_IDS.drag);
    const from = caretAtEnd();
    await cursorDrag([
      ['begin', from],
      ['activate', from],
    ]);
    await drag([
      ['begin', from],
      ['activate', from],
    ]);
    expect(loupeShown()).toBe(true);
    expect(scrollEnabled()).toBe(false);
    // Moving on extends a selection from the press, rather than moving the
    // cursor.
    await cursorDrag([
      ['update', { translationX: -mathWidth(), translationY: 0 }],
    ]);
    await drag([['update', START]]);
    const [anchor, focus] = selection(handle);
    expect(anchor).not.toBe(focus);
    await drag([['end', START]]);
    await cursorDrag([['end', {}]]);
    expect(loupeShown()).toBe(false);
  });
});

describe("a drag that doesn't start on the caret", () => {
  const dragFrom = async (from: Point): Promise<void> => {
    const drag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    await drag([
      ['begin', from],
      ['activate', from],
      ['update', { translationX: 40, translationY: 0 }],
    ]);
    // It fails at once, which leaves the touch to the scroll view.
    expect(gestureStates).toEqual([State.FAILED]);
    expect(scrollEnabled()).toBe(true);
    expect(loupeShown()).toBe(false);
    await drag([['end', {}]]);
  };

  test('leaves the cursor where it is, for the scroll view', async () => {
    const handle = await renderEditor();
    await dragFrom({ x: 5, y: 30 });
    expect(selection(handle)).toEqual([3, 3]);
  });

  test('leaves it on an editor without the focus', async () => {
    const handle = await renderEditor({ focus: false });
    await dragFrom(caretAtEnd());
    expect(handle.current!.getState().selection.focus.offset).toBe(3);
  });

  test('leaves a selection, which the handles drag instead', async () => {
    const handle = await renderEditor();
    await act(() => handle.current!.run('selectAll'));
    await dragFrom(caretAtEnd());
    expect(selection(handle)).toEqual([0, 3]);
  });

  test('leaves it for a mouse', async () => {
    const handle = await renderEditor();
    const drag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    const from = { ...caretAtEnd(), pointerType: PointerType.MOUSE };
    await drag([
      ['begin', from],
      ['activate', from],
      ['update', { translationX: -mathWidth(), translationY: 0 }],
      ['end', {}],
    ]);
    expect(selection(handle)).toEqual([3, 3]);
  });
});
