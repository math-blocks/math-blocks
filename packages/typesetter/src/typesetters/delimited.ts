import * as Editor from '@math-blocks/editor';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';

import type { Context, HBox, Node } from '../types';

// Marks a delimiter as pending. For a glyph assembly this marks the box
// rather than its parts, so that the renderer dims the parts together.  An
// empty delimiter is only space, so there's nothing to dim.
const withPending = (delimiter: Node, pending: boolean | undefined): Node =>
  delimiter.type === 'Kern' ||
  delimiter.type === 'HBox' ||
  delimiter.type === 'HRule'
    ? delimiter
    : { ...delimiter, pending };

export const typesetDelimited = (
  typesetChild: (index: number, context: Context) => HBox | null,
  node: Editor.types.CharDelimited,
  context: Context,
): HBox => {
  const thresholdOptions = {
    value: 'both' as const,
    strict: true,
  };

  const row = typesetChild(0, context);
  if (!row) {
    throw new Error("Delimited's content should be defined");
  }

  const open = withPending(
    Layout.makeOptionalDelimiter(
      node.leftDelim.value,
      row,
      thresholdOptions,
      context,
    ),
    node.leftDelim.pending,
  );

  const close = withPending(
    Layout.makeOptionalDelimiter(
      node.rightDelim.value,
      row,
      thresholdOptions,
      context,
    ),
    node.rightDelim.pending,
  );

  const delimited = Layout.makeStaticHBox(
    [open, row, close],
    context,
  ) as Mutable<HBox>;

  delimited.id = node.id;
  delimited.style = node.style;

  return delimited;
};
