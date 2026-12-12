/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { render, screen } from '@testing-library/react';

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import { FontProvider } from './font-provider';
import { loadStix, loadStixBaseOnly } from './fonts';

vi.mock('@shopify/react-native-skia', () => import('./skia-mock'));

const { MathView } = await import('../math-view');

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});

const renderWithFont = (
  element: React.ReactElement,
  fontData: FontData = stix,
): ReturnType<typeof render> =>
  render(<FontProvider value={fontData}>{element}</FontProvider>);

describe('MathView', () => {
  test('is an image labelled with the TeX of the math', () => {
    renderWithFont(<MathView math={Tex.parse('\\frac{1}{2}+x')} />);
    const image = screen.getByRole('img');
    expect(image).toHaveAccessibleName('\\frac{1}{2}+x');
    expect(image).toContainElement(screen.getByTestId('canvas'));
  });

  test('aria-hidden hides it from screen readers', () => {
    renderWithFont(
      <MathView math={Tex.parse('x+1')} aria-hidden={true} testID="math" />,
    );
    expect(screen.queryByRole('img')).toBeNull();
    const view = screen.getByTestId('math');
    expect(view).toHaveAttribute('aria-hidden', 'true');
    expect(view).not.toHaveAttribute('aria-label');
  });

  test('the view and canvas are the size of the scene', () => {
    const row = Tex.parse('x^2');
    renderWithFont(<MathView math={row} fontSize={40} testID="math" />);
    const scene = Typesetter.typeset(row, {
      fontData: stix,
      baseFontSize: 40,
      mathStyle: Typesetter.MathStyle.Display,
      cramped: false,
      renderMode: Typesetter.RenderMode.Static,
      operators: Tex.operators,
    });
    const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
    const canvas = screen.getByTestId('canvas');
    expect(canvas).toHaveAttribute('data-width', String(width));
    expect(canvas).toHaveAttribute('data-height', String(height));
    expect(screen.getByTestId('math')).toHaveStyle({
      width: `${width}px`,
      height: `${height}px`,
    });
  });

  test('a larger font size makes a larger canvas', () => {
    const row = Tex.parse('x');
    const { unmount } = renderWithFont(<MathView math={row} fontSize={20} />);
    const small = Number(screen.getByTestId('canvas').dataset.width);
    unmount();
    renderWithFont(<MathView math={row} fontSize={80} />);
    const large = Number(screen.getByTestId('canvas').dataset.width);
    expect(large).toBeGreaterThan(small * 3);
  });

  test('reports its size and baseline, and again when they change', () => {
    const onLayoutMetrics = vi.fn();
    const { rerender } = renderWithFont(
      <MathView
        math={Tex.parse('\\frac{1}{y}')}
        fontSize={40}
        onLayoutMetrics={onLayoutMetrics}
      />,
    );
    const scene = Typesetter.typeset(Tex.parse('\\frac{1}{y}'), {
      fontData: stix,
      baseFontSize: 40,
      mathStyle: Typesetter.MathStyle.Display,
      cramped: false,
      renderMode: Typesetter.RenderMode.Static,
      operators: Tex.operators,
    });
    expect(onLayoutMetrics).toHaveBeenCalledTimes(1);
    expect(onLayoutMetrics).toHaveBeenCalledWith({
      ...Typesetter.SceneGraph.getSceneSize(scene),
      baseline: Typesetter.SceneGraph.getSceneBaseline(scene),
    });
    const [{ height, baseline }] = onLayoutMetrics.mock.calls[0];
    // The denominator is below the baseline.
    expect(baseline).toBeLessThan(height * 0.75);

    // The same math, with a new callback, isn't reported again.
    const next = vi.fn();
    rerender(
      <FontProvider value={stix}>
        <MathView
          math={Tex.parse('\\frac{1}{y}')}
          fontSize={40}
          onLayoutMetrics={next}
        />
      </FontProvider>,
    );
    expect(next).not.toHaveBeenCalled();

    rerender(
      <FontProvider value={stix}>
        <MathView math={Tex.parse('x')} fontSize={40} onLayoutMetrics={next} />
      </FontProvider>,
    );
    expect(next).toHaveBeenCalledTimes(1);
  });

  test('keeps its own style', () => {
    renderWithFont(
      <MathView
        math={Tex.parse('x')}
        style={{ backgroundColor: 'rgb(255, 0, 0)' }}
        testID="math"
      />,
    );
    expect(screen.getByTestId('math')).toHaveStyle({
      backgroundColor: 'rgb(255, 0, 0)',
    });
  });

  test('throws a clear error without a font', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<MathView math={Tex.parse('x')} />)).toThrow(
      'MathView needs a font: render it inside a FontDataContext.Provider',
    );
  });

  describe('onMissingGlyph', () => {
    test('reports each character the font can’t draw once', async () => {
      const base = await loadStixBaseOnly();
      const onMissingGlyph = vi.fn();
      const { rerender } = renderWithFont(
        <MathView
          math={Tex.parse('\\theta+\\theta')}
          onMissingGlyph={onMissingGlyph}
        />,
        base,
      );
      expect(onMissingGlyph).toHaveBeenCalledTimes(1);
      expect(onMissingGlyph).toHaveBeenCalledWith('θ', 'trig-geometry');

      // Rendering the same math again doesn't report it again.
      rerender(
        <FontProvider value={base}>
          <MathView
            math={Tex.parse('\\theta+\\theta')}
            onMissingGlyph={onMissingGlyph}
          />
        </FontProvider>,
      );
      expect(onMissingGlyph).toHaveBeenCalledTimes(1);
    });

    test('isn’t called when every character can be drawn', () => {
      const onMissingGlyph = vi.fn();
      renderWithFont(
        <MathView math={Tex.parse('x+1')} onMissingGlyph={onMissingGlyph} />,
      );
      expect(onMissingGlyph).not.toHaveBeenCalled();
    });
  });

  test('draws the selection it’s given', () => {
    const row = Editor.builders.row([
      Editor.builders.char('a'),
      Editor.builders.char('b'),
    ]);
    const selection: Editor.Selection = {
      anchor: { path: [], offset: 0 },
      focus: { path: [], offset: 2 },
    };
    const { container, rerender } = renderWithFont(<MathView math={row} />);
    const without = container.querySelectorAll('sk-rect').length;
    rerender(
      <FontProvider value={stix}>
        <MathView math={row} selection={selection} />
      </FontProvider>,
    );
    expect(container.querySelectorAll('sk-rect').length).toBeGreaterThan(
      without,
    );
  });
});
