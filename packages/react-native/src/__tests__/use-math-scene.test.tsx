/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { render, renderHook, screen } from '@testing-library/react';

import type * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import { typesetMath } from '@math-blocks/react-common';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import type { MathSceneOptions } from '../use-math-scene';
import { FontProvider } from './font-provider';
import { loadStix, loadStixBaseOnly } from './fonts';

vi.mock('@shopify/react-native-skia', () => import('./skia-mock'));

const { Canvas } = await import('@shopify/react-native-skia');
const { MathView } = await import('../math-view');
const { drawScene } = await import('../draw-scene');
const { useMathScene } = await import('../use-math-scene');

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});

const selection: Editor.Selection = {
  anchor: { path: [], offset: 0 },
  focus: { path: [], offset: 2 },
};

// Draws the scene from useMathScene as MathView draws its own.
const Probe = ({
  math,
  options,
}: {
  readonly math: Editor.types.CharRow;
  readonly options: MathSceneOptions;
}): React.ReactElement => {
  const { scene, width, height } = useMathScene(math, options);
  const placeholders = options.emptyRowPlaceholders ?? 'none';
  return (
    <Canvas style={{ width, height }}>
      {drawScene(scene, {
        placeholders: placeholders === 'none' ? undefined : placeholders,
      })}
    </Canvas>
  );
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
  ])('draws what MathView draws, with %s', (_, tex, options) => {
    const math = Tex.parse(tex);
    const { unmount } = render(
      <FontProvider value={stix}>
        <MathView math={math} {...options} />
      </FontProvider>,
    );
    const fromMathView = screen.getByTestId('canvas').outerHTML;
    unmount();
    render(
      <FontProvider value={stix}>
        <Probe math={math} options={options} />
      </FontProvider>,
    );
    expect(screen.getByTestId('canvas').outerHTML).toEqual(fromMathView);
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
