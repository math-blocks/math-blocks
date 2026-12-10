// MathEditor on iOS and Android, where its behaviour differs from the web's.
// These tests run in Jest with React Native's preset, so the events are React
// Native's own; see jest.config.js. Platform.OS is 'ios', the preset's default
// platform. MathEditor only tells the web apart, so Android takes the same
// path. The rest of
// MathEditor's tests run in Vitest with react-native-web, in
// math-editor.test.tsx.
import { afterEach, beforeAll, describe, expect, test } from '@jest/globals';
import * as React from 'react';
// The pure entry leaves out RNTL's Jest matchers. Their global types would
// clash with jest-dom's in the Vitest tests, which tsc checks in the same
// program. It also leaves out the automatic cleanup, which afterEach does.
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native/pure';

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';

import { MathEditor } from '../math-editor';
import type { MathEditorHandle } from '../math-editor';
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
describe('touches on MathEditor', () => {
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
    const { width } = getMath().props.style as { readonly width: number };
    // Halfway across "abc" is in "b", so the cursor goes on one side of it.
    await tap({ x: width / 2, y: 20 }, 1000);
    expect([
      [1, 1],
      [2, 2],
    ]).toContainEqual(selection(handle));
  });

  test('a drag on a focused editor selects', async () => {
    const handle = await renderFocusedEditor();
    await touchStart(START);
    await touchMove({ x: 0, y: 20 });
    await touchMove(END);
    expect(selection(handle)).toEqual([0, 3]);
    await touchEnd(END);
    expect(selection(handle)).toEqual([0, 3]);
  });

  test("a drag on an editor without the focus doesn't select", async () => {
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
    await renderEditor(Tex.parse('abc'));
    expect(getMath().props.onResponderTerminationRequest()).toBe(true);
    await touchStart(START);
    expect(getMath().props.onResponderTerminationRequest()).toBe(true);
  });

  test("doesn't let a scroll view take a touch that's selecting", async () => {
    await renderFocusedEditor();
    await touchStart(START);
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
    await touchMove(END);
    await fireEvent(getMath(), 'responderTerminate');
    await touchMove({ x: 0, y: 20 });
    expect(selection(handle)).toEqual([0, 3]);
    // The tap that started the drag doesn't make the next tap a double tap.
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
