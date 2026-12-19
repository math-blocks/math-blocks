/** A renderer as the Node benchmark runs it. */
export type NodeRenderer = {
  /** Renders the expressions to markup. */
  readonly render: (texs: readonly string[]) => string;
  /** Only typesets the expressions, without drawing them. math-blocks only. */
  readonly typeset?: (texs: readonly string[]) => number;
};

/**
 * Which MathJax output to use: SVG with each glyph's path in every SVG
 * (`'svg'`), SVG with the paths written once for the whole page
 * (`'svg-global'`), or CHTML. The other renderers ignore it.
 */
export type Output = 'svg' | 'svg-global' | 'chtml';

/** What each Node bundle exports. */
export type CreateRenderer = (
  fontDir: string,
  output: Output,
) => Promise<NodeRenderer>;
