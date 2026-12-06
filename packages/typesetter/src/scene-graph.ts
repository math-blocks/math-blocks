import { UnreachableCaseError } from '@math-blocks/core';

import * as Layout from './layout';
import * as types from './types';

import type { FontData } from '@math-blocks/opentype';

type Style = {
  readonly fill?: string;
  readonly stroke?: string;
};

type Common = {
  readonly id?: number;
  readonly style: Style;
  readonly key?: string;
  readonly className?: string;
};

export type Group = {
  readonly type: 'group';
  // pen position of the group within its parent
  readonly x: number;
  readonly y: number;
  // `bounds` includes height and depth which is even information to compute
  // the bounding box of the group in `findIntersections`.
  readonly bounds: types.Dim;
  readonly children: readonly Node[];
  // Dims the whole group, as for a pending delimiter built from a glyph
  // assembly.
  readonly pending?: boolean;
} & Common;

export type Glyph = {
  readonly type: 'char';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly glyph: types.Glyph;
} & Common;

export type InterpolatedGlyph = {
  readonly type: 'interpolated';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly interpolatedGlyph: types.InterpolatedGlyph;
  readonly amount: number;
} & Common;

export type Line = {
  readonly type: 'line';
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly thickness: number;
} & Common;

export type Rect = {
  readonly type: 'rect';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fill?: string;
  readonly stroke?: string;
  readonly flag?: 'start' | 'end';
  // Set on the placeholder drawn in an empty row (see the typesetter Context's
  // emptyRowPlaceholders). It's 'active' in the row the cursor is in, when
  // the active placeholder is shown, and 'idle' otherwise. The renderer picks
  // how to draw it, so the rect has no fill or stroke of its own.
  readonly placeholder?: 'idle' | 'active';
} & Common;

export type Node = Group | Glyph | InterpolatedGlyph | Line | Rect;

export type Point = {
  readonly x: number;
  readonly y: number;
};

const processHRule = (hrule: types.HRule, loc: Point): Node => {
  const advance = Layout.getWidth(hrule);
  return {
    type: 'line',
    x1: loc.x,
    y1: loc.y,
    x2: loc.x + advance,
    y2: loc.y,
    thickness: hrule.thickness,
    style: {
      stroke: hrule.style.color,
    },
    id: hrule.id,
  };
};

const processGlyph = (glyph: types.Glyph, loc: Point): Node => {
  return {
    type: 'char',
    x: loc.x,
    y: loc.y,
    width: Layout.getWidth(glyph),
    glyph: glyph,
    style: {
      fill: glyph.style.color,
    },
    id: glyph.id,
  };
};

const processInterpolatedGlyph = (
  interpolatedGlyph: types.InterpolatedGlyph,
  loc: Point,
): Node => {
  return {
    type: 'interpolated',
    x: loc.x,
    y: loc.y,
    width: Layout.getWidth(interpolatedGlyph),
    interpolatedGlyph,
    amount: interpolatedGlyph.amount,
    style: {
      fill: interpolatedGlyph.style.color,
    },
    id: interpolatedGlyph.id,
  };
};

/**
 * Where the cursor is, in the scene's coordinates (the same ones as its
 * layers, with y pointing down from the top of the scene).
 *
 * For a collapsed selection it's the caret. For a selection that spans some
 * nodes it's a caret-sized box at the selection's focus, the end that moves
 * when the selection is extended, so that it can be scrolled into view.
 */
export type CursorBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type LayoutCursor = {
  readonly parent: number;
  readonly prev: number;
  readonly next: number;
  readonly selection: boolean;
};

const CURSOR_WIDTH = 1;

// The cursor in an empty row with a placeholder is drawn inside the
// placeholder, near its left edge, and is shorter than the placeholder, so
// that it doesn't touch its outline. These are the gaps between the cursor and
// the placeholder's edges, as fractions of its width and height, with
// minimums in pixels for small placeholders, e.g. in a subscript.
const PLACEHOLDER_CURSOR_INSET_X = 0.15;
const PLACEHOLDER_CURSOR_MIN_INSET_X = 3;
const PLACEHOLDER_CURSOR_INSET_Y = 0.12;
const PLACEHOLDER_CURSOR_MIN_INSET_Y = 2;

type Box = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

// The cursor inside the placeholder `rect`.
const getPlaceholderCursor = (rect: Box): Box => {
  const insetX = Math.max(
    PLACEHOLDER_CURSOR_MIN_INSET_X,
    rect.width * PLACEHOLDER_CURSOR_INSET_X,
  );
  const insetY = Math.max(
    PLACEHOLDER_CURSOR_MIN_INSET_Y,
    rect.height * PLACEHOLDER_CURSOR_INSET_Y,
  );
  return {
    x: rect.x + insetX - CURSOR_WIDTH / 2,
    y: rect.y + insetY,
    width: CURSOR_WIDTH,
    height: rect.height - 2 * insetY,
  };
};

type PlaceholderBox = types.HBox & {
  readonly emptyRowPlaceholder: types.EmptyRowPlaceholder;
};

const isPlaceholderBox = (node: types.Node): node is PlaceholderBox =>
  node.type === 'HBox' && node.emptyRowPlaceholder !== undefined;

// Returns the selection highlight for a row whose `selected` nodes follow its
// `left` nodes. It's one rectangle covering all of the selected nodes, in the
// row's coordinates with its origin on the baseline. It's never shorter than
// the cursor, which spans `ascent` above the baseline and `cursorHeight` in
// all, so that short content, e.g. a '-', still gets a full-height highlight.
// It's filled with `color`.
const makeSelectionRect = (
  left: readonly types.Node[],
  selected: readonly types.Node[],
  ascent: number,
  cursorHeight: number,
  color: string,
): Rect => {
  // `getHeight` and `getDepth` include each node's shift, e.g. the
  // axis-height shift of a fraction.
  const top = Math.min(
    -ascent,
    ...selected.map((node) => -Layout.getHeight(node)),
  );
  const bottom = Math.max(
    cursorHeight - ascent,
    ...selected.map((node) => Layout.getDepth(node)),
  );
  return {
    type: 'rect',
    x: Layout.hlistWidth(left),
    y: top,
    width: Layout.hlistWidth(selected),
    height: bottom - top,
    fill: color,
    stroke: 'none',
    style: {},
  };
};

const processHBox = (box: types.HBox, loc: Point, context: Context): Group => {
  const pen = { x: 0, y: 0 };

  const children: Node[] = [];

  const hasSelection = !context.inSelection && box.content.type === 'selection';

  const {
    layer,
    fontData: { font },
  } = context;
  const { fontSize } = box;
  const parenMetrics = font.getGlyphMetrics(font.getGlyphID(')'));
  // This assumes that parenMetrics.height < font.head.unitsPerEm
  const overshoot = (font.head.unitsPerEm - parenMetrics.height) / 2;

  // The cursor spans `ascent` above the baseline and `cursorHeight` in all. A
  // glyph stroke makes glyphs taller by half the stroke at the top and at the
  // bottom, so the cursor grows by the same amount.
  const stroke = context.glyphStrokeWidth * fontSize;
  const ascent =
    ((parenMetrics.bearingY + overshoot) * fontSize) / font.head.unitsPerEm +
    stroke / 2;
  const cursorHeight = fontSize + stroke;
  // Cancel lines are rules, as thick as a fraction bar: the font's rule
  // thickness, plus the glyph stroke to match the stroked glyphs they cross.
  // See Layout.ruleThickness.
  const cancelThickness =
    fontSize * font.math.constants.fractionRuleThickness + stroke;
  // How far a cancel line reaches past the top and bottom of what it
  // strikes out.
  const cancelOvershoot = 0.06 * fontSize;
  // Only rows with cancel lines need it, so it's looked up the first time
  // one is drawn.
  let digitHeight: number | undefined;
  const getDigitHeight = (): number =>
    (digitHeight ??= Layout.getDigitMetrics(font).top * fontSize + stroke / 2);

  const debugStyle = {
    fill: 'none',
    stroke: 'red',
  };

  // Each cancel region has its own ID. This allows us to have two cancel
  // regions side-by-side without them being merged into one.
  type CancelRegion = {
    id: number;
    xMin: number;
    yMin: number;
    xMax: number;
    yMax: number;
  };

  let cancelRegion: CancelRegion | null = null;

  const sections = [];
  if (box.content.type === 'static') {
    sections.push(box.content.nodes);
  } else if (box.content.type === 'cursor') {
    sections.push(box.content.left);
    sections.push(box.content.right);
  } else {
    sections.push(box.content.left);
    sections.push(box.content.selection);
    sections.push(box.content.right);
  }

  // Records where the cursor is, or the selection's focus. It's recorded on
  // the content layer, whether or not the cursor is drawn, so that the editor
  // can scroll to it.
  const recordCursor = (x: number): void => {
    context.cursor?.record({
      x: context.origin.x + x - CURSOR_WIDTH / 2,
      y: context.origin.y + pen.y - ascent,
      width: CURSOR_WIDTH,
      height: cursorHeight,
    });
  };

  // Whether the cursor is in an empty row with a placeholder. The cursor is
  // then drawn inside the placeholder, on the content layer, so that it's in
  // front of the placeholder's fill.
  const cursorInPlaceholder =
    box.content.type === 'cursor' &&
    !context.inSelection &&
    sections.some((section) => section.some(isPlaceholderBox));

  sections.forEach((section, index) => {
    if (layer === 'content' && !context.inSelection && !cursorInPlaceholder) {
      if (box.content.type === 'cursor' && index === 1) {
        recordCursor(pen.x);
      } else if (hasSelection) {
        // The selection is sections[1]. Its focus is at its start or its end.
        const focusIndex = context.selectionFocus === 'start' ? 1 : 2;
        if (index === focusIndex) {
          recordCursor(pen.x);
        }
      }
    }

    // There should only be two sections max.  If there are two sections
    // then we should draw a cursor in between the two of them.
    if (
      index === 1 &&
      !hasSelection &&
      !context.inSelection &&
      !cursorInPlaceholder &&
      context.showCursor &&
      layer === 'selection'
    ) {
      // Draw the cursor.
      children.push({
        type: 'rect',
        x: pen.x - CURSOR_WIDTH / 2,
        y: pen.y - ascent,
        width: CURSOR_WIDTH,
        height: cursorHeight,
        style: {},
        className: 'blink',
        // We give the cursor rect a unique key whenever we re-render
        // the scene-graph so that it's always visible when moving the
        // cursor.
        key: Math.random().toString(),
      });
    }

    section.forEach((node) => {
      // We've encountered a new cancel id or no cancel id.  Finalize the
      // current cancel region and reset for the next one.
      if (
        cancelRegion &&
        cancelRegion.id !== node.style.cancel &&
        layer === 'content'
      ) {
        children.push({
          type: 'line',
          x1: cancelRegion.xMin,
          y1: cancelRegion.yMax,
          x2: cancelRegion.xMax,
          y2: cancelRegion.yMin,
          thickness: cancelThickness,
          style: {},
        });
        cancelRegion = null;
      }
      // If the node has a cancel id, continue the current cancel region
      // or start a new one if there isn't one.
      if (typeof node.style.cancel === 'number' && layer == 'content') {
        // The line spans what it strikes out, at least as tall as a digit so
        // that a short letter like `x` gets as long a line as `3`, and a
        // little more at each end. It crosses the glyphs without reaching a
        // fraction bar or the row above or below.
        const yMin =
          -Math.max(Layout.getHeight(node), getDigitHeight()) - cancelOvershoot;
        const yMax = Layout.getDepth(node) + cancelOvershoot;

        if (!cancelRegion) {
          cancelRegion = {
            id: node.style.cancel,
            xMin: pen.x,
            xMax: pen.x,
            yMin,
            yMax,
          };
        } else {
          cancelRegion.yMin = Math.min(cancelRegion.yMin, yMin);
          cancelRegion.yMax = Math.max(cancelRegion.yMax, yMax);
        }
      }

      const advance = Layout.getWidth(node);
      const height = Layout.getHeight(node);
      const depth = Layout.getDepth(node);

      if (isPlaceholderBox(node)) {
        const { margin } = node.emptyRowPlaceholder;
        const rect: Box = {
          x: pen.x + margin,
          y: pen.y + node.shift - node.height,
          width: advance - 2 * margin,
          height: node.height + node.depth,
        };
        const cursor = cursorInPlaceholder ? getPlaceholderCursor(rect) : null;
        if (layer === 'content') {
          children.push({
            type: 'rect',
            ...rect,
            placeholder:
              cursor && context.showActivePlaceholder ? 'active' : 'idle',
            style: {},
          });
          if (cursor) {
            context.cursor?.record({
              ...cursor,
              x: context.origin.x + cursor.x,
              y: context.origin.y + cursor.y,
            });
            if (context.showCursor) {
              children.push({
                type: 'rect',
                ...cursor,
                style: {},
                className: 'blink',
                // See the cursor drawn on the selection layer.
                key: Math.random().toString(),
              });
            }
          }
        }
        if (layer === 'debug') {
          children.push({
            type: 'rect',
            x: pen.x,
            y: pen.y - height,
            width: advance,
            height: depth + height,
            style: debugStyle,
          });
        }
        if (layer === 'hitboxes') {
          // A click anywhere in the placeholder's box, from the top of the
          // row to its bottom, puts the cursor at the start of the row, as a
          // click on the padding at the start of a numerator does.
          children.push({
            type: 'rect',
            flag: 'start',
            x: pen.x,
            y: pen.y - box.height,
            width: advance,
            height: box.depth + box.height,
            style: debugStyle,
          });
        }
        pen.x += advance;
        return;
      }

      switch (node.type) {
        case 'HBox':
        case 'VBox': {
          const child = _processBox(
            node,
            { x: pen.x, y: pen.y + node.shift },
            {
              ...context,
              inSelection: context.inSelection || hasSelection,
            },
          );

          // We always have to include child groups regardless of the
          // layer.  TODO: drop this once we flatten the scene graph.
          children.push(child);

          if (layer === 'debug') {
            children.push({
              type: 'rect',
              id: node.id,
              x: pen.x,
              y: pen.y - height,
              width: advance,
              height: depth + height,
              style: debugStyle,
            });
          }

          break;
        }
        case 'HRule': {
          const child = processHRule(node, pen);
          if (layer === 'content') {
            children.push(child);
          }
          break;
        }
        case 'Glyph': {
          const child = processGlyph(node, pen);

          if (layer === 'content') {
            children.push(child);
          }

          if (layer === 'debug') {
            children.push({
              type: 'rect',
              id: node.id,
              x: pen.x,
              y: pen.y - height,
              width: advance,
              height: depth + height,
              style: debugStyle,
            });
          }

          if (layer === 'hitboxes') {
            // TODO: do a second pass on the hitboxes to expand them
            // to their full height
            children.push({
              type: 'rect',
              id: node.id,
              x: pen.x,
              y: pen.y - height,
              width: advance,
              height: depth + height,
              style: debugStyle,
            });
          }

          break;
        }
        case 'InterpolatedGlyph': {
          const child = processInterpolatedGlyph(node, pen);

          if (layer === 'content') {
            children.push(child);
          }

          if (layer === 'debug') {
            children.push({
              type: 'rect',
              id: node.id,
              x: pen.x,
              y: pen.y - height,
              width: advance,
              height: depth + height,
              style: debugStyle,
            });
          }

          if (layer === 'hitboxes') {
            // TODO: do a second pass on the hitboxes to expand them
            // to their full height
            children.push({
              type: 'rect',
              id: node.id,
              x: pen.x,
              y: pen.y - height,
              width: advance,
              height: depth + height,
              style: debugStyle,
            });
          }

          break;
        }
        case 'Kern':
          if (node.flag) {
            if (layer === 'hitboxes') {
              // TODO: do a second pass on the hitboxes to expand
              // them to their full height
              children.push({
                type: 'rect',
                flag: node.flag,
                x: pen.x,
                y: pen.y - box.height,
                width: node.size,
                height: box.depth + box.height,
                style: debugStyle,
              });
            }
          }

          // We don't need to include kerns in the output since we include
          // the cursor or select rectangle in the scene graph.
          break;
        default:
          throw new UnreachableCaseError(node);
      }

      pen.x += advance;

      if (node.style.cancel && cancelRegion) {
        cancelRegion.xMax = pen.x;
      }
    });
  });

  // TypeScript doesn't see the assignments in the forEach callbacks above, so
  // it narrows `cancelRegion` to `null` here. Widen it again.
  const lastCancelRegion = cancelRegion as CancelRegion | null;
  if (lastCancelRegion !== null && layer === 'content') {
    children.push({
      type: 'line',
      x1: lastCancelRegion.xMin,
      y1: lastCancelRegion.yMax,
      x2: lastCancelRegion.xMax,
      y2: lastCancelRegion.yMin,
      thickness: cancelThickness,
      style: {},
    });
    cancelRegion = null;
  }

  // Draw the selection behind the content of this row, as one rectangle.
  if (
    hasSelection &&
    layer === 'selection' &&
    box.content.type === 'selection'
  ) {
    const { left, selection } = box.content;
    children.unshift(
      makeSelectionRect(
        left,
        selection,
        ascent,
        cursorHeight,
        context.selectionColor,
      ),
    );
  }

  return {
    type: 'group',
    x: loc.x,
    y: loc.y,
    bounds: box,
    children: children,
    style:
      layer === 'content'
        ? {
            fill: box.style.color,
            stroke: box.style.color,
          }
        : {},
    id: box.id,
  };
};

const processVBox = (box: types.VBox, loc: Point, context: Context): Group => {
  const pen = { x: 0, y: 0 };

  pen.y -= box.height;

  const children: Node[] = [];
  const { layer } = context;

  const debugStyle = {
    fill: 'none',
    stroke: 'red',
  };

  box.content.forEach((node) => {
    const width = Layout.getWidth(node);
    const height = Layout.getHeight(node);
    const depth = Layout.getDepth(node);

    switch (node.type) {
      case 'HBox':
      case 'VBox': {
        // TODO: reconsider whether we should be taking the shift into
        // account when computing the height, maybe we can drop this
        // and simplify things.  The reason why we zero out the shift
        // here is that when we render a box inside of a vbox, the shift
        // is a horizontal shift as opposed to a vertical one.
        // I'm not sure we can do this properly since how the shift is
        // used depends on the parent box type.  We could pass that info
        // to the getHeight() function... we should probably do an audit
        // of all the callsites for getHeight()
        const height = Layout.getHeight({ ...node, shift: 0 });
        const depth = Layout.getDepth({ ...node, shift: 0 });

        pen.y += height;
        // TODO: see if we can get rid of this check in the future
        if (Number.isNaN(pen.y)) {
          // oxlint-disable-next-line no-debugger
          debugger;
        }

        const child = _processBox(
          node,
          { x: pen.x + node.shift, y: pen.y },
          context,
        );

        // We always have to include child groups regardless of the
        // layer.  TODO: drop this once we flatten the scene graph.
        children.push(child);

        if (layer === 'debug') {
          children.push({
            type: 'rect',
            id: node.id,
            x: pen.x + node.shift,
            y: pen.y - height,
            width: width,
            height: depth + height,
            style: debugStyle,
          });
        }

        pen.y += depth;
        break;
      }
      case 'HRule': {
        pen.y += height;
        const child = processHRule(node, pen);
        if (layer === 'content') {
          children.push(child);
        }
        pen.y += depth;
        break;
      }
      case 'Glyph': {
        // Although there currently isn't anything that uses a glyph
        // in a vbox, we'll likely need it for accents.
        pen.y += height;
        const child = processGlyph(node, pen);

        if (layer === 'content') {
          children.push(child);
        }

        if (layer === 'debug') {
          children.push({
            type: 'rect',
            id: node.id,
            x: pen.x,
            y: pen.y,
            width: width,
            height: depth + height,
            style: debugStyle,
          });
        }

        if (layer === 'hitboxes') {
          // TODO: do a second pass on the hitboxes to expand them
          // to their full height
          children.push({
            type: 'rect',
            id: node.id,
            x: pen.x,
            y: pen.y,
            width: width,
            height: depth + height,
            style: debugStyle,
          });
        }

        pen.y += depth;
        break;
      }
      case 'InterpolatedGlyph': {
        // Although there currently isn't anything that uses a glyph
        // in a vbox, we'll likely need it for accents.
        pen.y += height;
        const child = processInterpolatedGlyph(node, pen);

        if (layer === 'content') {
          children.push(child);
        }

        if (layer === 'debug') {
          children.push({
            type: 'rect',
            id: node.id,
            x: pen.x,
            y: pen.y,
            width: width,
            height: depth + height,
            style: debugStyle,
          });
        }

        if (layer === 'hitboxes') {
          // TODO: do a second pass on the hitboxes to expand them
          // to their full height
          children.push({
            type: 'rect',
            id: node.id,
            x: pen.x,
            y: pen.y,
            width: width,
            height: depth + height,
            style: debugStyle,
          });
        }

        pen.y += depth;
        break;
      }
      case 'Kern':
        pen.y += node.size;
        break;
      default:
        throw new UnreachableCaseError(node);
    }
  });

  return {
    type: 'group',
    x: loc.x,
    y: loc.y,
    bounds: box,
    children: children,
    style:
      layer === 'content'
        ? {
            fill: box.style.color,
            stroke: box.style.color,
          }
        : {},
    id: box.id,
    pending: box.pending,
  };
};

type Options = {
  readonly showCursor?: boolean;
  // The color a selection is highlighted with. Defaults to the system's
  // Highlight color.
  readonly selectionColor?: string;
  readonly debug?: boolean;
  // Which end of a selection that spans some nodes is its focus. Defaults to
  // 'end'.
  readonly selectionFocus?: 'start' | 'end';
  // The width of the stroke around each glyph's outline, as a fraction of the
  // em, which makes the cursor taller. See the typesetter Context's
  // glyphStrokeWidth. Defaults to 0.
  readonly glyphStrokeWidth?: number;
  // Whether the placeholder in the empty row the cursor is in is drawn as
  // active (see Rect's placeholder). Defaults to showCursor.
  readonly showActivePlaceholder?: boolean;
};

type Context = {
  readonly fontData: FontData;
  // See Options.
  readonly glyphStrokeWidth: number;
  readonly showCursor: boolean;
  readonly showActivePlaceholder: boolean;
  readonly selectionColor: string;
  readonly inSelection: boolean;
  readonly selectionFocus: 'start' | 'end';
  // The position of the current box's origin in the scene. Groups are
  // positioned within their parent, so this adds up their positions.
  readonly origin: Point;
  // Collects the position of the cursor, on the selection layer.
  readonly cursor?: { readonly record: (box: CursorBox) => void };
  // When computing "hitboxes", only Groups and Rect and returned.  Groups
  // remain unchanged from other layers, but Rects and the bounding boxes of
  // Glyphs and horizontal Kerns.
  readonly layer: 'content' | 'selection' | 'debug' | 'hitboxes';
};

const _processBox = (
  box: types.HBox | types.VBox,
  loc: Point,
  context: Context,
): Group => {
  const boxContext: Context = {
    ...context,
    origin: { x: context.origin.x + loc.x, y: context.origin.y + loc.y },
  };
  switch (box.type) {
    case 'HBox':
      return processHBox(box, loc, boxContext);
    case 'VBox':
      return processVBox(box, loc, boxContext);
  }
};

export type Scene = {
  readonly width: number;
  readonly height: number;
  // group these into .layers?
  readonly content: Group;
  readonly selection: Group;
  readonly hitboxes: Group;
  readonly debug: Group;
  // Where the cursor, or the focus of the selection, is. It's null when the
  // scene was typeset without a selection.
  readonly cursor: CursorBox | null;
  // How far the content reaches past the top and the bottom of the scene, in
  // whole pixels, so that a renderer can make room for it without changing
  // the scene's size in the layout. Cancel lines reach a little past the
  // glyphs they strike out, so a cancelled glyph at the top or the bottom of
  // the scene can reach past its edge.
  readonly overflow: { readonly top: number; readonly bottom: number };
};

// How far the lines in `group` reach above `top` and below `bottom`, which
// are in the coordinates that `group` is positioned in.
const getLineOverflow = (
  group: Group,
  top: number,
  bottom: number,
): { top: number; bottom: number } => {
  let minY = Infinity;
  let maxY = -Infinity;
  const visit = (node: Node, y: number): void => {
    if (node.type === 'group') {
      node.children.forEach((child) => visit(child, y + node.y));
    } else if (node.type === 'line') {
      const half = node.thickness / 2;
      minY = Math.min(minY, y + Math.min(node.y1, node.y2) - half);
      maxY = Math.max(maxY, y + Math.max(node.y1, node.y2) + half);
    }
  };
  visit(group, 0);
  return {
    top: Math.max(0, top - minY),
    bottom: Math.max(0, maxY - bottom),
  };
};

// Returns true if `box` or a box inside it has a selection to highlight, or a
// cursor to draw when `showCursor` is set.
const hasSelectionOrCursor = (
  box: types.HBox | types.VBox,
  showCursor: boolean,
): boolean => {
  if (box.type === 'VBox') {
    return box.content.some(
      (node) =>
        (node.type === 'HBox' || node.type === 'VBox') &&
        hasSelectionOrCursor(node, showCursor),
    );
  }
  const { content } = box;
  switch (content.type) {
    case 'selection':
      return true;
    case 'cursor':
      if (showCursor) {
        return true;
      }
      return [...content.left, ...content.right].some(
        (node) =>
          (node.type === 'HBox' || node.type === 'VBox') &&
          hasSelectionOrCursor(node, showCursor),
      );
    case 'static':
      return content.nodes.some(
        (node) =>
          (node.type === 'HBox' || node.type === 'VBox') &&
          hasSelectionOrCursor(node, showCursor),
      );
    default:
      throw new UnreachableCaseError(content);
  }
};

const emptyGroup = (box: types.HBox, loc: Point): Group => ({
  type: 'group',
  x: loc.x,
  y: loc.y,
  bounds: box,
  children: [],
  style: {},
  id: box.id,
});

export const processBox = (
  box: types.HBox,
  fontData: FontData,
  options: Options = {},
): Scene => {
  const loc = { x: 0, y: Layout.getHeight(box) };
  const context: Context = {
    showCursor: !!options.showCursor,
    showActivePlaceholder:
      options.showActivePlaceholder ?? !!options.showCursor,
    selectionColor: options.selectionColor ?? 'Highlight',
    inSelection: false,
    selectionFocus: options.selectionFocus ?? 'end',
    glyphStrokeWidth: options.glyphStrokeWidth ?? 0,
    origin: { x: 0, y: 0 },
    fontData: fontData,
    layer: 'content',
  };
  let cursor: CursorBox | null = null;
  // The cursor's position is recorded while building the content layer, which
  // is always built, unlike the selection layer.
  const contentLayer = _processBox(box, loc, {
    ...context,
    cursor: {
      record: (box) => {
        cursor = box;
      },
    },
  });
  // The selection layer only holds the selection highlight and the cursor.
  // When there's neither, it would be an empty copy of the content's groups,
  // so leave it empty instead.
  const selectionLayer = hasSelectionOrCursor(box, context.showCursor)
    ? _processBox(box, loc, { ...context, layer: 'selection' })
    : emptyGroup(box, loc);
  const debugLayer = _processBox(box, loc, { ...context, layer: 'debug' });
  const hitboxes = _processBox(box, loc, { ...context, layer: 'hitboxes' });

  const height = Math.ceil(
    contentLayer.bounds.height + contentLayer.bounds.depth,
  );
  // A renderer draws the content `height - (bounds.height + bounds.depth)`
  // below the top of the scene, which is where the scene's top is in the
  // content's coordinates.
  const top = contentLayer.bounds.height + contentLayer.bounds.depth - height;
  const overflow = getLineOverflow(
    contentLayer,
    top,
    contentLayer.bounds.height + contentLayer.bounds.depth,
  );

  const scene: Scene = {
    width: Math.ceil(contentLayer.bounds.width),
    height,
    overflow: {
      top: Math.ceil(overflow.top),
      bottom: Math.ceil(overflow.bottom),
    },
    content: contentLayer,
    selection: selectionLayer,
    debug: debugLayer,
    hitboxes: hitboxes,
    cursor: cursor,
  };

  return scene;
};

type Bounds = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

const isPointInBounds = (
  point: Point,
  bounds: Bounds,
): types.Side | undefined => {
  if (
    point.x > bounds.x &&
    point.x < bounds.x + bounds.width / 2 &&
    point.y > bounds.y &&
    point.y < bounds.y + bounds.height
  ) {
    return 'left';
  }
  if (
    point.x > bounds.x + bounds.width / 2 &&
    point.x < bounds.x + bounds.width &&
    point.y > bounds.y &&
    point.y < bounds.y + bounds.height
  ) {
    return 'right';
  }
  return undefined;
};

const getBounds = (child: Group | Rect, translation: Point): Bounds => {
  return child.type === 'group'
    ? {
        x: child.x + translation.x,
        y: child.y + translation.y - child.bounds.height,
        width: child.bounds.width,
        height: child.bounds.height + child.bounds.depth,
      }
    : {
        x: child.x + translation.x,
        y: child.y + translation.y,
        width: child.width,
        height: child.height,
      };
};

const getIntersection = (
  child: Group | Rect,
  side: types.Side,
): types.Intersection | void => {
  if (child.id) {
    return {
      type: 'content',
      id: child.id,
      side: side,
    };
  } else if (child.type === 'rect' && child.flag) {
    return {
      type: 'padding',
      flag: child.flag,
    };
  }
};

export const findIntersections = (
  point: Point,
  node: Group, // must be the group containing the debug bounding rectangles
  translation?: Point,
): types.Intersection[] => {
  const result: types.Intersection[] = [];

  translation ??= {
    x: node.x,
    y: node.y,
  };

  for (const child of node.children) {
    if (child.type !== 'group' && child.type !== 'rect') {
      throw new Error('Unexpected node type in hitboxes');
    }

    const bounds = getBounds(child, translation);
    const side = isPointInBounds(point, bounds);

    if (side) {
      const intersection = getIntersection(child, side);
      if (intersection) {
        result.push(intersection);
      }

      if (child.type === 'group') {
        const newTranslation = {
          x: child.x + translation.x,
          y: child.y + translation.y,
        };

        result.push(...findIntersections(point, child, newTranslation));
      }
    }
  }

  if (result.length === 0) {
    // iterate through all of the children again and find any bounds that
    // intersect with the vertical line crossing with `point` on it

    const candidateIntersections: (Group | Rect)[] = [];

    for (const child of node.children) {
      if (child.type !== 'group' && child.type !== 'rect') {
        throw new Error('Unexpected node type in hitboxes');
      }

      const bounds = getBounds(child, translation);

      // We decide which side of the child to put the cursor on once we
      // decide on which candidate is the closest vertically to the point.
      if (point.x > bounds.x && point.x < bounds.x + bounds.width) {
        candidateIntersections.push(child);
      }
    }

    // If there are no candidates don't bother finding the closest one.
    if (candidateIntersections.length === 0) {
      return result;
    }

    const [int, ...rest] = candidateIntersections;

    // The closest candidate is the one with the smallest vertical distance
    // from the point.
    let bounds = getBounds(int, translation);
    let minDist = Math.min(
      Math.abs(bounds.y - point.y),
      Math.abs(bounds.y + bounds.height - point.y),
    );
    let closest = int;

    for (const candidate of rest) {
      bounds = getBounds(candidate, translation);
      const dist = Math.min(
        Math.abs(bounds.y - point.y),
        Math.abs(bounds.y + bounds.height - point.y),
      );
      if (dist < minDist) {
        minDist = dist;
        closest = candidate;
      }
    }

    // Determine whether the cursor should be to the left or the right of
    // the closest node.
    bounds = getBounds(closest, translation);
    const side: types.Side =
      point.x < bounds.x + bounds.width / 2 ? 'left' : 'right';

    if (side) {
      const intersection = getIntersection(closest, side);
      if (intersection) {
        result.push(intersection);
      }

      if (closest.type === 'group') {
        const newTranslation = {
          x: closest.x + translation.x,
          y: closest.y + translation.y,
        };

        result.push(...findIntersections(point, closest, newTranslation));
      }
    }
  }

  return result;
};
