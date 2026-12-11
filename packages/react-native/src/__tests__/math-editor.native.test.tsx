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

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';

import { MathEditor } from '../math-editor';
import type { MathEditorHandle } from '../math-editor';
import { LONG_PRESS_MS } from '../use-touch-selection';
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
      <MathEditor ref={handle} row={row} testID="editor" />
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
          row={row}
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
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const getMath = (): ReturnType<typeof screen.getByTestId> =>
    screen.getByTestId('editor-math');

  // A point far to the left of the math, and one far to its right. Touches
  // past the math are clamped to it.
  const START = { x: -100, y: 20 };
  const END = { x: 10000, y: 20 };

  type Point = { readonly x: number; readonly y: number };

  const touchEvent = (point: Point, timestamp: number): object => ({
    nativeEvent: {
      locationX: point.x,
      locationY: point.y,
      pageX: point.x,
      pageY: point.y,
      timestamp,
    },
  });

  const touchStart = (point: Point, timestamp = 0): Promise<void> =>
    fireEvent(getMath(), 'responderGrant', touchEvent(point, timestamp));
  const touchMove = (point: Point, timestamp = 0): Promise<void> =>
    fireEvent(getMath(), 'responderMove', touchEvent(point, timestamp));
  const touchEnd = (point: Point, timestamp = 0): Promise<void> =>
    fireEvent(getMath(), 'responderRelease', touchEvent(point, timestamp));

  const tap = async (point: Point, timestamp = 0): Promise<void> => {
    await touchStart(point, timestamp);
    await touchEnd(point, timestamp);
  };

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

  test('a tap puts the cursor where it was tapped', async () => {
    const handle = await renderEditor(Tex.parse('abc'));
    await tap(START);
    expect(selection(handle)).toEqual([0, 0]);
    await tap(END, 1000);
    expect(selection(handle)).toEqual([3, 3]);
  });

  test('a tap between two characters puts the cursor between them', async () => {
    const handle = await renderEditor(Tex.parse('abc'));
    await tap(END);
    const { width } = StyleSheet.flatten(getMath().props.style) as {
      readonly width: number;
    };
    // Halfway across "abc" is in "b", so the cursor goes on one side of it.
    await tap({ x: width / 2, y: 20 }, 1000);
    expect([
      [1, 1],
      [2, 2],
    ]).toContainEqual(selection(handle));
  });

  // Holds the touch still for long enough to make a long press.
  const hold = async (): Promise<void> => {
    await act(() => {
      jest.advanceTimersByTime(LONG_PRESS_MS);
    });
  };

  const scrollEnabled = (): unknown =>
    screen.getByTestId('editor-scroll').props.scrollEnabled;

  test('a swipe on a focused editor leaves the cursor where it was', async () => {
    const handle = await renderFocusedEditor();
    await tap(END);
    expect(selection(handle)).toEqual([3, 3]);
    await touchStart(START, 1000);
    await touchMove({ x: 0, y: 20 }, 1000);
    await hold();
    await touchMove({ x: 100, y: 20 }, 1000);
    await touchEnd({ x: 100, y: 20 }, 1000);
    expect(selection(handle)).toEqual([3, 3]);
  });

  test('a long press puts the cursor where it was pressed', async () => {
    const handle = await renderEditor(Tex.parse('abc'));
    await tap(END);
    expect(selection(handle)).toEqual([3, 3]);
    await touchStart(START, 1000);
    await hold();
    expect(selection(handle)).toEqual([0, 0]);
    await touchEnd(START, 1500);
    expect(selection(handle)).toEqual([0, 0]);
  });

  test('a drag after a long press selects, and stops the math scrolling', async () => {
    const handle = await renderEditor(Tex.parse('abc'));
    expect(scrollEnabled()).toBe(true);
    await touchStart(START);
    await hold();
    expect(scrollEnabled()).toBe(false);
    await touchMove({ x: 0, y: 20 });
    await touchMove(END);
    expect(selection(handle)).toEqual([0, 3]);
    await touchEnd(END);
    expect(selection(handle)).toEqual([0, 3]);
    expect(scrollEnabled()).toBe(true);
  });

  test('on the web, a drag on a focused editor selects straight away', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const handle = await renderFocusedEditor();
    await touchStart(START);
    expect(scrollEnabled()).toBe(false);
    await touchMove({ x: 0, y: 20 });
    await touchMove(END);
    expect(selection(handle)).toEqual([0, 3]);
    await touchEnd(END);
    expect(scrollEnabled()).toBe(true);
  });

  test("on the web, a drag on an editor without the focus doesn't select", async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const handle = await renderEditor(Tex.parse('abc'));
    // The cursor starts at the start. Move it to the end, so that a touch at
    // the start that placed the cursor would show.
    await tap(END);
    expect(selection(handle)).toEqual([3, 3]);
    await fireEvent(getInput(), 'blur');
    await touchStart(START, 1000);
    await touchMove({ x: 100, y: 20 }, 1000);
    await touchEnd({ x: 100, y: 20 }, 1000);
    expect(selection(handle)).toEqual([3, 3]);
  });

  // When a scroll view around the editor wants a touch that the math's view
  // has, React Native asks the view's onResponderTerminationRequest whether
  // to let it go. These tests check that handler's answer. Jest has no
  // gesture system to run the negotiation itself, and on iOS a native scroll
  // view can take the touch whatever the handler says, so the gesture needs a
  // device or simulator to check.
  test("lets a scroll view take a touch that isn't selecting", async () => {
    await renderFocusedEditor();
    expect(getMath().props.onResponderTerminationRequest()).toBe(true);
    await touchStart(START);
    expect(getMath().props.onResponderTerminationRequest()).toBe(true);
  });

  test("doesn't let a scroll view take a touch that's selecting", async () => {
    await renderFocusedEditor();
    await touchStart(START);
    await hold();
    expect(getMath().props.onResponderTerminationRequest()).toBe(false);
  });

  test('a double tap selects all of the math', async () => {
    const handle = await renderFocusedEditor();
    await tap(START, 1000);
    await tap(START, 1200);
    expect(selection(handle)).toEqual([0, 3]);
  });

  // react-native-web ends the responder when the tap's focus() moves the
  // focus, after the touch has ended.
  test('a double tap selects all when the responder ends after a tap', async () => {
    const handle = await renderFocusedEditor();
    await tap(START, 1000);
    await fireEvent(getMath(), 'responderTerminate');
    await tap(START, 1200);
    expect(selection(handle)).toEqual([0, 3]);
  });

  test("a touch a scroll view took doesn't place the cursor", async () => {
    const handle = await renderEditor(Tex.parse('abc'));
    // The cursor starts at the start. Move it to the end, so that a touch at
    // the start that placed the cursor would show.
    await tap(END);
    expect(selection(handle)).toEqual([3, 3]);
    await fireEvent(getInput(), 'blur');
    await touchStart(START, 1000);
    await fireEvent(getMath(), 'responderTerminate');
    await touchMove(END, 1000);
    await touchEnd(END, 1000);
    expect(selection(handle)).toEqual([3, 3]);
  });

  test('a drag a scroll view took stops selecting', async () => {
    const handle = await renderFocusedEditor();
    await touchStart(START);
    await hold();
    await touchMove(END);
    await fireEvent(getMath(), 'responderTerminate');
    await touchMove({ x: 0, y: 20 });
    expect(selection(handle)).toEqual([0, 3]);
    expect(scrollEnabled()).toBe(true);
    // The touch that started the drag doesn't make the next tap a double tap.
    await tap(START, 100);
    expect(selection(handle)).toEqual([0, 0]);
  });

  test("two taps further apart in time don't select", async () => {
    const handle = await renderFocusedEditor();
    await tap(START, 1000);
    await tap(START, 2000);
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
