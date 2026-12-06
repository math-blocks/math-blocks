import * as Semantic from '@math-blocks/semantic';

import { cloneNode } from '../../links';
import { getNodes } from '../../node-utils';
import { StepKind, type DraftStep, type NodeLink } from '../../types';

const { NodeType } = Semantic;

// (a + b) / c -> a/c + b/c
export function distributeDiv(node: Semantic.types.Node): DraftStep | void {
  if (node.type !== NodeType.Div) {
    return undefined;
  }

  const [numerator] = node.args;

  if (numerator.type !== NodeType.Add) {
    return undefined;
  }

  // Each term gets its own copy of the denominator, so that no two nodes in
  // the result share an id.
  const links: NodeLink[] = [];
  const after = Semantic.builders.add(
    numerator.args.map((term, index) => {
      const denominator = cloneNode(node.args[1], links);
      if (term.type === NodeType.Neg && denominator.type === NodeType.Neg) {
        // TODO: add a substep going from -a / -b -> a / b
        // We don't need the whole proof for each of these substeps, but
        // we should be able to link to a proof if a student needs more
        // info.  How do we should contextual help without moving to a
        // different page?
        return Semantic.builders.div(term.arg, denominator.arg);
      } else if (term.type === NodeType.Neg) {
        // TODO: add substeps for converting subtraction to adding the
        // negative and back again.
        return Semantic.builders.neg(
          Semantic.builders.div(term.arg, denominator),
          term.subtraction,
        );
      } else if (denominator.type === NodeType.Neg) {
        // TODO: add substeps for converting subtraction to adding the
        // negative and back again.
        return Semantic.builders.neg(
          Semantic.builders.div(term, denominator.arg),
          index > 0,
        );
      } else {
        return Semantic.builders.div(term, denominator);
      }
    }),
  );

  const afterIds = new Set(getNodes(after).map((n) => n.id));
  return {
    kind: StepKind.DistributeDivision,
    message: 'distribute division',
    before: node,
    after,
    substeps: [],
    // A negative denominator's copy loses its negation, so leave out links
    // to nodes that didn't make it into `after`.
    links: links.filter(([, newId]) => afterIds.has(newId as number)),
  };
}
