import { builders, types, util } from '@math-blocks/semantic';
import type { Mutable } from 'utility-types';

import { cloneNode } from '../links';
import {
  NumberOfSolutions,
  SectionKind,
  StepKind,
  type DraftStep,
  type NodeLink,
} from '../types';
import { solveLinear, isLinear } from '../solve-linear/solve-linear';
import { simplify } from '../simplify/simplify';

// TODO: support systems of equations with more than two equations
export function solveSystem(
  node: types.Sequence,
): Extract<DraftStep, { kind: StepKind.SolveSystem }> | void {
  if (node.args.length !== 2) {
    return;
  }

  const [eqn1, eqn2] = node.args;
  if (eqn1.type !== 'Equals' || eqn2.type !== 'Equals') {
    return;
  }

  if (!isLinear(node)) {
    return;
  }

  const identifiers: Set<string> = new Set();

  util.traverse(node, {
    enter: (node) => {
      if (node.type === 'Identifier') {
        identifiers.add(node.name);
      }
    },
  });

  if (identifiers.size !== 2) {
    return;
  }

  const substeps: DraftStep[] = [];
  const [var1, var2] = [...identifiers].sort();

  const step1: Mutable<DraftStep> | void = solveLinear(
    eqn1,
    builders.identifier(var1),
  );
  if (!step1) {
    return;
  }
  const sol1 = step1.after;
  if (sol1?.type !== 'Equals') {
    return;
  }

  step1.section = {
    kind: SectionKind.SolveFor,
    variable: builders.identifier(var1),
  };
  substeps.push(step1);

  const [ident1, expr1] =
    sol1.args[0].type === 'Identifier'
      ? [sol1.args[0], sol1.args[1]]
      : [sol1.args[1] as types.Identifier, sol1.args[0]];

  const [eqn2Subbed, links1] = substitute(eqn2, ident1, expr1);

  substeps.push({
    kind: StepKind.Substitute,
    message: 'substitute',
    before: eqn2,
    after: eqn2Subbed,
    substeps: [],
    links: links1,
    // Substituting starts the work on the second equation.
    section: {
      kind: SectionKind.SolveFor,
      variable: builders.identifier(var2),
    },
    original: ident1,
    substitution: expr1,
  });

  const step2: Mutable<DraftStep> | void = solveLinear(
    eqn2Subbed,
    builders.identifier(var2),
  );
  if (!step2) {
    return;
  }
  const sol2 = step2.after as types.NumericRelation;
  if (sol2?.type !== 'Equals') {
    return;
  }

  substeps.push(step2);

  const numberOfSolutions = step2.numberOfSolutions;

  const [ident2, expr2] =
    sol2.args[0].type === 'Identifier'
      ? [sol2.args[0], sol2.args[1]]
      : [sol2.args[1] as types.Identifier, sol2.args[0]];

  const [sol1Subbed, links2] = substitute(sol1, ident2, expr2);

  substeps.push({
    kind: StepKind.Substitute,
    message: 'substitute',
    before: sol1,
    after: sol1Subbed,
    substeps: [],
    links: links2,
    section: { kind: SectionKind.SubstituteBack, variable: ident2 },
    original: ident2,
    substitution: expr2,
  });

  const step3: Mutable<DraftStep> | void = simplify(sol1Subbed);
  if (step3) {
    substeps.push(step3);
  }
  const sol3 = step3 ? step3.after : sol1Subbed;

  return {
    kind: StepKind.SolveSystem,
    message: 'solve system',
    before: builders.sequence([eqn1, eqn2]),
    // With one solution, list the answers in the sorted order of the
    // variables. Otherwise `sol2` is a relation between numbers, e.g. `0 = -6`
    // (no solutions) or `1 = 1` (infinitely many), which answers the system,
    // so it goes first.
    after:
      numberOfSolutions === NumberOfSolutions.One
        ? builders.sequence([sol3, sol2])
        : builders.sequence([sol2, sol3]),
    substeps: substeps,
    numberOfSolutions,
  };
}

/**
 * Replaces each appearance of `ident` in `node` with `expr`, and links each
 * appearance to what replaced it.  The first appearance gets `expr` itself,
 * so it keeps the ids it has in the equation it came from.  Any others get
 * copies with fresh ids, so that no two nodes in the result share an id.
 */
const substitute = <T extends types.Node>(
  node: T,
  ident: types.Identifier,
  expr: types.Node,
): [T, NodeLink[]] => {
  const links: NodeLink[] = [];
  let used = false;
  const result = util.traverse(node, {
    exit: (current) => {
      if (current.type === 'Identifier' && current.name === ident.name) {
        const replacement = used ? cloneNode(expr, []) : expr;
        used = true;
        links.push([current.id, replacement.id]);
        return replacement;
      }
    },
  });
  return [result as T, links];
};
