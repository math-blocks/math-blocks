import * as React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import type * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';
import type { FontData } from '@math-blocks/opentype';
import { macros } from '@math-blocks/tex';

import { SceneRenderer } from './scene-renderer';
import type { EmptyRowPlaceholders } from './scene-renderer';

const operators = Object.keys(macros).filter((key) => key === macros[key]);

type Props = {
  readonly row: Editor.types.CharRow;
  // React Native has no CSS to read a context from, so the font is a prop.
  readonly fontData: FontData;
  readonly fontSize?: number;
  readonly color?: string;
  readonly glyphStrokeWidth?: number;
  readonly fontVariations?: Readonly<Record<string, number>>;
  readonly mathStyle?: Typesetter.MathStyle;
  readonly radicalDegreeAlgorithm?: Typesetter.RadicalDegreeAlgorithm;
  readonly emptyRowPlaceholders?: EmptyRowPlaceholders;
  // Draws this selection, and the cursor at its focus when showCursor is set.
  readonly selection?: Editor.Selection;
  readonly showCursor?: boolean;
  readonly selectionColor?: string;
  readonly showHitboxes?: boolean;
  // Scales the math down to fit in this width, if it's wider.
  readonly maxWidth?: number;
  readonly style?: StyleProp<ViewStyle>;
};

/**
 * A Skia port of MathRenderer in @math-blocks/react: it typesets `row` and
 * draws the scene. It leaves out what needs the DOM: hidden MathML, mouse
 * and text selection, and reading font settings from CSS.
 */
export const MathRenderer = (props: Props): React.ReactElement => {
  const {
    row,
    fontData,
    fontSize = 64,
    mathStyle = Typesetter.MathStyle.Display,
    emptyRowPlaceholders = 'none',
    selectionColor = '#b4d5fe',
  } = props;

  const scene = React.useMemo(() => {
    const context: Typesetter.Context = {
      fontData,
      fontVariations: props.fontVariations,
      baseFontSize: fontSize,
      mathStyle,
      cramped: false,
      renderMode: Typesetter.RenderMode.Static,
      radicalDegreeAlgorithm: props.radicalDegreeAlgorithm,
      glyphStrokeWidth: props.glyphStrokeWidth,
      selection: props.selection,
      emptyRowPlaceholders: emptyRowPlaceholders !== 'none',
      operators,
    };
    return Typesetter.typeset(row, context, {
      showCursor: props.showCursor,
      showActivePlaceholder: props.showCursor,
      selectionColor,
    });
  }, [
    row,
    fontData,
    fontSize,
    mathStyle,
    emptyRowPlaceholders,
    selectionColor,
    props.fontVariations,
    props.radicalDegreeAlgorithm,
    props.glyphStrokeWidth,
    props.selection,
    props.showCursor,
  ]);

  return (
    <SceneRenderer
      scene={scene}
      color={props.color}
      style={props.style}
      maxWidth={props.maxWidth}
      showHitboxes={props.showHitboxes}
      placeholders={
        emptyRowPlaceholders === 'none' ? undefined : emptyRowPlaceholders
      }
    />
  );
};
