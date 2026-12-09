import { MathStyle, RenderMode, RadicalDegreeAlgorithm } from './enums';

import type { Selection } from '@math-blocks/editor';
import type { FontData, GlyphMetrics } from '@math-blocks/opentype';

export type Context = {
  readonly fontData: FontData;
  // Where to draw a variable font: a value for each axis to set, by axis tag,
  // in the axis's own units, e.g. `{ wght: 600, MLNT: -7.5 }`. `typeset`
  // draws the font at this location (see `Font.atLocation`): axes left out
  // keep the font's own location, and unknown axes and static fonts ignore
  // it.
  readonly fontVariations?: Readonly<Record<string, number>>;
  readonly baseFontSize: number;
  readonly mathStyle: MathStyle;
  readonly cramped: boolean;
  // TODO: Create a helper function to add colors to nodes in an Editor tree
  // colorMap?: Map<number, string>;
  readonly operator?: boolean; // if true, doesn't use italics for latin glyphs
  readonly macro?: boolean; // if true, glyphs are rendered upright
  readonly operators: readonly string[]; // named operators, e.g. sin, cos, etc.
  readonly renderMode: RenderMode;
  // How to place a root's degree: like plain TeX's \root macro (OpenType, the
  // default) or like MathML Core (MathML). See typesetters/root.ts.
  readonly radicalDegreeAlgorithm?: RadicalDegreeAlgorithm;
  // The width of the stroke drawn around each glyph's outline, in the glyph's
  // colour, as a fraction of the em. It makes thin fonts, such as Latin Modern
  // Math, look bolder. Glyphs take up this much more room in each direction
  // (half on each side), and rules thicken by the same amount so that they
  // match. Defaults to 0, which draws glyphs with no stroke.
  readonly glyphStrokeWidth?: number;
  readonly selection?: Selection;
  // Whether to draw a placeholder box in each empty row, such as an empty
  // numerator or subscript, so that the user can see where the row is. The
  // box is as wide as a digit and as tall as the cursor, and the row is as
  // big as the box. The top-level row and the row of a command being typed
  // never get one.
  // Defaults to false, which leaves empty rows blank, with some width so that
  // the cursor has somewhere to go.
  readonly emptyRowPlaceholders?: boolean;
  // Called for each character the font can't draw, which is drawn as a
  // placeholder instead. `group` is set when the character's glyph group
  // isn't loaded. It can be called more than once per character.
  readonly recordMissingGlyph?: (
    char: string,
    group: string | undefined,
  ) => void;
};

export type Dist = number;

export type Dim = Readonly<{
  readonly width: Dist;
  readonly depth: Dist;
  readonly height: Dist;
}>;

type Style = {
  readonly color?: string;
  readonly cancel?: number; // The ID of the cancel notation
};

type Common = {
  readonly id?: number;
  readonly style: Style;
};

export type Content =
  | {
      readonly type: 'static';
      readonly nodes: readonly Node[];
    }
  | {
      readonly type: 'cursor';
      readonly left: readonly Node[];
      readonly right: readonly Node[];
    }
  | {
      readonly type: 'selection';
      readonly left: readonly Node[];
      readonly selection: readonly Node[];
      readonly right: readonly Node[];
    };

// The placeholder drawn in an empty row; see Context's emptyRowPlaceholders.
// The box it's set on is the space the placeholder takes up, and the
// placeholder is drawn inside it, `margin` in from its left and right edges,
// from its height above the baseline to its depth below it.
export type EmptyRowPlaceholder = {
  readonly margin: Dist;
};

export type HBox = {
  readonly type: 'HBox';
  readonly shift: Dist;
  readonly content: Content;
  readonly fontSize: number;
  // Set on the box that stands in for an empty row's content when the row
  // gets a placeholder. The box has no content of its own.
  readonly emptyRowPlaceholder?: EmptyRowPlaceholder;
} & Common &
  Dim;

export type VBox = {
  readonly type: 'VBox';
  readonly shift: Dist;
  readonly content: readonly Node[];
  readonly fontSize: number;
  // Set on a pending delimiter built from a glyph assembly. The whole box is
  // dimmed at once, so the overlapping parts don't look darker where they
  // overlap.
  readonly pending?: boolean;
} & Common &
  Dim;

export type Glyph = {
  readonly type: 'Glyph';
  readonly char?: string;
  readonly glyphID: number; // This is specific to the Font in FontData
  readonly size: number;
  readonly fontData: FontData;
  readonly pending?: boolean;
  readonly isDelimiter: boolean;
  // Set when the font can't draw `char`, for example because its glyph group
  // isn't loaded. The glyph is then drawn as a placeholder box of this size
  // (in font units), and `glyphID` is the "?" drawn inside it.
  readonly placeholder?: GlyphMetrics;
  // The width of the stroke around the glyph's outline, as a fraction of the
  // em; see Context's glyphStrokeWidth. Only set when it isn't 0.
  readonly strokeWidth?: number;
} & Common;

export type InterpolatedGlyph = {
  readonly type: 'InterpolatedGlyph';
  readonly char?: string;
  readonly glyphID1: number; // This is specific to the Font in FontData
  readonly glyphID2: number; // This is specific to the Font in FontData
  readonly amount: number;
  readonly size: number;
  readonly fontData: FontData;
  readonly pending?: boolean;
  readonly isDelimiter: boolean;
  // See Glyph's strokeWidth.
  readonly strokeWidth?: number;
} & Common;

export type Kern = {
  readonly type: 'Kern';
  readonly size: Dist;
  // Used for hitboxes at the start/end of a numerator or denominator
  readonly flag?: 'start' | 'end';
} & Common;

export type HRule = {
  readonly type: 'HRule';
  readonly thickness: number;
  readonly width: number;
} & Common;

export type Node = HBox | VBox | Glyph | InterpolatedGlyph | Kern | HRule;

export type Side = 'left' | 'right'; // TODO: make this a real enum
export type Intersection =
  | { readonly type: 'content'; readonly id: number; readonly side: Side }
  | { readonly type: 'padding'; readonly flag: 'start' | 'end' };
