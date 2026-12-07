import * as Semantic from '@math-blocks/semantic';

import { cloneNode, getNodes } from '../../node-utils';
import { add, div, rest, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind, type NodeLink } from '../../types';

const { NodeType } = Semantic;

/** `\frac{a + b}{c} -> \frac{a}{c} + \frac{b}{c}` */
export const distributeDiv = rule({
  id: 'distribute-div',
  purpose: 'expand',
  kind: StepKind.DistributeDivision,
  message: 'distribute division',
  match: div(add(rest('terms')), bind('denominator')),
  replace: ({ terms, denominator }) => {
    // Each term gets its own copy of the denominator, so that no two nodes in
    // the result share an id.
    const links: NodeLink[] = [];
    const after = Semantic.builders.add(
      terms.map((term, index) => {
        const den = cloneNode(denominator, links);
        if (term.type === NodeType.Neg && den.type === NodeType.Neg) {
          // TODO: add a substep going from -a / -b -> a / b
          // We don't need the whole proof for each of these substeps, but
          // we should be able to link to a proof if a student needs more
          // info.  How do we should contextual help without moving to a
          // different page?
          return Semantic.builders.div(term.arg, den.arg);
        } else if (term.type === NodeType.Neg) {
          // TODO: add substeps for converting subtraction to adding the
          // negative and back again.
          return Semantic.builders.neg(
            Semantic.builders.div(term.arg, den),
            term.subtraction,
          );
        } else if (den.type === NodeType.Neg) {
          // TODO: add substeps for converting subtraction to adding the
          // negative and back again.
          return Semantic.builders.neg(
            Semantic.builders.div(term, den.arg),
            index > 0,
          );
        } else {
          return Semantic.builders.div(term, den);
        }
      }),
    );

    const afterIds = new Set(getNodes(after).map((n) => n.id));
    return {
      after,
      substeps: [],
      // A negative denominator's copy loses its negation, so leave out links
      // to nodes that didn't make it into `after`.
      links: links.filter(([, newId]) => afterIds.has(newId as number)),
    };
  },
});
