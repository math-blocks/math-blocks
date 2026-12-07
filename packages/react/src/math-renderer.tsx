import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';
import { macros } from '@math-blocks/tex';

import { useFontData } from './font-data-context';
import { useFontSettings } from './font-settings';
import type { CssFontSettings } from './font-settings';
import { useMissingGlyphs } from './use-missing-glyphs';
import SceneRenderer from './scene-renderer';
import type { EmptyRowPlaceholders } from './scene-renderer';
import { HiddenMathml } from './editor-mathml';
import { useRendererSelection } from './use-renderer-selection';
import { useNativeSelection, useSelectionColor } from './native-selection';

const operators = Object.keys(macros).filter((key) => key === macros[key]);

type Props = {
  readonly row: Editor.types.CharRow;
  readonly fontSize?: number;
  readonly showCursor?: boolean;
  readonly radicalDegreeAlgorithm?: Typesetter.RadicalDegreeAlgorithm;
  // The width of a stroke drawn around each glyph's outline in its own colour,
  // as a fraction of the em, to make thin fonts such as Latin Modern Math look
  // bolder. The layout makes room for the stroke and thickens rules to match.
  // Defaults to 0, no stroke.
  readonly glyphStrokeWidth?: number;
  // Where to draw a variable font, by axis tag, e.g. `{ wght: 600 }`. Axes it
  // leaves out take their values from CSS `font-variation-settings` where
  // the renderer is, if `cssFontSettings` says to read it, and then from the
  // font (its Regular instance). Static fonts and unknown axes ignore it.
  readonly fontVariations?: Readonly<Record<string, number>>;
  // Whether to also take font settings from CSS, and whether to watch it for
  // changes (see `CssFontSettings`). Defaults to `'off'`: only the props.
  readonly cssFontSettings?: CssFontSettings;
  readonly mathStyle?: Typesetter.MathStyle;
  readonly renderMode?: Typesetter.RenderMode;
  // How to draw empty rows, such as the numerator of `\frac{}{2}` (see
  // EmptyRowPlaceholders). Defaults to 'none', which leaves them blank, as
  // most rendered math is complete. Placeholders here are never active, since
  // the math can't be edited. The top-level row never gets one.
  readonly emptyRowPlaceholders?: EmptyRowPlaceholders;
  // Draws this selection, in place of any the user makes.
  readonly selection?: Editor.Selection;
  // The color to highlight selected math with. By default, it's the page's
  // ::selection background, where the page sets one, so that the math looks
  // like selected text, and the system's Highlight color otherwise.
  readonly selectionColor?: string;
  // The color to draw every cancel strike in, e.g. one that stands out from
  // the math so that the math stays easy to read. By default, a strike is
  // drawn in the color of the math it crosses when all of it has the same
  // color, and in the text color otherwise.
  readonly cancelColor?: string;

  // Whether the user can select the math by dragging across it. Defaults to
  // true. Turn it off for math that's decorative or part of a control.
  readonly selectable?: boolean;

  // Style
  readonly style?: React.CSSProperties;

  // Renders bounding boxes around each group and glyph.
  readonly showHitboxes?: boolean;

  // Called, after rendering, for each character the font can't draw (for
  // example because its glyph group isn't loaded), which is drawn as a
  // placeholder instead. `group` is set when the character's glyph group isn't
  // loaded. It's called again only when the set of missing characters changes.
  readonly onMissingGlyph?: (char: string, group: string | undefined) => void;

  // Hides the math from screen readers entirely, for example when it's
  // decorative or the page already provides its own accessible alternative.
  // The hidden MathML is then left out.
  readonly 'aria-hidden'?: boolean;
};

// TODO: expose other settings such as display style as props
// TODO: add an onBlur prop
export const MathRenderer = React.forwardRef<SVGSVGElement, Props>(
  (props, ref) => {
    const fontData = useFontData('MathRenderer');
    const recordMissingGlyph = useMissingGlyphs(props.onMissingGlyph);
    const {
      style,
      fontSize = 64,
      showHitboxes,
      mathStyle = Typesetter.MathStyle.Display,
      renderMode = Typesetter.RenderMode.Static,
      selectable = true,
      emptyRowPlaceholders = 'none',
    } = props;

    const svgRef = React.useRef<SVGSVGElement | null>(null);
    const setSvgRef = React.useCallback(
      (svg: SVGSVGElement | null): void => {
        svgRef.current = svg;
        if (typeof ref === 'function') {
          ref(svg);
        } else if (ref) {
          ref.current = svg;
        }
      },
      [ref],
    );

    const fontSettings = useFontSettings(
      props.fontVariations,
      props.cssFontSettings ?? 'off',
      [fontData, fontSize],
    );

    const mathmlRef = React.useRef<HTMLSpanElement | null>(null);
    const display =
      mathStyle === Typesetter.MathStyle.Display ? 'block' : 'inline';

    const userSelection = useRendererSelection({
      row: props.row,
      // A selection passed as a prop is drawn in place of the user's, so the
      // user can't select anything.
      selectable: selectable && props.selection === undefined,
      svgRef,
      mathmlRef,
      getScene: () => scene,
      display,
    });
    // A text selection across the page that takes in this math selects all of
    // it. That's drawn in place of a selection inside the math, as a highlight
    // over the whole SVG, so that it meets the highlight of the text on either
    // side.
    const inTextSelection = useNativeSelection({
      enabled: selectable,
      row: props.row,
      display,
      svgRef,
      mathmlRef,
      probeRef: fontSettings.probeRef,
    });
    const highlighted =
      props.selection === undefined &&
      inTextSelection &&
      props.row.children.length > 0;
    const selection =
      props.selection ?? (highlighted ? undefined : userSelection.selection);
    // Any highlight, of the math in a text selection or of a selection inside
    // the math, is in the selectionColor prop if it's given, or else the
    // page's ::selection color, so that it looks like selected text.
    const pageColor = useSelectionColor(
      svgRef,
      props.selectionColor === undefined &&
        (highlighted || selection !== undefined),
    );
    const highlightColor = props.selectionColor ?? pageColor;

    const context: Typesetter.Context = {
      fontData: fontData,
      fontVariations: fontSettings.fontVariations,
      baseFontSize: fontSize,
      mathStyle: mathStyle,
      cramped: false,
      renderMode: renderMode,
      radicalDegreeAlgorithm: props.radicalDegreeAlgorithm,
      glyphStrokeWidth: props.glyphStrokeWidth,
      selection: selection,
      emptyRowPlaceholders: emptyRowPlaceholders !== 'none',
      operators: operators,
      recordMissingGlyph,
    };

    const options: Typesetter.Options = {
      showCursor: props.showCursor,
      showActivePlaceholder: false,
      selectionColor: highlightColor,
      cancelColor: props.cancelColor,
    };

    const scene = Typesetter.typeset(props.row, context, options);

    const { depth } = scene.content.bounds;

    let verticalAlign = -Math.floor(depth);
    if (verticalAlign < 0) {
      verticalAlign = -Math.ceil(depth);
    }

    // Screen readers read the math from Presentation MathML that's rendered
    // next to the SVG but hidden visually. The SVG is only a picture of the
    // math, so it's hidden from them, and the math isn't read twice.
    return (
      <>
        <SceneRenderer
          ref={setSvgRef}
          scene={scene}
          showHitboxes={showHitboxes}
          accessibilityHidden={true}
          highlight={highlighted ? highlightColor : undefined}
          placeholders={
            emptyRowPlaceholders === 'none' ? undefined : emptyRowPlaceholders
          }
          onMouseDown={userSelection.onMouseDown}
          onDoubleClick={userSelection.onDoubleClick}
          style={{
            ...style,
            verticalAlign,
          }}
        />
        {!props['aria-hidden'] && (
          <HiddenMathml ref={mathmlRef} row={props.row} display={display} />
        )}
        {fontSettings.probe}
      </>
    );
  },
);

MathRenderer.displayName = 'MathRenderer';

export default MathRenderer;
