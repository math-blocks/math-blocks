import { builders, types } from '@math-blocks/semantic';

import { cloneNode } from '../node-utils';
import { SectionKind, StepKind, type DraftStep, type NodeLink } from '../types';
import { factor } from '../factor/factor';
import { solveLinear } from '../solve-linear/solve-linear';
import { solveBySquareRoot } from './square-root';

/**
 * Solves a quadratic equation for `ident`: by factoring, e.g.
 * `x^2 + 5x + 6 = 0`, or if it can't be factored and the variable is only
 * inside a square, by taking square roots, e.g. `x^2 = 7` or
 * `(x - 1)^2 = 4` (see `solveBySquareRoot`).
 */
export function solveQuadratic(
  before: types.NumericRelation,
  ident: types.Identifier,
): DraftStep | void {
  return solveByFactoring(before, ident) ?? solveBySquareRoot(before, ident);
}

function solveByFactoring(
  before: types.NumericRelation,
  ident: types.Identifier,
): DraftStep | void {
  // This code assumes that the equation is in the form of ax^2 + bx + c = 0.
  // TODO: In the future we can add support for ax^2 + bx + c = dx^2 + ex + f by
  // moving all terms to one side.

  const [left, right] = before.args as readonly types.Node[];

  if (left.type !== 'Add' || right.type !== 'Number') {
    return;
  }

  if (right.value !== '0') {
    return;
  }

  const substeps: DraftStep[] = [];
  const factorStep = factor(left);

  if (!factorStep) {
    return;
  }

  substeps.push({ ...factorStep, section: { kind: SectionKind.Factor } });

  const factoredLeft = factorStep.after as types.Mul;
  const factors = factoredLeft.args;
  const relType = before.type;

  // Each factor gets its own equation, with its own copy of the zero.  Each
  // factor is linked to itself, since it moves into its equation.
  const zero = builders.number('0');
  const links: NodeLink[] = [];
  const relations = factors.map((factor) => {
    links.push([factor.id, factor.id]);
    return builders.numRel([factor, cloneNode(zero, links)], relType);
  });

  // @ts-expect-error: TypeScript loses the TwoOrMore<Node> type after mapping
  const seq = builders.sequence(relations);
  const splitStep: DraftStep = {
    kind: StepKind.SplitFactoredEquation,
    before: builders.eq([factoredLeft, zero]),
    after: seq,
    substeps: [],
    links,
  };

  substeps.push({
    ...splitStep,
    section: { kind: SectionKind.SplitIntoCases },
  });

  const solutions: types.Node[] = [];
  for (const equation of relations) {
    const step = solveLinear(equation, ident);
    if (!step) {
      return undefined;
    }
    substeps.push({
      ...step,
      section: { kind: SectionKind.SolveFor, variable: ident },
    });
    solutions.push(step.after);
  }

  // @ts-expect-error: There isn't a way to tell TypeScript that solutions will
  // always have at least two items
  const after = builders.sequence(solutions);

  return {
    kind: StepKind.SolveQuadratic,
    before,
    after,
    substeps: substeps,
  };
}
