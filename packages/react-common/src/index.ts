// React code that @math-blocks/react and @math-blocks/react-native share: it
// uses React but not the DOM or React Native.
export { FontDataContext, useFontData } from './font-data-context';
export {
  addMissingGlyph,
  useMissingGlyphs,
  useReportMissingGlyphs,
} from './use-missing-glyphs';
export type { MissingGlyphCallback, MissingGlyphs } from './use-missing-glyphs';
export { useEditorState } from './use-editor-state';
export type { EditorStateOptions, EditorStateResult } from './use-editor-state';
export { typesetMath } from './typeset-math';
export type { TypesetMathOptions, TypesetMathResult } from './typeset-math';
export { useEditorScene } from './use-editor-scene';
export type { EditorSceneOptions } from './use-editor-scene';
export {
  getLoupeZoom,
  layOutLoupe,
  LOUPE_MAX_HEIGHT,
  LOUPE_RADIUS,
  LOUPE_WIDTH,
  POINTER_LENGTH,
  POINTER_WIDTH,
  SHADOW_MARGIN,
} from './loupe-layout';
export type {
  Insets,
  LayerSize,
  LayoutRectangle,
  LoupeInput,
  LoupeLayout,
  LoupeSide,
} from './loupe-layout';
export { EDGE_ZONE, getEdgeSpeed, MAX_EDGE_SPEED } from './edge-speed';
export { compareCarets, keepEndsApart } from './selection-ends';
export type { SelectionSide } from './selection-ends';
