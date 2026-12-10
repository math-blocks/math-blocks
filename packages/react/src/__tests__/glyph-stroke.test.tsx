/**
 * @vitest-environment jsdom
 */
// The glyphStrokeWidth prop strokes each glyph's outline in its own colour, to
// make thin fonts look bolder. See
// https://github.com/math-blocks/math-blocks/issues/1009.
import fs from 'fs';
import path from 'path';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { render } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { combineFonts, getFontData, parse } from '@math-blocks/opentype';
import type { Font, FontData } from '@math-blocks/opentype';
import { parse as parseTex } from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import MathRenderer from '../math-renderer';
import SceneRenderer from '../scene-renderer';
import { FontDataContext } from '@math-blocks/react-common';

const ASSETS = path.join(__dirname, '../../../../assets');
const SUBSETS = path.join(__dirname, '../../../fonts/subsets');

const loadFont = (...segments: readonly string[]): Promise<Font> =>
  parse(new Blob([fs.readFileSync(path.resolve(ASSETS, ...segments))]));

const b = Editor.builders;

const FONT_SIZE = 60;
const STROKE_WIDTH = 0.02;

let lm: FontData;
let lmBaseOnly: FontData;

beforeAll(async () => {
  lm = getFontData(await loadFont('latinmodern-math.otf'), 'LatinModern');
  // Only the base subset, so characters in other groups are placeholders.
  const base = await loadFont(SUBSETS, 'latin-modern-math', 'base.woff');
  lmBaseOnly = getFontData(combineFonts({ base }), 'LatinModern');
});

const toMarkup = (
  row: Editor.types.CharRow,
  fontData: FontData,
  glyphStrokeWidth?: number,
): string =>
  ReactDOMServer.renderToStaticMarkup(
    <FontDataContext.Provider value={fontData}>
      <MathRenderer
        row={row}
        fontSize={FONT_SIZE}
        glyphStrokeWidth={glyphStrokeWidth}
      />
    </FontDataContext.Provider>,
  );

const renderSvg = (
  element: React.ReactElement,
  fontData: FontData,
): SVGSVGElement => {
  const { container } = render(
    <FontDataContext.Provider value={fontData}>
      {element}
    </FontDataContext.Provider>,
  );
  const svg = container.querySelector('svg');
  if (!svg) {
    throw new Error('No SVG');
  }
  return svg;
};

// The opacity an element's inline style gives it, or null for none.
const inlineOpacity = (element: Element): string | null =>
  (element as SVGElement).style.opacity || null;

// Pending glyphs must be dimmed as a whole: one `opacity` on the element that
// draws both the fill and the stroke, or on a group around them. Opacity on
// the fill and the stroke separately draws the overlap darker.
const expectNoSeparateOpacity = (svg: SVGSVGElement): void => {
  const markup = svg.outerHTML;
  expect(markup).not.toMatch(/fill-opacity|stroke-opacity/);
  expect(markup).not.toMatch(/rgba\(|hsla\(|#[0-9a-f]{8}\b/i);
  for (const element of svg.querySelectorAll('*')) {
    const { style } = element as SVGElement;
    expect(style.fillOpacity).toBe('');
    expect(style.strokeOpacity).toBe('');
  }
};

describe('glyphStrokeWidth', () => {
  describe('when it is off', () => {
    const rows = {
      'a row': parseTex('2x+5=10'),
      'a fraction and a root': parseTex('\\frac{1}{\\sqrt{x}}'),
      'tall delimiters': b.row([
        b.delimited(
          [b.frac([b.char('1')], [b.char('2')])],
          b.char('('),
          b.char(')', true),
        ),
      ]),
    };

    test.each(Object.entries(rows))(
      '%s renders exactly as without the prop',
      (_, row) => {
        const without = toMarkup(row, lm);
        expect(toMarkup(row, lm, 0)).toEqual(without);
        // Rules have a stroke width, but glyphs have no stroke.
        expect(without).not.toMatch(/<(use|path) [^>]*stroke/);
        expect(without).not.toContain('stroke-linejoin');
      },
    );

    test('placeholders render exactly as without the prop', () => {
      const row = parseTex('θ');
      expect(toMarkup(row, lmBaseOnly, 0)).toEqual(toMarkup(row, lmBaseOnly));
    });
  });

  describe('when it is on', () => {
    test('glyphs are stroked in their fill colour', () => {
      const svg = renderSvg(
        <MathRenderer
          row={parseTex('x')}
          fontSize={FONT_SIZE}
          glyphStrokeWidth={STROKE_WIDTH}
        />,
        lm,
      );
      const use = svg.querySelector('use');
      if (!use) {
        throw new Error('No <use>');
      }
      expect(use.getAttribute('stroke')).toEqual('currentColor');
      expect(use.getAttribute('stroke-linejoin')).toEqual('round');
      // The outline is in font units and scaled down to the font size, so the
      // stroke is given in font units too.
      const { unitsPerEm } = lm.font.head;
      expect(Number(use.getAttribute('stroke-width'))).toBeCloseTo(
        STROKE_WIDTH * unitsPerEm,
      );
    });

    test('a coloured glyph is stroked in its colour', () => {
      const x = b.char('x');
      const row = b.row([{ ...x, style: { color: 'red' } }]);
      const svg = renderSvg(
        <MathRenderer
          row={row}
          fontSize={FONT_SIZE}
          glyphStrokeWidth={STROKE_WIDTH}
        />,
        lm,
      );
      const use = svg.querySelector('use');
      expect(use?.getAttribute('fill')).toEqual('red');
      expect(use?.getAttribute('stroke')).toEqual('red');
    });

    test('the outline is drawn half the stroke to the right', () => {
      const translateX = (glyphStrokeWidth?: number): number => {
        const markup = toMarkup(parseTex('x'), lm, glyphStrokeWidth);
        const match = markup.match(/<use [^>]*transform="translate\(([^,]+),/);
        if (!match) {
          throw new Error('No <use>');
        }
        return Number(match[1]);
      };
      expect(translateX(STROKE_WIDTH)).toBeCloseTo(
        translateX() + (STROKE_WIDTH * FONT_SIZE) / 2,
        2,
      );
    });
  });

  // Pending glyphs are dimmed. With a stroke, the stroke overlaps the fill
  // along the outline, so the opacity has to apply to the glyph as a whole.
  describe('pending glyphs', () => {
    test('a <use> glyph has its opacity on the element with the fill and stroke', () => {
      const row = b.row([b.char('x'), b.char('2', true)]);
      const svg = renderSvg(
        <MathRenderer
          row={row}
          fontSize={FONT_SIZE}
          glyphStrokeWidth={STROKE_WIDTH}
        />,
        lm,
      );
      const dimmed = [...svg.querySelectorAll('*')].filter(
        (element) => inlineOpacity(element) !== null,
      );
      expect(dimmed).toHaveLength(1);
      const [use] = dimmed;
      expect(use.tagName).toEqual('use');
      expect(inlineOpacity(use)).toEqual('0.5');
      expect(use.getAttribute('stroke')).toEqual('currentColor');
      expect(use.getAttribute('stroke-width')).not.toBeNull();
      // The <use> draws a definition that has no paint of its own, so the
      // fill and stroke come from the <use> and are dimmed with it.
      const href = use.getAttribute('href')?.slice(1) ?? '';
      const def = svg.querySelector(`[id="${href}"]`);
      expect(def?.tagName).toEqual('path');
      expect(def?.getAttribute('fill')).toBeNull();
      expect(def?.getAttribute('stroke')).toBeNull();
      expect(def?.getAttribute('style')).toBeNull();
      expectNoSeparateOpacity(svg);
    });

    test('an interpolated glyph has its opacity on the <path> with the fill and stroke', () => {
      const context: Typesetter.Context = {
        fontData: lm,
        baseFontSize: FONT_SIZE,
        mathStyle: Typesetter.MathStyle.Display,
        cramped: false,
        renderMode: Typesetter.RenderMode.Static,
        operators: [],
        glyphStrokeWidth: STROKE_WIDTH,
      };
      const scene = Typesetter.typeset(b.row([b.char('x')]), context);
      const { font } = lm;
      const glyphID = font.getGlyphID('(');
      const interpolated: Typesetter.SceneGraph.InterpolatedGlyph = {
        type: 'interpolated',
        x: 0,
        y: 0,
        width: 10,
        amount: 0.5,
        style: {},
        interpolatedGlyph: {
          type: 'InterpolatedGlyph',
          glyphID1: glyphID,
          glyphID2: glyphID,
          amount: 0.5,
          size: FONT_SIZE,
          fontData: lm,
          isDelimiter: true,
          pending: true,
          strokeWidth: STROKE_WIDTH,
          style: {},
        },
      };
      const svg = renderSvg(
        <SceneRenderer
          scene={{
            ...scene,
            content: {
              ...scene.content,
              children: [...scene.content.children, interpolated],
            },
          }}
        />,
        lm,
      );
      const dimmed = [...svg.querySelectorAll('*')].filter(
        (element) => inlineOpacity(element) !== null,
      );
      expect(dimmed).toHaveLength(1);
      const [path] = dimmed;
      expect(path.tagName).toEqual('path');
      expect(path.getAttribute('d')).not.toBeNull();
      expect(path.getAttribute('stroke')).toEqual('currentColor');
      expect(path.getAttribute('stroke-width')).not.toBeNull();
      expectNoSeparateOpacity(svg);
    });

    test('a placeholder has its opacity on the group around its box and mark', () => {
      const row = b.row([b.char('x'), b.char('θ', true)]);
      const svg = renderSvg(
        <MathRenderer
          row={row}
          fontSize={FONT_SIZE}
          glyphStrokeWidth={STROKE_WIDTH}
        />,
        lmBaseOnly,
      );
      const dimmed = [...svg.querySelectorAll('*')].filter(
        (element) => inlineOpacity(element) !== null,
      );
      expect(dimmed).toHaveLength(1);
      const [group] = dimmed;
      expect(group.tagName).toEqual('g');
      const rect = group.querySelector('rect');
      const mark = group.querySelector('path');
      // The box's outline is thickened by the glyph stroke and the "?" is
      // stroked, both inside the dimmed group, which has no opacity of their
      // own.
      const ruleWidth =
        FONT_SIZE * lmBaseOnly.font.math.constants.fractionRuleThickness;
      expect(Number(rect?.getAttribute('stroke-width'))).toBeCloseTo(
        ruleWidth + STROKE_WIDTH * FONT_SIZE,
      );
      expect(mark?.getAttribute('stroke')).toEqual('currentColor');
      expect(rect && inlineOpacity(rect)).toBeNull();
      expect(mark && inlineOpacity(mark)).toBeNull();
      expectNoSeparateOpacity(svg);
    });

    test('a pending tall delimiter is dimmed as a whole', () => {
      const row = b.row([
        b.delimited(
          [b.frac([b.char('1')], [b.char('2')])],
          b.char('('),
          b.char(')', true),
        ),
      ]);
      const svg = renderSvg(
        <MathRenderer
          row={row}
          fontSize={FONT_SIZE}
          glyphStrokeWidth={STROKE_WIDTH}
        />,
        lm,
      );
      const dimmed = [...svg.querySelectorAll('*')].filter(
        (element) => inlineOpacity(element) !== null,
      );
      expect(dimmed).toHaveLength(1);
      expect(dimmed[0].getAttribute('stroke')).toEqual('currentColor');
      expectNoSeparateOpacity(svg);
    });

    test('a pending glyph assembly is dimmed as a whole', () => {
      // Fractions nested deeply enough that the parentheses are built from
      // Latin Modern's glyph assembly, a group of overlapping parts.
      let content: Editor.types.CharNode[] = [b.char('1')];
      for (let i = 0; i < 6; i++) {
        content = [
          b.frac([b.char('1')], [b.char('1'), b.char('+'), ...content]),
        ];
      }
      const row = b.row([b.delimited(content, b.char('('), b.char(')', true))]);
      const svg = renderSvg(
        <MathRenderer
          row={row}
          fontSize={FONT_SIZE}
          glyphStrokeWidth={STROKE_WIDTH}
        />,
        lm,
      );
      const dimmed = [...svg.querySelectorAll('*')].filter(
        (element) => inlineOpacity(element) !== null,
      );
      expect(dimmed).toHaveLength(1);
      const [group] = dimmed;
      expect(group.tagName).toEqual('g');
      // The parts are stroked, inside the dimmed group, and have no opacity
      // of their own, so their overlaps aren't drawn darker.
      const parts = [...group.querySelectorAll('use')];
      expect(parts.length).toBeGreaterThan(1);
      for (const part of parts) {
        expect(part.getAttribute('stroke')).toEqual('currentColor');
        expect(inlineOpacity(part)).toBeNull();
      }
      expectNoSeparateOpacity(svg);
    });
  });
});
