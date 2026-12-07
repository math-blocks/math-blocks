import * as Semantic from '@math-blocks/semantic';

import { cloneNode, getNodes } from '../../node-utils';
import { add, div, rest, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind, type DraftStep, type NodeLink } from '../../types';

const { NodeType } = Semantic;

type Node = Semantic.types.Node;

/**
 * Divides `term` by `den`, keeping the term's sign in front of the fraction:
 * `-a` over `c` becomes `-\frac{a}{c}`, not `\frac{-a}{c}`.
 *
 * @param term A term of the numerator.
 * @param den The denominator, or a copy of it.
 * @returns The term divided by `den`.
 */
const divideTerm = (term: Node, den: Node): Node =>
  term.type === NodeType.Neg
    ? Semantic.builders.neg(
        Semantic.builders.div(term.arg, den),
        term.subtraction,
      )
    : Semantic.builders.div(term, den);

/**
 * Takes the negative out of the denominator of `term`, one of the terms
 * `divideTerm` returned for a negative denominator.
 *
 * @param term `-\frac{a}{-b}` or `\frac{a}{-b}`.
 * @param index Where the term is in the sum, since a negative first term
 *   isn't a subtraction.
 * @returns The step that takes it out.
 */
const fixSign = (term: Node, index: number): DraftStep => {
  if (term.type === NodeType.Neg) {
    // -\frac{a}{-b} -> \frac{a}{b}
    const frac = term.arg as Semantic.types.Div;
    const [num, den] = frac.args;
    return {
      kind: StepKind.DividingTwoNegativesIsPositive,
      message: 'dividing two negatives is a positive',
      before: term,
      after: Semantic.builders.div(num, (den as Semantic.types.Neg).arg),
      substeps: [],
    };
  }
  // \frac{a}{-b} -> -\frac{a}{b}
  const [num, den] = (term as Semantic.types.Div).args;
  return {
    kind: StepKind.DividingPositiveByNegativeIsNegative,
    message: 'dividing a positive by a negative is negative',
    before: term,
    after: Semantic.builders.neg(
      Semantic.builders.div(num, (den as Semantic.types.Neg).arg),
      index > 0,
    ),
    substeps: [],
  };
};

/**
 * `\frac{a + b}{c} -> \frac{a}{c} + \frac{b}{c}`
 *
 * When the denominator is negative, the step has substeps: divide each term,
 * then take the negative out of each term's denominator, e.g.
 * `\frac{a - b}{-c} -> \frac{a}{-c} - \frac{b}{-c} -> -\frac{a}{c} -
 * \frac{b}{-c} -> -\frac{a}{c} + \frac{b}{c}`.
 */
export const distributeDiv = rule({
  id: 'distribute-div',
  purpose: 'expand',
  kind: StepKind.DistributeDivision,
  message: 'distribute division',
  match: div(add(rest('terms')), bind('denominator')),
  replace: ({ terms, denominator }, { node }) => {
    // Each term gets its own copy of the denominator, so that no two nodes in
    // the result share an id.
    const links: NodeLink[] = [];
    const divided = terms.map((term) =>
      divideTerm(term, cloneNode(denominator, links)),
    );
    const dividedSum = Semantic.builders.add(divided);

    if (denominator.type !== NodeType.Neg) {
      return { after: dividedSum, substeps: [], links };
    }

    const fixes = divided.map(fixSign);
    const after = Semantic.builders.add(fixes.map((fix) => fix.after));
    const dividedIds = new Set(getNodes(dividedSum).map((n) => n.id));
    const afterIds = new Set(getNodes(after).map((n) => n.id));
    return {
      after,
      substeps: [
        {
          kind: StepKind.DivideEachTerm,
          message: 'divide each term',
          before: node,
          after: dividedSum,
          substeps: [],
          links: links.filter(([, newId]) => dividedIds.has(newId as number)),
        },
        ...fixes,
      ],
      // A negative denominator's copy loses its negation, so leave out links
      // to nodes that didn't make it into `after`.
      links: links.filter(([, newId]) => afterIds.has(newId as number)),
    };
  },
});
