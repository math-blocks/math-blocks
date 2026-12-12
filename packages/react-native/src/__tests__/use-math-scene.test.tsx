/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { render, renderHook } from '@testing-library/react';

import type * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import { typesetMath } from '@math-blocks/react-common';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import type { MathSceneOptions } from '../use-math-scene';
import { FontProvider } from './font-provider';
import { loadStix, loadStixBaseOnly } from './fonts';

vi.mock('@shopify/react-native-skia', () => import('./skia-mock'));
// useScenePicture, wrapped so that the tests see the scene MathView draws.
vi.mock('../draw-scene', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../draw-scene')>();
  return { ...actual, useScenePicture: vi.fn(actual.useScenePicture) };
});

const { MathView } = await import('../math-view');
const { useScenePicture } = await import('../draw-scene');
const { useMathScene } = await import('../use-math-scene');

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});

const selection: Editor.Selection = {
  anchor: { path: [], offset: 0 },
  focus: { path: [], offset: 2 },
};

// A wrapper for render and renderHook that provides `fontData`.
const withFont = (
  fontData: FontData,
): React.FC<{ children: React.ReactNode }> => {
  const Wrapper = ({
    children,
  }: {
    readonly children: React.ReactNode;
  }): React.ReactElement => (
    <FontProvider value={fontData}>{children}</FontProvider>
  );
  return Wrapper;
};

describe('useMathScene', () => {
  test.each<[string, string, MathSceneOptions]>([
    ['the defaults', 'x^2+\\frac{1}{2}', {}],
    [
      'every option',
      '\\frac{}{y}+\\sqrt[3]{x}',
      {
        fontSize: 30,
        mathStyle: Typesetter.MathStyle.Text,
        renderMode: Typesetter.RenderMode.Dynamic,
        radicalDegreeAlgorithm: Typesetter.RadicalDegreeAlgorithm.MathML,
        glyphStrokeWidth: 0.02,
        emptyRowPlaceholders: 'dashed',
        selection,
        selectionColor: 'pink',
      },
    ],
  ])('makes the scene MathView draws, with %s', (_, tex, options) => {
    const math = Tex.parse(tex);
    vi.mocked(useScenePicture).mockClear();
    render(<MathView math={math} {...options} />, { wrapper: withFont(stix) });
    // The scene MathView drew, the last time it rendered.
    const [drawn] = vi.mocked(useScenePicture).mock.lastCall ?? [];
    expect(drawn).toBeDefined();

    const { result } = renderHook(() => useMathScene(math, options), {
      wrapper: withFont(stix),
    });
    // The whole scene graph: every glyph, rule and box, with its position,
    // size, color and font.
    expect(result.current.scene).toEqual(drawn);
  });

  test('makes a different scene from MathView when an option differs', () => {
    const math = Tex.parse('x^2');
    vi.mocked(useScenePicture).mockClear();
    render(<MathView math={math} fontSize={30} />, {
      wrapper: withFont(stix),
    });
    const [drawn] = vi.mocked(useScenePicture).mock.lastCall ?? [];
    const { result } = renderHook(() => useMathScene(math, { fontSize: 31 }), {
      wrapper: withFont(stix),
    });
    expect(result.current.scene).not.toEqual(drawn);
  });

  test('matches typesetMath at the same size', () => {
    const math = Tex.parse('\\frac{a}{b}');
    const { result } = renderHook(() => useMathScene(math, { fontSize: 40 }), {
      wrapper: ({ children }) => (
        <FontProvider value={stix}>{children}</FontProvider>
      ),
    });
    const expected = typesetMath(math, {
      fontData: stix,
      fontSize: 40,
      selectionColor: '#b4d5fe',
    });
    expect(result.current.scene).toEqual(expected.scene);
    expect(result.current.width).toEqual(expected.width);
    expect(result.current.height).toEqual(expected.height);
  });

  test('typesets again only when the math or an option’s value changes', () => {
    const math = Tex.parse('x+1');
    const { result, rerender } = renderHook(
      (options: MathSceneOptions) => useMathScene(math, options),
      {
        initialProps: { fontVariations: { wght: 500 } },
        wrapper: ({ children }) => (
          <FontProvider value={stix}>{children}</FontProvider>
        ),
      },
    );
    const first = result.current.scene;
    // A new object with the same values keeps the scene.
    rerender({ fontVariations: { wght: 500 } });
    expect(result.current.scene).toBe(first);
    rerender({ fontVariations: { wght: 600 } });
    expect(result.current.scene).not.toBe(first);
  });

  test('reports the characters the font can’t draw', async () => {
    const base = await loadStixBaseOnly();
    const onMissingGlyph = vi.fn();
    const { result } = renderHook(
      () => useMathScene(Tex.parse('\\theta+1'), { onMissingGlyph }),
      {
        wrapper: ({ children }) => (
          <FontProvider value={base}>{children}</FontProvider>
        ),
      },
    );
    expect(onMissingGlyph).toHaveBeenCalledTimes(1);
    expect(onMissingGlyph).toHaveBeenCalledWith('θ', 'trig-geometry');
    expect([...result.current.missingGlyphs.values()]).toEqual([
      ['θ', 'trig-geometry'],
    ]);
  });

  test('throws a clear error without a font', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useMathScene(Tex.parse('x')))).toThrow(
      'useMathScene needs a font: render it inside a FontDataContext.Provider',
    );
  });
});
