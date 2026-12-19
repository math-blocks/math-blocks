/** A renderer as the Node benchmark runs it. */
export type NodeRenderer = {
  /** Renders the expressions to markup. */
  readonly render: (texs: readonly string[]) => string;
  /** Only typesets the expressions, without drawing them. math-blocks only. */
  readonly typeset?: (texs: readonly string[]) => number;
};

/** What each Node bundle exports. */
export type CreateRenderer = (
  fontDir: string,
  output: 'svg' | 'chtml',
) => Promise<NodeRenderer>;
