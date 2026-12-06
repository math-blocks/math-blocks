import * as React from 'react';

import { UnreachableCaseError } from '@math-blocks/core';
import { SceneGraph } from '@math-blocks/typesetter';
import * as OpenType from '@math-blocks/opentype';

import { lerpPath } from './lerp';
import {
  FontNamer,
  GlyphRegistryContext,
  sanitizeFamily,
  useIsClient,
  useIsomorphicLayoutEffect,
} from './glyph-defs';
import styles from './scene-renderer.module.css';

const svgPathFromFontPath = (path: OpenType.Path): string => {
  let result = '';

  for (const cmd of path) {
    if (cmd.type === 'M') {
      result += `M ${cmd.x},${cmd.y} `;
    } else if (cmd.type === 'L') {
      result += `L ${cmd.x},${cmd.y} `;
    } else if (cmd.type === 'C') {
      result += `C ${cmd.x1},${cmd.y1} ${cmd.x2},${cmd.y2} ${cmd.x},${cmd.y}`;
    } else if (cmd.type === 'Q') {
      result += `Q ${cmd.x1},${cmd.y1} ${cmd.x},${cmd.y}`;
    } else {
      result += 'Z';
    }
  }

  return result;
};

// A font's glyph outlines never change, so each glyph's path string is built
// once per font and reused by every render and every renderer.
const pathCache = new WeakMap<OpenType.Font, Map<number, string>>();

const getPath = (font: OpenType.Font, glyphID: number): string => {
  let paths = pathCache.get(font);
  if (!paths) {
    paths = new Map();
    pathCache.set(font, paths);
  }
  let d = paths.get(glyphID);
  if (d === undefined) {
    // The glyph's path is in font units.
    d = svgPathFromFontPath(font.getGlyph(glyphID).path);
    paths.set(glyphID, d);
  }
  return d;
};

/**
 * How empty rows, such as an empty numerator or subscript, are drawn:
 * - `'solid'`: a light gray filled box, which disappears, leaving only the
 *   cursor, in the row the cursor is in while the editor has focus. This is
 *   MathEditor's default, and how MathQuill draws empty rows.
 * - `'dashed'`: a box with a dashed outline and no fill. In the row the cursor
 *   is in, while the editor has focus, the outline is blue and the box is
 *   filled light blue.
 * - `'none'`: nothing; an empty row is left blank.
 *
 * The colors can be changed with CSS custom properties, set on the editor or
 * on any element around it (the package's README lists them).
 */
export type EmptyRowPlaceholders = 'dashed' | 'solid' | 'none';

// What the draw functions need besides the node they draw.
//
// Glyph IDs are only unique within a font, so definitions are keyed by font
// plus glyph ID. FontNamer gives each font a readable name for the IDs.
type DrawContext = {
  // The prefix for the IDs of the glyph definitions this SVG uses: its own,
  // or the GlyphDefsProvider's. It comes from React's useId() so that two
  // renderers, or two providers, on the same page can't collide.
  readonly prefix: string;
  // The name used in definition IDs for each font.
  readonly fontNames: ReadonlyMap<OpenType.Font, string>;
  // How to draw the placeholders in empty rows.
  readonly placeholders: Exclude<EmptyRowPlaceholders, 'none'>;
};

// Translations are in pixels, so rounding them to a thousandth of a pixel
// changes nothing visible and keeps values like 68.01599999999999 out of the
// markup. Scales aren't rounded: a glyph's scale is about 0.01-0.1, where
// rounding would change its size.
const round = (value: number): number => Math.round(value * 1000) / 1000;

const translate = (x: number, y: number): string =>
  `translate(${round(x)},${round(y)})`;

// Glyph outlines are in font units with y pointing up; this places one at
// (x, y) in the scene, scaled to its size.
const glyphTransform = (x: number, y: number, scale: number): string =>
  `${translate(x, y)} scale(${scale},${-scale})`;

// Only pending glyphs are dimmed. Every other glyph gets no style at all,
// rather than an inline `opacity: 1`.
//
// The opacity goes on the element that draws both the glyph's fill and its
// stroke (see glyphStrokeProps), or on a group around them, never on the fill
// and stroke separately. `opacity` composites the element as a whole, so where
// the stroke overlaps the fill the glyph isn't any darker. Don't use
// `fill-opacity`, `stroke-opacity` or a translucent colour for this: those
// would draw the overlap twice.
const PENDING_STYLE: React.CSSProperties = { opacity: 0.5 };

type GlyphStrokeProps = {
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly strokeLinejoin?: 'round';
};

const NO_STROKE: GlyphStrokeProps = {};

// The width of the stroke around a glyph's outline in the scene's units
// (pixels). The typesetter has already made room for it; see its
// glyphStrokeWidth option.
const getStroke = (glyph: {
  readonly strokeWidth?: number;
  readonly size: number;
}): number => (glyph.strokeWidth ?? 0) * glyph.size;

// The width of the stroke around a glyph's outline in font units, the units
// the outline is drawn in before it's scaled to the glyph's size. It's worked
// out from the em fraction rather than by dividing the stroke in pixels by the
// scale, which would give widths like 14.999999999999998.
const getStrokeInFontUnits = (
  glyph: { readonly strokeWidth?: number },
  font: OpenType.Font,
): number => (glyph.strokeWidth ?? 0) * font.head.unitsPerEm;

// The attributes that stroke a glyph's outline in its own colour. `width` is in
// the outline's own units, since the stroke is scaled with the outline. Glyphs
// without a stroke get no attributes at all, so they render exactly as before.
const glyphStrokeProps = (
  width: number,
  fill: string | undefined,
): GlyphStrokeProps =>
  width > 0
    ? {
        stroke: fill ?? 'currentColor',
        strokeWidth: width,
        strokeLinejoin: 'round',
      }
    : NO_STROKE;

const getGlyphKey = (
  glyph: SceneGraph.Glyph['glyph'],
  fontNames: ReadonlyMap<OpenType.Font, string>,
): string => {
  const name =
    fontNames.get(glyph.fontData.font) ??
    sanitizeFamily(glyph.fontData.fontFamily);
  return `${name}-${glyph.glyphID}`;
};

const getGlyphDefId = (prefix: string, key: string): string =>
  `${prefix}-${key}`;

type GlyphDef = {
  readonly key: string;
  readonly d: string;
};

// Returns the distinct glyphs used by the given nodes (and their descendants),
// in the order they're first drawn, so that each outline is only stored once.
// `fontNamer` names each font; see FontNamer.
const getGlyphDefs = (
  nodes: readonly SceneGraph.Node[],
  fontNamer: FontNamer,
): readonly GlyphDef[] => {
  const defs = new Map<string, GlyphDef>();

  const visit = (node: SceneGraph.Node): void => {
    switch (node.type) {
      case 'char': {
        if (node.glyph.placeholder) {
          // Placeholders draw their own "?" mark; see PlaceholderGlyph.
          return;
        }
        fontNamer.name(node.glyph.fontData);
        const key = getGlyphKey(node.glyph, fontNamer.fontNames);
        if (!defs.has(key)) {
          const { font } = node.glyph.fontData;
          const d = getPath(font, node.glyph.glyphID);
          defs.set(key, { key, d });
        }
        return;
      }
      case 'group':
        node.children.forEach(visit);
        return;
      default:
        // Interpolated glyphs compute a new outline each frame, so they draw
        // their own <path> instead of using a definition.
        return;
    }
  };

  nodes.forEach(visit);

  return [...defs.values()];
};

// The scene is drawn by plain functions that return elements, rather than one
// component per node, so React creates a fiber for each SVG element and none
// for wrappers around them. Each function passes its element exactly the
// attributes it needs. See
// https://github.com/math-blocks/math-blocks/issues/849.

const elementId = (id: number | undefined): string | undefined =>
  typeof id !== 'undefined' ? String(id) : undefined;

// Draws a glyph the font couldn't provide as a rounded box with a "?" in it.
const drawPlaceholderGlyph = (
  node: SceneGraph.Glyph,
  placeholder: OpenType.GlyphMetrics,
  key: string,
): React.ReactElement => {
  const { x, y, glyph, style } = node;
  const { font } = glyph.fontData;
  const scale = glyph.size / font.head.unitsPerEm;
  // The box's outline, which a glyph stroke thickens. The "?" gets the glyph
  // stroke too.
  const ruleWidth = glyph.size * font.math.constants.fractionRuleThickness;
  const glyphStroke = getStroke(glyph);
  const strokeWidth = ruleWidth + glyphStroke;

  // The box, inset by half its outline so that the outside edge matches the
  // metrics. A glyph stroke grows the metrics by half the stroke on each side
  // and the box is drawn half the stroke to the right, as other glyphs are, so
  // the box inside the outline is the same size either way.
  const left =
    x + glyphStroke / 2 + placeholder.bearingX * scale + ruleWidth / 2;
  const top = y - placeholder.bearingY * scale + ruleWidth / 2;
  const width = placeholder.width * scale - ruleWidth;
  const height = placeholder.height * scale - ruleWidth;

  // The "?", scaled down and centred in the box.
  const mark = font.getGlyphMetrics(glyph.glyphID);
  const MARK_SIZE = 0.7;
  const markScale = scale * MARK_SIZE;
  const markX = left + width / 2 - (mark.bearingX + mark.width / 2) * markScale;
  const markY =
    top + height / 2 + (mark.bearingY - mark.height / 2) * markScale;

  return (
    <g
      key={key}
      id={elementId(glyph.id)}
      style={glyph.pending ? PENDING_STYLE : undefined}
      aria-hidden="true"
    >
      <rect
        x={left}
        y={top}
        width={width}
        height={height}
        rx={width * 0.2}
        fill="none"
        stroke={style.fill ?? 'currentColor'}
        strokeWidth={strokeWidth}
      />
      <path
        fill={style.fill}
        {...glyphStrokeProps(
          getStrokeInFontUnits(glyph, font) / MARK_SIZE,
          style.fill,
        )}
        d={getPath(font, glyph.glyphID)}
        transform={glyphTransform(markX, markY, markScale)}
      />
    </g>
  );
};

const drawGlyph = (
  node: SceneGraph.Glyph,
  key: string,
  context: DrawContext,
): React.ReactElement => {
  const { x, y, glyph, style } = node;
  if (glyph.placeholder) {
    return drawPlaceholderGlyph(node, glyph.placeholder, key);
  }

  const { font } = glyph.fontData;
  const scale = glyph.size / font.head.unitsPerEm;
  const stroke = getStroke(glyph);

  // Always uses paths since browsers do weird things to glyphs when rendering
  // them in <text> elements. The outline itself lives in the SVG's <defs>;
  // fill and stroke set here are inherited by the referenced path. Opacity on
  // a <use> applies to what it draws as a whole, like a group's. A stroked
  // outline is drawn half the stroke to the right, where the typesetter made
  // room for it.
  return (
    <use
      key={key}
      fill={style.fill}
      {...glyphStrokeProps(getStrokeInFontUnits(glyph, font), style.fill)}
      id={elementId(glyph.id)}
      style={glyph.pending ? PENDING_STYLE : undefined}
      aria-hidden="true"
      href={`#${getGlyphDefId(context.prefix, getGlyphKey(glyph, context.fontNames))}`}
      transform={glyphTransform(x + stroke / 2, y, scale)}
    />
  );
};

const drawInterpolatedGlyph = (
  node: SceneGraph.InterpolatedGlyph,
  key: string,
): React.ReactElement => {
  const { x, y, interpolatedGlyph, amount, style } = node;
  const { font } = interpolatedGlyph.fontData; // glyph1 and glyph2 should have the same font
  const scale = interpolatedGlyph.size / font.head.unitsPerEm; // glyph1 and glyph2 should have the same size

  const { path: path1 } = font.getGlyph(interpolatedGlyph.glyphID1);
  const { path: path2 } = font.getGlyph(interpolatedGlyph.glyphID2);

  const path = lerpPath(path1, path2, amount);
  const stroke = getStroke(interpolatedGlyph);

  // Always uses paths since browsers do weird things to glyphs when rendering
  // them in <text> elements. As in drawGlyph, a stroked outline is drawn half
  // the stroke to the right.
  return (
    <path
      key={key}
      fill={style.fill}
      {...glyphStrokeProps(
        getStrokeInFontUnits(interpolatedGlyph, font),
        style.fill,
      )}
      id={elementId(interpolatedGlyph.id)}
      style={interpolatedGlyph.pending ? PENDING_STYLE : undefined}
      aria-hidden="true"
      d={svgPathFromFontPath(path)}
      transform={glyphTransform(x + stroke / 2, y, scale)}
    />
  );
};

const drawLine = (node: SceneGraph.Line, key: string): React.ReactElement => (
  <line
    key={key}
    x1={node.x1}
    y1={node.y1}
    x2={node.x2}
    y2={node.y2}
    className={node.className}
    stroke={node.style.stroke || 'currentColor'}
    strokeWidth={node.thickness}
    strokeLinecap="butt"
  />
);

// A CSS color for a placeholder: the app's custom property `name` if it's set,
// or else the stylesheet's default, which follows the light or dark color
// scheme (see scene-renderer.module.css), or else `fallback`, for an SVG
// shown without the stylesheet, e.g. one saved with getStandaloneSvg.
const placeholderVar = (name: string, fallback: string): string =>
  `var(--math-placeholder-${name}, var(--_math-placeholder-${name}, ${fallback}))`;

const PLACEHOLDER_BORDER_WIDTH = placeholderVar('border-width', '1.5px');

// The placeholder's look for each style and state. The defaults for the
// background and the active background differ between the styles: only the
// solid style fills an idle placeholder, and only the dashed style fills an
// active one.
const PLACEHOLDER_STYLES: Record<
  DrawContext['placeholders'],
  Record<NonNullable<SceneGraph.Rect['placeholder']>, React.CSSProperties>
> = {
  dashed: {
    idle: {
      fill: placeholderVar('background', 'none'),
      stroke: placeholderVar('border-color', '#9a9fa8'),
      strokeWidth: PLACEHOLDER_BORDER_WIDTH,
      strokeDasharray: '3 2',
    },
    active: {
      fill: placeholderVar('active-background', '#eaf1fd'),
      stroke: placeholderVar('active-border-color', '#2f6fdf'),
      strokeWidth: PLACEHOLDER_BORDER_WIDTH,
      strokeDasharray: '3 2',
    },
  },
  solid: {
    idle: {
      fill: placeholderVar('solid-background', '#cfcfcf'),
      stroke: 'none',
    },
    active: {
      fill: 'none',
      stroke: 'none',
    },
  },
};

// The placeholder in an empty row. It's in the content layer and isn't part
// of the math, so it's hidden from assistive technology like the glyphs.
const drawPlaceholder = (
  node: SceneGraph.Rect,
  state: NonNullable<SceneGraph.Rect['placeholder']>,
  key: string,
  context: DrawContext,
): React.ReactElement => (
  <rect
    key={key}
    x={node.x}
    y={node.y}
    width={node.width}
    height={node.height}
    rx={Math.min(2, node.width / 8)}
    style={PLACEHOLDER_STYLES[context.placeholders][state]}
    data-placeholder={state}
    aria-hidden="true"
  />
);

// A rect's `style` is a fill and stroke given as CSS, which the hitboxes use.
// Every rect is drawn without an outline stroke of its own.
const drawRect = (node: SceneGraph.Rect, key: string): React.ReactElement => (
  <rect
    key={key}
    x={node.x}
    y={node.y}
    width={node.width}
    height={node.height}
    style={node.style}
    className={node.className}
    fill={node.fill}
    stroke="none"
  />
);

// A group's style: its color, and the pending style for a pending delimiter
// built from a glyph assembly. Dimming the group rather than each part keeps
// the parts' overlaps from looking darker.
const groupStyle = (
  node: SceneGraph.Group,
): React.CSSProperties | undefined => {
  const color = node.style.stroke ? { color: node.style.stroke } : undefined;
  return node.pending ? { ...color, ...PENDING_STYLE } : color;
};

const drawGroup = (
  node: SceneGraph.Group,
  key: string | undefined,
  context: DrawContext,
): React.ReactElement => (
  <g
    key={key}
    transform={translate(node.x, node.y)}
    style={groupStyle(node)}
    id={elementId(node.id)}
  >
    {node.children.map((child, i) =>
      drawNode(child, child.key || `${i}`, context),
    )}
  </g>
);

const drawNode = (
  node: SceneGraph.Node,
  key: string,
  context: DrawContext,
): React.ReactElement => {
  switch (node.type) {
    case 'char':
      return drawGlyph(node, key, context);
    case 'interpolated':
      return drawInterpolatedGlyph(node, key);
    case 'group':
      return drawGroup(node, key, context);
    case 'line':
      return drawLine(node, key);
    case 'rect':
      return node.placeholder
        ? drawPlaceholder(node, node.placeholder, key, context)
        : drawRect(node, key);
    default:
      throw new UnreachableCaseError(node);
  }
};

const CURSOR_WIDTH = 2;

/**
 * Where the scene's origin is in the SVG that SceneRenderer draws it in, in
 * pixels from the SVG's top-left corner. Add it to a position in the scene,
 * such as `scene.cursor`, to get its position in the SVG.
 */
export const getSceneOffset = (
  scene: SceneGraph.Scene,
): { readonly x: number; readonly y: number } => {
  const { bounds } = scene.content;
  return {
    // The viewBox starts half a cursor's width to the left of the scene, so
    // that a cursor at its start isn't cut off.
    x: CURSOR_WIDTH / 2,
    // The SVG starts above the scene by as much as the content reaches past
    // its top (see SceneGraph.Scene.overflow).
    y: scene.overflow.top + scene.height - (bounds.depth + bounds.height),
  };
};

type Props = {
  readonly scene: SceneGraph.Scene;
  readonly style?: React.CSSProperties;
  readonly showHitboxes?: boolean;
  // Hides the whole SVG from assistive technology, for when the page provides
  // its own accessible alternative, such as MathRenderer's hidden MathML.
  readonly accessibilityHidden?: boolean;
  // A color to highlight the whole SVG with, as selected text is highlighted.
  // It covers the padding at either side of the math too, so that the
  // highlight meets the highlight of selected text next to it.
  readonly highlight?: string;
  // How to draw the placeholders in empty rows, which the scene has when it
  // was typeset with the context's emptyRowPlaceholders on. Pass it whenever
  // the context's emptyRowPlaceholders is on, so that the SVG gets the class
  // with the placeholders' default colors. Placeholders are drawn solid when
  // it's left out.
  readonly placeholders?: Exclude<EmptyRowPlaceholders, 'none'>;

  readonly onMouseDown?: React.MouseEventHandler<SVGSVGElement>;
  readonly onDoubleClick?: React.MouseEventHandler<SVGSVGElement>;
};

const SceneRenderer = React.forwardRef<SVGSVGElement, Props>((props, ref) => {
  const {
    scene,
    style,
    showHitboxes,
    accessibilityHidden,
    highlight,
    placeholders,
    onMouseDown,
    onDoubleClick,
  } = props;
  const { width, overflow } = scene;
  // The SVG makes room for content that reaches past the top or the bottom
  // of the scene, such as the end of a cancel line, and its negative margins
  // keep it the scene's size in the layout, so that the room it adds
  // overlaps what's around it and the baseline stays where it was.
  const height = scene.height + overflow.top + overflow.bottom;
  const { x: padding, y: yAdjust } = getSceneOffset(scene);
  const viewBox = `-${padding} 0 ${width + CURSOR_WIDTH} ${height}`;
  const svgStyle =
    overflow.top > 0 || overflow.bottom > 0
      ? {
          ...style,
          marginTop: -overflow.top,
          marginBottom: -overflow.bottom,
        }
      : style;

  // useId() returns IDs like ':r0:'. Colons are valid in XML IDs but awkward
  // in URL fragments and CSS selectors, so they're dropped.
  const ownPrefix = `mb${React.useId().replace(/:/g, '')}`;

  // Under a GlyphDefsProvider, on the client, the definitions go in the
  // provider's hidden <svg>. Otherwise, including on the server, this SVG
  // keeps its own <defs> so that it works on its own.
  const registry = React.useContext(GlyphRegistryContext);
  const isClient = useIsClient();
  const shared = registry !== null && isClient ? registry : null;

  const fontNamer = shared ? shared.fontNamer : new FontNamer();
  const prefix = shared ? shared.prefix : ownPrefix;
  const glyphDefs = getGlyphDefs(
    showHitboxes
      ? [scene.selection, scene.content, scene.hitboxes]
      : [scene.selection, scene.content],
    fontNamer,
  );
  const { fontNames } = fontNamer;

  useIsomorphicLayoutEffect(() => {
    // Adding definitions that are already there does nothing, so this only
    // updates the hidden <svg> when this SVG uses a glyph for the first time.
    shared?.add(
      glyphDefs.map(({ key, d }) => ({ id: getGlyphDefId(prefix, key), d })),
    );
  });

  const context: DrawContext = {
    prefix,
    fontNames,
    placeholders: placeholders ?? 'solid',
  };

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      width={width + CURSOR_WIDTH}
      height={height}
      style={svgStyle}
      className={placeholders ? styles.placeholders : undefined}
      ref={ref}
      aria-hidden={accessibilityHidden ? true : undefined}
      onMouseDown={onMouseDown}
      onDoubleClick={onDoubleClick}
    >
      {!shared && glyphDefs.length > 0 && (
        <defs>
          {glyphDefs.map(({ key, d }) => (
            <path key={key} id={getGlyphDefId(prefix, key)} d={d} />
          ))}
        </defs>
      )}
      <g fill="currentColor" stroke="none" transform={translate(0, yAdjust)}>
        {/* The highlight covers the whole SVG, but it's drawn in this group
            rather than as a child of the SVG itself. That's for jsdom, which
            the unit tests run in. A drag from the math into the text after
            it selects from the start of the SVG, offset 0 in the SVG (see
            selectTextFromMath), and that selection is what turns this
            highlight on. Adding a child to the SVG then should leave the
            selection as it is, as browsers do, but jsdom moves the end of
            the selection into the SVG, so nothing is selected any more. In
            the group, the highlight doesn't touch the SVG's children. */}
        {highlight !== undefined && (
          <rect
            x={-padding}
            y={-round(yAdjust)}
            width={width + CURSOR_WIDTH}
            height={height}
            fill={highlight}
          />
        )}
        {/* The selection layer is empty when nothing is selected and there's
            no cursor to draw. */}
        {scene.selection.children.length > 0 &&
          drawGroup(scene.selection, undefined, context)}
        {/**
         * We set 'fill' and stroke to 'currentColor' so that the base
         * color is whatever the current CSS 'color' property is set up.
         * Individual nodes within the scene can override their style's
         * color and the render above will set the fill and/or stroke in
         * rendered SVG element appropriately.
         */}
        {drawGroup(scene.content, undefined, context)}
      </g>
      {showHitboxes && drawGroup(scene.hitboxes, undefined, context)}
    </svg>
  );
});

SceneRenderer.displayName = 'SceneRenderer';

export default SceneRenderer;
