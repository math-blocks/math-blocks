// Measuring the editor in the overlay on the UI thread. Jest has no UI
// thread, so these tests run the frame callback by hand and make up what
// Reanimated's `measure` returns. The other tests use a JavaScript stand-in
// for this hook; see jest.config.js.
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals';
import * as React from 'react';
import { act, cleanup, renderHook } from '@testing-library/react-native/pure';
import type { MeasuredDimensions } from 'react-native-reanimated';

import { MathProviderContext } from '../math-provider-context';
import type { MathProviderContextValue } from '../math-provider-context';
import { useLiveOverlayBoxes } from '../live-overlay-boxes';
import type { LiveViewRef } from '../live-overlay-boxes';

type Frames = { callback: () => void; active: boolean };

const mockFrames: Frames[] = [];
const mockBoxes = new Map<unknown, MeasuredDimensions | null>();

jest.mock('react-native-reanimated', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('./reanimated-mock');
  return {
    ...actual,
    measure: (ref: unknown) => mockBoxes.get(ref) ?? null,
    useFrameCallback: (callback: () => void, active: boolean) => {
      const frames: Frames = { callback, active };
      mockFrames.push(frames);
      return {
        setActive: (next: boolean) => {
          frames.active = next;
        },
      };
    },
  };
});

const box = (
  pageX: number,
  pageY: number,
  width: number,
  height: number,
): MeasuredDimensions => ({ x: 0, y: 0, pageX, pageY, width, height });

const ref = (name: string): LiveViewRef => ({ name }) as unknown as LiveViewRef;

const layer = ref('layer');
const view = ref('view');
const clip = ref('clip');

const wrapper = ({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement => (
  <MathProviderContext.Provider
    value={{ overlay: { layer } } as unknown as MathProviderContextValue}
  >
    {children}
  </MathProviderContext.Provider>
);

// Runs the latest frame callback, as Reanimated would on the next frame.
const nextFrame = async (): Promise<void> => {
  const frames = mockFrames.at(-1);
  if (frames?.active) {
    await act(() => frames.callback());
  }
};

describe('useLiveOverlayBoxes', () => {
  beforeEach(() => {
    mockFrames.length = 0;
    mockBoxes.set(layer, box(0, 50, 400, 800));
    mockBoxes.set(view, box(30, 250, 200, 60));
    mockBoxes.set(clip, box(20, 240, 300, 80));
  });

  afterEach(async () => {
    await cleanup();
    mockBoxes.clear();
  });

  test('measures the view and clip in the overlay each frame while shown', async () => {
    const { result } = await renderHook(
      () => useLiveOverlayBoxes(true, view, clip),
      {
        wrapper,
      },
    );
    expect(result.current.value).toBeNull();

    await nextFrame();
    expect(result.current.value).toEqual({
      view: { x: 30, y: 200, width: 200, height: 60 },
      clip: { x: 20, y: 190, width: 300, height: 80 },
      layer: { width: 400, height: 800 },
    });

    // A scroll moves the view and clip up.
    mockBoxes.set(view, box(30, 225, 200, 60));
    mockBoxes.set(clip, box(20, 215, 300, 80));
    await nextFrame();
    expect(result.current.value?.view.y).toBe(175);
    expect(result.current.value?.clip.y).toBe(165);
  });

  test('keeps the same value while nothing moves', async () => {
    const { result } = await renderHook(
      () => useLiveOverlayBoxes(true, view, clip),
      {
        wrapper,
      },
    );
    await nextFrame();
    const first = result.current.value;
    await nextFrame();
    expect(result.current.value).toBe(first);
  });

  test('waits until everything can be measured', async () => {
    mockBoxes.set(view, null);
    const { result } = await renderHook(
      () => useLiveOverlayBoxes(true, view, clip),
      {
        wrapper,
      },
    );
    await nextFrame();
    expect(result.current.value).toBeNull();
  });

  test('stops measuring, and is null, while hidden', async () => {
    const { result, rerender } = await renderHook(
      ({ shown }: { shown: boolean }) => useLiveOverlayBoxes(shown, view, clip),
      { wrapper, initialProps: { shown: true } },
    );
    await nextFrame();
    expect(result.current.value).not.toBeNull();

    await rerender({ shown: false });
    expect(mockFrames.at(-1)?.active).toBe(false);
    expect(result.current.value).toBeNull();
  });

  test("doesn't measure without a MathProvider", async () => {
    const { result } = await renderHook(() =>
      useLiveOverlayBoxes(true, view, clip),
    );
    expect(mockFrames.at(-1)?.active).toBe(false);
    await act(() => mockFrames.at(-1)?.callback());
    expect(result.current.value).toBeNull();
  });
});
