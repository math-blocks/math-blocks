/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { render, screen } from '@testing-library/react';

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react-common';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import { loadStix, loadStixBaseOnly } from './fonts';

// Skia's Canvas needs a native module or CanvasKit, so it's mocked to keep
// what drawScene returns, which the tests check, without drawing it. The
// drawing itself is checked in draw-scene.test.tsx.
vi.mock('@shopify/react-native-skia', async () => {
  const React = await import('react');
  // A component that renders an element named `name`, so that the tests can
  // find what was drawn.
  const element = (name: string): React.FC<{ children?: React.ReactNode }> => {
    const Component: React.FC<{ children?: React.ReactNode }> = ({
      children,
    }) => React.createElement(name, null, children);
    Component.displayName = name;
    return Component;
  };
  return {
    Canvas: ({
      children,
      style,
    }: {
      children?: React.ReactNode;
      style?: { width: number; height: number };
    }) => (
      <div
        data-testid="canvas"
        data-width={style?.width}
        data-height={style?.height}
      >
        {children}
      </div>
    ),
    Group: element('sk-group'),
    Path: element('sk-path'),
    Line: element('sk-line'),
    Rect: element('sk-rect'),
    RoundedRect: element('sk-rounded-rect'),
    DashPathEffect: element('sk-dash'),
    Paint: element('sk-paint'),
    vec: (x: number, y: number) => ({ x, y }),
    Skia: {
      PathBuilder: {
        Make: () => {
          const builder = {
            moveTo: () => builder,
            lineTo: () => builder,
            cubicTo: () => builder,
            quadTo: () => builder,
            close: () => builder,
            build: () => ({}),
          };
          return builder;
        },
      },
    },
  };
});

const { MathRenderer } = await import('../math-renderer');

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});

// In this repository, react-common's types use React 18's, from its own
// project, so its Provider can't take React 19 children. An app that installs
// the packages has one React, so this is only needed here.
const FontProvider = FontDataContext.Provider as unknown as React.FC<{
  readonly value: FontData;
  readonly children: React.ReactNode;
}>;

const renderWithFont = (
  element: React.ReactElement,
  fontData: FontData = stix,
): ReturnType<typeof render> =>
  render(<FontProvider value={fontData}>{element}</FontProvider>);

describe('MathRenderer', () => {
  test('is an image labelled with the TeX of the math', () => {
    renderWithFont(<MathRenderer row={Tex.parse('\\frac{1}{2}+x')} />);
    const image = screen.getByRole('img');
    expect(image).toHaveAccessibleName('\\frac{1}{2}+x');
    expect(image).toContainElement(screen.getByTestId('canvas'));
  });

  test('aria-hidden hides it from screen readers', () => {
    renderWithFont(
      <MathRenderer row={Tex.parse('x+1')} aria-hidden={true} testID="math" />,
    );
    expect(screen.queryByRole('img')).toBeNull();
    const view = screen.getByTestId('math');
    expect(view).toHaveAttribute('aria-hidden', 'true');
    expect(view).not.toHaveAttribute('aria-label');
  });

  test('the view and canvas are the size of the scene', () => {
    const row = Tex.parse('x^2');
    renderWithFont(<MathRenderer row={row} fontSize={40} testID="math" />);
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
    const { unmount } = renderWithFont(
      <MathRenderer row={row} fontSize={20} />,
    );
    const small = Number(screen.getByTestId('canvas').dataset.width);
    unmount();
    renderWithFont(<MathRenderer row={row} fontSize={80} />);
    const large = Number(screen.getByTestId('canvas').dataset.width);
    expect(large).toBeGreaterThan(small * 3);
  });

  test('keeps its own style', () => {
    renderWithFont(
      <MathRenderer
        row={Tex.parse('x')}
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
    expect(() => render(<MathRenderer row={Tex.parse('x')} />)).toThrow(
      'MathRenderer needs a font: render it inside a FontDataContext.Provider',
    );
  });

  describe('onMissingGlyph', () => {
    test('reports each character the font can’t draw once', async () => {
      const base = await loadStixBaseOnly();
      const onMissingGlyph = vi.fn();
      const { rerender } = renderWithFont(
        <MathRenderer
          row={Tex.parse('\\theta+\\theta')}
          onMissingGlyph={onMissingGlyph}
        />,
        base,
      );
      expect(onMissingGlyph).toHaveBeenCalledTimes(1);
      expect(onMissingGlyph).toHaveBeenCalledWith('θ', 'trig-geometry');

      // Rendering the same math again doesn't report it again.
      rerender(
        <FontProvider value={base}>
          <MathRenderer
            row={Tex.parse('\\theta+\\theta')}
            onMissingGlyph={onMissingGlyph}
          />
        </FontProvider>,
      );
      expect(onMissingGlyph).toHaveBeenCalledTimes(1);
    });

    test('isn’t called when every character can be drawn', () => {
      const onMissingGlyph = vi.fn();
      renderWithFont(
        <MathRenderer row={Tex.parse('x+1')} onMissingGlyph={onMissingGlyph} />,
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
    const { container, rerender } = renderWithFont(<MathRenderer row={row} />);
    const without = container.querySelectorAll('sk-rect').length;
    rerender(
      <FontProvider value={stix}>
        <MathRenderer row={row} selection={selection} />
      </FontProvider>,
    );
    expect(container.querySelectorAll('sk-rect').length).toBeGreaterThan(
      without,
    );
  });
});
