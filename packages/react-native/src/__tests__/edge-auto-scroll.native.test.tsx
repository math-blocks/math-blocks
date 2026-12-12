// Scrolling the math while a drag holds near the editor's left or right edge.
// These run in Jest with React Native's preset; see
// math-editor.native.test.tsx. The scrolling runs each animation frame, so
// the tests hold a drag still for a while, with Jest's fake timers.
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
import { ScrollView, StyleSheet, View } from 'react-native';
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

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});

// ScrollView is a mock in Jest, whose scrollTo records its calls.
const scrollTo = ScrollView.prototype.scrollTo as unknown as jest.Mock;

beforeEach(() => {
  scrollTo.mockClear();
  // The cursor drag sets its gesture's state through this function, which
  // gesture-handler's native module installs on iOS and Android.
  (
    globalThis as unknown as { _setGestureStateSync?: () => void }
  )._setGestureStateSync = () => {};
  const MockView = View as unknown as {
    prototype: {
      measureInWindow: (
        callback: (x: number, y: number, w: number, h: number) => void,
      ) => void;
    };
  };
  jest
    .spyOn(MockView.prototype, 'measureInWindow')
    .mockImplementation((callback) => callback(0, 300, 390, 100));
});
afterEach(async () => {
  jest.useRealTimers();
  delete (globalThis as unknown as { _setGestureStateSync?: unknown })
    ._setGestureStateSync;
  await cleanup();
  jest.restoreAllMocks();
});

// How wide the part of the math in view is: much narrower than the math.
const VIEW_WIDTH = 100;
const Y = 30;

const hidden = { includeHiddenElements: true };

// Holds the drag still for `ms` milliseconds.
const wait = (ms: number): Promise<void> =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

const renderEditor = async (
  cursorAt: 'start' | 'end',
): Promise<React.RefObject<MathEditorHandle | null>> => {
  const handle = React.createRef<MathEditorHandle>();
  await render(
    <FontProvider value={stix}>
      <MathProvider testID="provider">
        <MathEditor
          ref={handle}
          math={Tex.parse('abcdefghijklmnop')}
          testID="editor"
        />
      </MathProvider>
    </FontProvider>,
  );
  await fireEvent(screen.getByTestId('editor-scroll'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: VIEW_WIDTH, height: 100 } },
  });
  await act(() =>
    handle.current!.run(cursorAt === 'start' ? 'moveToStart' : 'moveToEnd'),
  );
  await fireEvent(screen.getByTestId('editor-input', hidden), 'focus');
  // From here on, time only passes when a test says so. React Native's Jest
  // preset runs animation frames as soon as it can, so they run 60 times a
  // second instead, as on a phone.
  jest.useFakeTimers();
  jest
    .spyOn(globalThis, 'requestAnimationFrame')
    .mockImplementation(
      (callback) =>
        setTimeout(() => callback(Date.now()), 16) as unknown as number,
    );
  jest
    .spyOn(globalThis, 'cancelAnimationFrame')
    .mockImplementation((id) => clearTimeout(id));
  return handle;
};

// The x of the last scrollTo, or 0 when it wasn't called.
const scrolledTo = (): number =>
  (scrollTo.mock.calls.at(-1)?.[0] as { readonly x: number } | undefined)?.x ??
  0;

const maxScroll = (): number =>
  (
    StyleSheet.flatten(screen.getByTestId('editor-math').props.style) as {
      readonly width: number;
    }
  ).width - VIEW_WIDTH;

const focusOffset = (
  handle: React.RefObject<MathEditorHandle | null>,
): number => handle.current!.getState().selection.focus.offset;

type Step = readonly [keyof GestureController, Record<string, unknown>];
const startGesture = (testID: string): ((steps: Step[]) => Promise<void>) => {
  const controller = createGestureController(testID);
  return async (steps) => {
    for (const [method, event] of steps) {
      await act(() => {
        controller[method](event);
      });
    }
  };
};

const touch = (x: number): Record<string, unknown> => ({
  x,
  y: Y,
  pointerType: PointerType.TOUCH,
});

describe('a drag that holds near an edge of the editor', () => {
  test('scrolls right, and the selection follows, until it moves away', async () => {
    const handle = await renderEditor('start');
    expect(scrolledTo()).toBe(0);
    const drag = startGesture(GESTURE_TEST_IDS.drag);
    await drag([
      ['begin', touch(10)],
      ['activate', touch(10)],
      // In the view the math is drawn in, which isn't scrolled yet.
      ['update', touch(VIEW_WIDTH - 5)],
    ]);
    const before = focusOffset(handle);
    await wait(150);
    const scrolled = scrolledTo();
    expect(scrolled).toBeGreaterThan(0);
    expect(focusOffset(handle)).toBeGreaterThan(before);
    expect(handle.current!.getState().selection.anchor.offset).toBe(0);

    // Away from the edge, it stops.
    await drag([['update', touch(scrolled + VIEW_WIDTH / 2)]]);
    const stopped = scrolledTo();
    await wait(100);
    expect(scrolledTo()).toBe(stopped);
    await drag([['end', touch(scrolled + VIEW_WIDTH / 2)]]);
  });

  test('scrolls left, and stops at the start of the math', async () => {
    const handle = await renderEditor('end');
    // Scrolled to the cursor at the end.
    const start = scrolledTo();
    expect(start).toBeGreaterThan(0);
    const drag = startGesture(GESTURE_TEST_IDS.drag);
    await drag([
      ['begin', touch(start + 50)],
      ['activate', touch(start + 50)],
      ['update', touch(start + 2)],
    ]);
    await wait(1000);
    expect(scrolledTo()).toBe(0);
    expect(focusOffset(handle)).toBe(0);
    const calls = scrollTo.mock.calls.length;
    await wait(100);
    expect(scrollTo.mock.calls.length).toBe(calls);
    await drag([['end', touch(2)]]);
  });

  test("doesn't scroll past the end of the math, and stops when it lifts", async () => {
    await renderEditor('start');
    const drag = startGesture(GESTURE_TEST_IDS.drag);
    await drag([
      ['begin', touch(10)],
      ['activate', touch(10)],
      ['update', touch(VIEW_WIDTH - 1)],
    ]);
    await wait(150);
    await drag([['end', touch(VIEW_WIDTH - 1)]]);
    const lifted = scrolledTo();
    expect(lifted).toBeGreaterThan(0);
    expect(lifted).toBeLessThan(maxScroll());
    await wait(100);
    expect(scrolledTo()).toBe(lifted);

    // Held at the edge long enough, it stops at the end.
    const again = startGesture(GESTURE_TEST_IDS.drag);
    await again([
      ['begin', touch(lifted + 10)],
      ['activate', touch(lifted + 10)],
      ['update', touch(lifted + VIEW_WIDTH - 1)],
    ]);
    await wait(800);
    expect(scrolledTo()).toBe(maxScroll());
    await again([['end', touch(maxScroll() + VIEW_WIDTH - 1)]]);
  });

  test('moves a cursor that a drag from the caret moves', async () => {
    const handle = await renderEditor('start');
    const drag = startGesture(GESTURE_TEST_IDS.cursorDrag);
    await drag([
      ['begin', touch(1)],
      ['activate', touch(1)],
      ['update', { translationX: VIEW_WIDTH - 6, translationY: 0 }],
    ]);
    const before = focusOffset(handle);
    await wait(150);
    expect(scrolledTo()).toBeGreaterThan(0);
    const [anchor, focus] = [
      handle.current!.getState().selection.anchor.offset,
      focusOffset(handle),
    ];
    expect(focus).toBeGreaterThan(before);
    expect(anchor).toBe(focus);

    // The finger moving on stays where it is over the scrolled math.
    const scrolled = scrolledTo();
    await drag([['update', { translationX: VIEW_WIDTH / 2, translationY: 0 }]]);
    expect(focusOffset(handle)).toBeGreaterThan(0);
    expect(scrolledTo()).toBe(scrolled);
    await drag([['end', {}]]);
  });

  test('moves the end of the selection that a handle drags', async () => {
    const handle = await renderEditor('start');
    // Select the first letter or two by touch, which shows the handles.
    const select = startGesture(GESTURE_TEST_IDS.drag);
    await select([
      ['begin', touch(1)],
      ['activate', touch(1)],
      ['update', touch(40)],
      ['end', touch(40)],
    ]);
    await wait(50);
    expect(screen.queryByTestId(HANDLE_TEST_IDS.end, hidden)).not.toBeNull();
    const end = focusOffset(handle);
    const drag = startGesture(HANDLE_TEST_IDS.end);
    await drag([
      ['begin', { absoluteX: 200, absoluteY: 400 }],
      ['activate', { absoluteX: 200, absoluteY: 400 }],
      ['update', { absoluteX: 200 + VIEW_WIDTH, absoluteY: 400 }],
    ]);
    const before = focusOffset(handle);
    expect(before).toBeGreaterThan(end);
    await wait(150);
    expect(scrolledTo()).toBeGreaterThan(0);
    expect(focusOffset(handle)).toBeGreaterThan(before);
    expect(handle.current!.getState().selection.anchor.offset).toBe(0);
    await drag([['end', { absoluteX: 200 + VIEW_WIDTH, absoluteY: 400 }]]);
  });
});
