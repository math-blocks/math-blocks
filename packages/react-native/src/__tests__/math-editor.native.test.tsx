// MathEditor on iOS and Android, where its behaviour differs from the web's.
// These tests run in Jest with React Native's preset, so the events are React
// Native's own; see jest.config.js. Platform.OS is 'ios', the preset's default
// platform. MathEditor only tells the web apart, so Android takes the same
// path. The rest of
// MathEditor's tests run in Vitest with react-native-web, in
// math-editor.test.tsx.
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
// The pure entry leaves out RNTL's Jest matchers. Their global types would
// clash with jest-dom's in the Vitest tests, which tsc checks in the same
// program. It also leaves out the automatic cleanup, which afterEach does.
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native/pure';
import { Platform, ScrollView, StyleSheet } from 'react-native';
import { PointerType } from 'react-native-gesture-handler';
import {
  createGestureController,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import type { GestureController } from 'react-native-gesture-handler/jest-utils';

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';

import { MathEditor } from '../math-editor';
import type { MathEditorHandle } from '../math-editor';
import {
  DOUBLE_TAP_MS,
  DOUBLE_TAP_SLOP,
  GESTURE_TEST_IDS,
  LONG_PRESS_MS,
} from '../use-touch-selection';
import { FontProvider } from './font-provider';
import { loadStix } from './fonts';

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});
afterEach(cleanup);

const tex = (state: Editor.State): string => Tex.print(state.row);

const renderEditor = async (
  row = Editor.builders.row([]),
): Promise<React.RefObject<MathEditorHandle | null>> => {
  const handle = React.createRef<MathEditorHandle>();
  await render(
    <FontProvider value={stix}>
      <MathEditor ref={handle} math={row} testID="editor" />
    </FontProvider>,
  );
  return handle;
};

// The hidden input that takes the keys. It's hidden from screen readers,
// which RNTL's queries leave out unless asked.
const getInput = (): ReturnType<typeof screen.getByTestId> =>
  screen.getByTestId('editor-input', { includeHiddenElements: true });

// A key press, as iOS and Android report it to onKeyPress. Unlike on the web,
// it can't be cancelled, so its character also reaches the input.
const press = (key: string): Promise<void> =>
  fireEvent(getInput(), 'keyPress', {
    nativeEvent: { key },
  });

const changeText = (text: string): Promise<void> =>
  fireEvent.changeText(getInput(), text);

describe('MathEditor on iOS and Android', () => {
  // A key press's character also arrives as a text change, which handleChangeText ignores.
  test("text a key press already typed isn't typed again", async () => {
    const handle = await renderEditor();
    await press('a');
    await changeText('a');
    expect(tex(handle.current!.getState())).toEqual('a');
    await press('/');
    await changeText('/');
    expect(tex(handle.current!.getState())).toEqual('\\frac{a}{}');
  });

  test('text that arrives with a key press, past its character, is inserted', async () => {
    const handle = await renderEditor();
    await press('a');
    await changeText('ab');
    expect(tex(handle.current!.getState())).toEqual('ab');
  });
});

// Touches on the math, as React Native's gesture responder system reports
// them. The math's view is at the top-left of the page here, so a touch's
// position on the page is its position in the view.
describe('disabling a focused MathEditor', () => {
  // Turning `disabled` on doesn't always blur the TextInput on iOS and
  // Android, and the Jest preset's TextInput never sends a blur event for
  // blur(), so these test the case where it doesn't.
  const renderFocused = async (
    onBlur: () => void,
  ): Promise<(disabled: boolean) => Promise<void>> => {
    const row = Editor.builders.row([]);
    const editor = (disabled: boolean): React.ReactElement => (
      <FontProvider value={stix}>
        <MathEditor
          math={row}
          testID="editor"
          onBlur={onBlur}
          disabled={disabled}
        />
      </FontProvider>
    );
    await render(editor(false));
    await fireEvent(getInput(), 'focus');
    return (disabled) => screen.rerender(editor(disabled));
  };

  test('blurs it', async () => {
    const onBlur = jest.fn();
    const setDisabled = await renderFocused(onBlur);
    await setDisabled(true);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  test("a blur event that comes later doesn't call onBlur again", async () => {
    const onBlur = jest.fn();
    const setDisabled = await renderFocused(onBlur);
    await setDisabled(true);
    await fireEvent(getInput(), 'blur');
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  test("it isn't focused when it's enabled again", async () => {
    const onBlur = jest.fn();
    const setDisabled = await renderFocused(onBlur);
    await setDisabled(true);
    await setDisabled(false);
    // A blur event now means it was still focused.
    await fireEvent(getInput(), 'blur');
    expect(onBlur).toHaveBeenCalledTimes(1);
  });
});

describe('touches on MathEditor', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const getMath = (): ReturnType<typeof screen.getByTestId> =>
    screen.getByTestId('editor-math');

  // A point far to the left of the math, and one far to its right. Touches
  // past the math are clamped to it.
  const START = { x: -100, y: 20 };
  const END = { x: 10000, y: 20 };

  type Point = { readonly x: number; readonly y: number };

  // gesture-handler recognizes the gestures natively, so these tests drive
  // each gesture through the states it would go through once recognized,
  // with a GestureController. A device or simulator is needed to check how
  // they're recognized, such as how long a long press is, or a scroll view
  // taking a touch.
  const gesture = (
    name: keyof typeof GESTURE_TEST_IDS,
  ): ReturnType<typeof getByGestureTestId> =>
    getByGestureTestId(GESTURE_TEST_IDS[name]);

  // Steps through a gesture: each step is a GestureController method and the
  // point it's at. The controller looks the gesture up again at each step, so
  // it sees the one from the latest render.
  type Step = readonly [keyof GestureController, Point];
  const fire = async (
    name: keyof typeof GESTURE_TEST_IDS,
    steps: readonly Step[],
  ): Promise<void> => {
    const controller = createGestureController(GESTURE_TEST_IDS[name]);
    for (const [method, point] of steps) {
      await act(() => {
        controller[method](point);
      });
    }
  };

  const tapGesture = (name: 'tap' | 'doubleTap', point: Point): Promise<void> =>
    fire(name, [
      ['begin', point],
      ['activate', point],
      ['end', point],
    ]);
  const tap = (point: Point): Promise<void> => tapGesture('tap', point);

  // A long press at `from`, then a drag through `to`, ending with `end`:
  // 'end' when the finger lifts, 'cancel' when a scroll view takes the touch.
  const longPressDrag = (
    from: Point,
    to: readonly Point[],
    end: 'end' | 'cancel' = 'end',
  ): Promise<void> =>
    fire('drag', [
      ['begin', from],
      ['activate', from],
      ...to.map((point): Step => ['update', point]),
      [end, to.at(-1) ?? from],
    ]);

  // The editor with the focus, as the hidden input reports it.
  const renderFocusedEditor = async (): Promise<
    React.RefObject<MathEditorHandle | null>
  > => {
    const handle = await renderEditor(Tex.parse('abc'));
    await fireEvent(getInput(), 'focus');
    return handle;
  };

  const selection = (
    handle: React.RefObject<MathEditorHandle | null>,
  ): [number, number] => {
    const { anchor, focus } = handle.current!.getState().selection;
    return [anchor.offset, focus.offset];
  };

  const scrollEnabled = (): unknown =>
    screen.getByTestId('editor-scroll').props.scrollEnabled;

  test('a tap puts the cursor where it was tapped', async () => {
    const handle = await renderEditor(Tex.parse('abc'));
    await tap(START);
    expect(selection(handle)).toEqual([0, 0]);
    await tap(END);
    expect(selection(handle)).toEqual([3, 3]);
  });

  test('a tap between two characters puts the cursor between them', async () => {
    const handle = await renderEditor(Tex.parse('abc'));
    await tap(END);
    const { width } = StyleSheet.flatten(getMath().props.style) as {
      readonly width: number;
    };
    // Halfway across "abc" is in "b", so the cursor goes on one side of it.
    await tap({ x: width / 2, y: 20 });
    expect([
      [1, 1],
      [2, 2],
    ]).toContainEqual(selection(handle));
  });

  test('on iOS and Android, a drag only selects after a long press', async () => {
    await renderEditor(Tex.parse('abc'));
    expect(gesture('drag').config).toMatchObject({
      activateAfterLongPress: LONG_PRESS_MS,
    });
  });

  test("a swipe, which fails the drag, doesn't move the cursor", async () => {
    const handle = await renderFocusedEditor();
    await tap(END);
    expect(selection(handle)).toEqual([3, 3]);
    // Moving before the long press fails the drag, and the tap.
    await fire('drag', [
      ['begin', START],
      ['fail', { x: 100, y: 20 }],
    ]);
    await fire('tap', [
      ['begin', START],
      ['fail', { x: 100, y: 20 }],
    ]);
    expect(selection(handle)).toEqual([3, 3]);
    expect(scrollEnabled()).toBe(true);
  });

  test('a long press puts the cursor where it was pressed', async () => {
    const handle = await renderEditor(Tex.parse('abc'));
    await tap(END);
    expect(selection(handle)).toEqual([3, 3]);
    await longPressDrag(START, []);
    expect(selection(handle)).toEqual([0, 0]);
  });

  test('a drag after a long press selects, and stops the math scrolling', async () => {
    const handle = await renderEditor(Tex.parse('abc'));
    expect(scrollEnabled()).toBe(true);
    const controller = createGestureController(GESTURE_TEST_IDS.drag);
    const step = (
      method: keyof GestureController,
      point: Point,
    ): Promise<void> =>
      act(() => {
        controller[method](point);
      });
    await step('begin', START);
    await step('activate', START);
    expect(scrollEnabled()).toBe(false);
    await step('update', { x: 0, y: 20 });
    await step('update', END);
    // A second move in the same frame may wait for the frame to end.
    await act(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => resolve());
        }),
    );
    expect(selection(handle)).toEqual([0, 3]);
    await step('end', END);
    expect(selection(handle)).toEqual([0, 3]);
    expect(scrollEnabled()).toBe(true);
  });

  test('a drag selects from where the touch went down, not where it activated', async () => {
    const handle = await renderEditor(Tex.parse('abc'));
    await fire('drag', [
      ['begin', END],
      ['activate', { x: 0, y: 20 }],
      ['update', START],
      ['end', START],
    ]);
    expect(selection(handle)).toEqual([3, 0]);
  });

  test('a drag a scroll view took stops selecting, and keeps the selection', async () => {
    const handle = await renderFocusedEditor();
    await longPressDrag(START, [END], 'cancel');
    expect(selection(handle)).toEqual([0, 3]);
    expect(handle.current!.getState().selecting).toBe(false);
    expect(scrollEnabled()).toBe(true);
  });

  test('on the web, a drag on a focused editor selects straight away', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const handle = await renderFocusedEditor();
    expect(gesture('drag').config).not.toHaveProperty('activateAfterLongPress');
    await longPressDrag(START, [{ x: 0, y: 20 }, END]);
    expect(selection(handle)).toEqual([0, 3]);
  });

  test("on the web, a drag on an editor without the focus doesn't select", async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const handle = await renderEditor(Tex.parse('abc'));
    await tap(END);
    await fireEvent(getInput(), 'blur');
    await longPressDrag(START, [{ x: 100, y: 20 }]);
    expect(selection(handle)).toEqual([3, 3]);
  });

  test('on the web, a swipe over an editor without the focus scrolls the page', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await renderEditor(Tex.parse('abc'));
    // gesture-handler sets the view's CSS touch-action from this.
    for (const name of ['tap', 'doubleTap', 'drag'] as const) {
      expect(gesture(name).config).toMatchObject({
        touchAction: 'pan-x pan-y',
      });
    }
    // Once it has the focus, a drag selects instead.
    await fireEvent(getInput(), 'focus');
    for (const name of ['tap', 'doubleTap', 'drag'] as const) {
      expect(gesture(name).config).toMatchObject({ touchAction: 'none' });
    }
  });

  test('only two taps close together in time and place make a double tap', async () => {
    await renderEditor(Tex.parse('abc'));
    // gesture-handler stores maxDelay and maxDistance under these names.
    expect(gesture('doubleTap').config).toMatchObject({
      numberOfTaps: 2,
      maxDelayMs: DOUBLE_TAP_MS,
      maxDist: DOUBLE_TAP_SLOP,
    });
  });

  test('a double tap selects all of the math', async () => {
    const handle = await renderFocusedEditor();
    await tap(START);
    await tapGesture('doubleTap', START);
    expect(selection(handle)).toEqual([0, 3]);
  });

  // The double tap and its second single tap end on the same touch, in
  // either order.
  test("the single tap that ends with a double tap doesn't undo it", async () => {
    const handle = await renderFocusedEditor();
    await tap(START);
    await tapGesture('doubleTap', START);
    await tap(START);
    expect(selection(handle)).toEqual([0, 3]);
  });

  // A tap on the caret starts the drag that moves the cursor too, which
  // acts on one move a frame. A move from the second tap, still waiting for
  // the frame to end, mustn't put the cursor back after the double tap.
  test('a double tap on the caret selects all, with a move of the cursor waiting', async () => {
    // The cursor drag sets its gesture's state through this function, which
    // gesture-handler's native module installs on iOS and Android.
    const g = globalThis as unknown as { _setGestureStateSync?: () => void };
    g._setGestureStateSync = () => {};
    const handle = await renderFocusedEditor();
    await tap(START);
    // The frame doesn't end during the test.
    jest.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(1);
    jest.spyOn(globalThis, 'cancelAnimationFrame').mockReturnValue();
    const onCaret = { x: 1, y: 20, pointerType: PointerType.TOUCH };
    const controller = createGestureController(GESTURE_TEST_IDS.cursorDrag);
    const step = (method: keyof GestureController): Promise<void> =>
      act(() => {
        controller[method](onCaret);
      });
    await step('begin');
    await step('activate');
    await step('update');
    await step('update');
    await tapGesture('doubleTap', START);
    await step('end');
    expect(selection(handle)).toEqual([0, 3]);
    delete g._setGestureStateSync;
  });

  test('a disabled editor ignores touches', async () => {
    const handle = React.createRef<MathEditorHandle>();
    await render(
      <FontProvider value={stix}>
        <MathEditor
          ref={handle}
          math={Tex.parse('abc')}
          disabled={true}
          testID="editor"
        />
      </FontProvider>,
    );
    await tap(END);
    await tapGesture('doubleTap', END);
    await longPressDrag(END, [START]);
    expect(selection(handle)).toEqual([0, 0]);
  });
});

describe('scrolling MathEditor', () => {
  // ScrollView is a mock in Jest, whose scrollTo records its calls.
  const scrollTo = ScrollView.prototype.scrollTo as unknown as jest.Mock;
  beforeEach(() => {
    scrollTo.mockClear();
  });

  // The x of the last scrollTo, or undefined when it wasn't called.
  const lastScrollX = (): number | undefined =>
    (scrollTo.mock.calls.at(-1)?.[0] as { readonly x: number } | undefined)?.x;

  const layout = (width: number): Promise<void> =>
    fireEvent(screen.getByTestId('editor-scroll'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width, height: 100 } },
    });

  const swipeTo = (x: number): Promise<void> =>
    fireEvent(screen.getByTestId('editor-scroll'), 'scroll', {
      nativeEvent: { contentOffset: { x, y: 0 } },
    });

  // A tap right of the math puts the cursor at its end (see 'a tap puts the
  // cursor where it was tapped'), but only if the tap lands on the math's
  // view.
  test('the math takes taps across the whole width of the editor', async () => {
    await renderEditor(Tex.parse('x'));
    await layout(500);
    const style = StyleSheet.flatten(
      screen.getByTestId('editor-math').props.style,
    );
    expect(style.minWidth).toBe(500);
  });

  test('scrolls to the cursor after typing past the right edge', async () => {
    const handle = await renderEditor();
    await layout(100);
    expect(lastScrollX()).toBeUndefined();
    await act(() => {
      handle.current!.insert('abcdefgh');
    });
    const first = lastScrollX()!;
    expect(first).toBeGreaterThan(0);
    await act(() => {
      handle.current!.insert('ijkl');
    });
    expect(lastScrollX()).toBeGreaterThan(first);
    await act(() => {
      handle.current!.run('moveToStart');
    });
    expect(lastScrollX()).toEqual(0);
  });

  test('scrolls to the cursor when the editor gets narrower', async () => {
    const handle = await renderEditor(Tex.parse('abcdefghijkl'));
    await act(() => {
      handle.current!.run('moveToEnd');
    });
    await layout(300);
    const wide = lastScrollX()!;
    expect(wide).toBeGreaterThan(0);
    // The cursor stays the same distance from the right edge.
    await layout(200);
    expect(lastScrollX()).toBeCloseTo(wide + 100);
  });

  test("leaves the math where it was swiped when the cursor doesn't move", async () => {
    const handle = await renderEditor(Tex.parse('abcdefgh'));
    await act(() => {
      handle.current!.run('moveToEnd');
    });
    await layout(100);
    scrollTo.mockClear();
    await swipeTo(0);
    await fireEvent(getInput(), 'focus');
    expect(lastScrollX()).toBeUndefined();
  });
});
