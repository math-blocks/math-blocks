import type { Path } from '@math-blocks/opentype';

import * as Layout from '../layout';

import type { Glyph, HBox, InterpolatedGlyph, Node } from '../types';

// A horizontal span of ink and how low it reaches. `bottom` is measured up
// from the baseline of the box the span was collected from, so ink below the
// baseline has a negative `bottom`.
type InkSpan = {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
};

type Point = { readonly x: number; readonly y: number };

const contentNodes = (box: HBox): readonly Node[] => {
  const { content } = box;
  switch (content.type) {
    case 'static':
      return content.nodes;
    case 'cursor':
      return [...content.left, ...content.right];
    case 'selection':
      return [...content.left, ...content.selection, ...content.right];
  }
};

const glyphSpan = (glyph: Glyph, x: number): InkSpan => {
  if (glyph.placeholder) {
    return {
      left: x,
      right: x + Layout.getWidth(glyph),
      bottom: -Layout.getDepth(glyph),
    };
  }
  return {
    left: x + Layout.getCharBearingX(glyph),
    right: x + Layout.getCharBearingX(glyph) + Layout.getCharWidth(glyph),
    bottom: -Layout.getCharDepth(glyph),
  };
};

/**
 * Collects the ink spans of the glyphs in `box`, with `x` measured from the
 * box's left edge. Glyphs use their outlines' bounding boxes, so a row's
 * minimum height and depth (added in dynamic render mode) don't count as ink.
 * Nested vertical boxes, such as fractions, count as one span covering the
 * whole box.
 */
const collectInk = (box: HBox, x0: number, shiftUp: number): InkSpan[] => {
  const spans: InkSpan[] = [];
  let x = x0;
  for (const node of contentNodes(box)) {
    switch (node.type) {
      case 'Glyph': {
        const span = glyphSpan(node, x);
        spans.push({ ...span, bottom: span.bottom + shiftUp });
        break;
      }
      case 'InterpolatedGlyph':
      case 'VBox':
      case 'HRule':
        spans.push({
          left: x,
          right: x + Layout.getWidth(node),
          bottom: shiftUp - Layout.getDepth(node),
        });
        break;
      case 'HBox':
        spans.push(...collectInk(node, x, shiftUp - node.shift));
        break;
      case 'Kern':
        break;
    }
    x += Layout.getWidth(node);
  }
  return spans;
};

const CURVE_STEPS = 8;

// Flattens a glyph's outline into polylines, one per contour, in font units.
const flatten = (path: Path): Point[][] => {
  const contours: Point[][] = [];
  let current: Point[] = [];
  let pen: Point = { x: 0, y: 0 };
  for (const cmd of path) {
    switch (cmd.type) {
      case 'M':
        if (current.length > 1) {
          contours.push(current);
        }
        pen = { x: cmd.x, y: cmd.y };
        current = [pen];
        break;
      case 'L':
        pen = { x: cmd.x, y: cmd.y };
        current.push(pen);
        break;
      case 'Q':
        for (let i = 1; i <= CURVE_STEPS; i++) {
          const t = i / CURVE_STEPS;
          const u = 1 - t;
          current.push({
            x: u * u * pen.x + 2 * u * t * cmd.x1 + t * t * cmd.x,
            y: u * u * pen.y + 2 * u * t * cmd.y1 + t * t * cmd.y,
          });
        }
        pen = { x: cmd.x, y: cmd.y };
        break;
      case 'C':
        for (let i = 1; i <= CURVE_STEPS; i++) {
          const t = i / CURVE_STEPS;
          const u = 1 - t;
          current.push({
            x:
              u * u * u * pen.x +
              3 * u * u * t * cmd.x1 +
              3 * u * t * t * cmd.x2 +
              t * t * t * cmd.x,
            y:
              u * u * u * pen.y +
              3 * u * u * t * cmd.y1 +
              3 * u * t * t * cmd.y2 +
              t * t * t * cmd.y,
          });
        }
        pen = { x: cmd.x, y: cmd.y };
        break;
      case 'Z':
        if (current.length > 0) {
          current.push(current[0]);
        }
        break;
    }
  }
  if (current.length > 1) {
    contours.push(current);
  }
  return contours;
};

// The surd's outline in font units, or null if it has none (a placeholder).
const surdOutline = (
  surd: Glyph | InterpolatedGlyph,
): { contours: Point[][]; scale: number } | null => {
  const { font } = surd.fontData;
  const scale = surd.size / font.head.unitsPerEm;
  if (surd.type === 'Glyph') {
    if (surd.placeholder) {
      return null;
    }
    return { contours: flatten(font.getGlyph(surd.glyphID).path), scale };
  }
  // Interpolated glyphs have outlines with the same structure, so their
  // flattened points line up one to one.
  const contours1 = flatten(font.getGlyph(surd.glyphID1).path);
  const contours2 = flatten(font.getGlyph(surd.glyphID2).path);
  const t = surd.amount;
  const contours = contours1.map((contour, i) =>
    contour.map((p, j) => {
      const q = contours2[i]?.[j] ?? p;
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    }),
  );
  return { contours, scale };
};

// The highest point of the outline between x = left and x = right, or null
// if the outline doesn't reach into that range.
const topWithin = (
  contours: readonly Point[][],
  left: number,
  right: number,
): number | null => {
  let top: number | null = null;
  const consider = (y: number): void => {
    top = top === null ? y : Math.max(top, y);
  };
  for (const contour of contours) {
    for (let i = 1; i < contour.length; i++) {
      const p = contour[i - 1];
      const q = contour[i];
      const lo = Math.max(left, Math.min(p.x, q.x));
      const hi = Math.min(right, Math.max(p.x, q.x));
      if (lo > hi) {
        continue;
      }
      if (p.x === q.x) {
        consider(Math.max(p.y, q.y));
        continue;
      }
      const yAt = (x: number): number =>
        p.y + ((x - p.x) * (q.y - p.y)) / (q.x - p.x);
      consider(yAt(lo));
      consider(yAt(hi));
    }
  }
  return top;
};

/**
 * Returns how far the degree has to be raised so that none of its ink sits
 * lower than `gap` above the surd's ink beneath it. Returns 0 when the degree
 * already clears the surd.
 *
 * `degreeX` and `surdX` are the left edges of the degree and the surd within
 * the root. `degreeShift` and `surdShift` are their shifts (positive is down).
 */
export const degreeClearance = (
  degree: HBox,
  degreeX: number,
  degreeShift: number,
  surdBox: HBox,
  surdX: number,
  surdShift: number,
  gap: number,
): number => {
  const [surd] = contentNodes(surdBox);
  if (!surd || (surd.type !== 'Glyph' && surd.type !== 'InterpolatedGlyph')) {
    return 0;
  }
  const outline = surdOutline(surd);
  if (!outline) {
    return 0;
  }
  const { contours, scale } = outline;

  let raise = 0;
  for (const span of collectInk(degree, degreeX, -degreeShift)) {
    // Convert the span to the surd's font units.
    const top = topWithin(
      contours,
      (span.left - surdX) / scale,
      (span.right - surdX) / scale,
    );
    if (top === null) {
      continue;
    }
    const surdTop = top * scale - surdShift;
    raise = Math.max(raise, surdTop + gap - span.bottom);
  }
  return raise;
};
