export enum MathStyle {
  Display = 'D',
  Text = 'T',
  Script = 'S',
  ScriptScript = 'SS',
}

export enum RenderMode {
  // Each row is only as tall and deep as its contents.
  Static = 'static',
  // For editing: each row is at least as tall and deep as the cursor, or, with
  // the context's emptyRowPlaceholders on, as an empty row's placeholder. So
  // typing a letter with an ascender or a descender, or filling in an empty
  // row, doesn't change the size of the math.
  Dynamic = 'dynamic',
}

export enum RadicalDegreeAlgorithm {
  OpenType,
  MathML,
}
