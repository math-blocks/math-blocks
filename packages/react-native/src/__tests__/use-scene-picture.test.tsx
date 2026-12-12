/**
 * @vitest-environment jsdom
 */
// How the pictures of scenes are disposed of. What they draw is checked in
// draw-scene.test.tsx.
import { act, renderHook } from '@testing-library/react';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import type { SkPicture } from '@shopify/react-native-skia';

import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import type { DrawSceneOptions } from '../draw-scene';
import type * as DrawScene from '../draw-scene';
import { loadStix } from './fonts';

let useScenePicture: typeof DrawScene.useScenePicture;
let stix: FontData;

beforeAll(async () => {
  await LoadSkiaWeb();
  // Imported after LoadSkiaWeb, which sets up the CanvasKit it records with.
  ({ useScenePicture } = await import('../draw-scene'));
  stix = await loadStix();
});

const typeset = (tex: string): Typesetter.SceneGraph.Scene =>
  Typesetter.typeset(Tex.parse(tex), {
    fontData: stix,
    baseFontSize: 32,
    mathStyle: Typesetter.MathStyle.Display,
    cramped: false,
    renderMode: Typesetter.RenderMode.Static,
    operators: Tex.operators,
  });

const options: DrawSceneOptions = {};

describe('useScenePicture', () => {
  let frames: FrameRequestCallback[];
  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      frames.push(fn);
      return frames.length;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const nextFrame = (): void => {
    const waiting = frames;
    frames = [];
    for (const fn of waiting) {
      fn(0);
    }
  };
  const isDisposed = (picture: SkPicture): boolean =>
    (
      picture as unknown as { ref: { isDeleted: () => boolean } }
    ).ref.isDeleted();

  test('keeps the same picture while the scene is the same', () => {
    const scene = typeset('x^2');
    const { result, rerender } = renderHook(() =>
      useScenePicture(scene, options),
    );
    const first = result.current;
    rerender();
    act(nextFrame);
    expect(result.current).toBe(first);
    expect(isDisposed(first)).toBe(false);
  });

  test('keeps the picture for new options objects with the same values', () => {
    const scene = typeset('x^2');
    const { result, rerender } = renderHook(
      ({ options }: { options: DrawSceneOptions }) =>
        useScenePicture(scene, options),
      {
        initialProps: {
          options: {
            color: 'teal',
            placeholderColors: { borderColor: 'gray' },
          },
        },
      },
    );
    const first = result.current;
    rerender({
      options: { color: 'teal', placeholderColors: { borderColor: 'gray' } },
    });
    expect(result.current).toBe(first);
    rerender({
      options: { color: 'teal', placeholderColors: { borderColor: 'red' } },
    });
    expect(result.current).not.toBe(first);
  });

  test('disposes of a picture a frame after a new scene replaces it', () => {
    const { result, rerender } = renderHook(
      ({ scene }) => useScenePicture(scene, options),
      { initialProps: { scene: typeset('x^2') } },
    );
    const first = result.current;
    rerender({ scene: typeset('x^3') });
    const second = result.current;
    expect(second).not.toBe(first);
    // Still drawn until the canvases have drawn the new one.
    expect(isDisposed(first)).toBe(false);
    act(nextFrame);
    expect(isDisposed(first)).toBe(true);
    expect(isDisposed(second)).toBe(false);
  });

  test('disposes of the last picture a frame after unmounting', () => {
    const { result, unmount } = renderHook(() =>
      useScenePicture(typeset('x^2'), options),
    );
    const picture = result.current;
    unmount();
    expect(isDisposed(picture)).toBe(false);
    act(nextFrame);
    expect(isDisposed(picture)).toBe(true);
  });
});
