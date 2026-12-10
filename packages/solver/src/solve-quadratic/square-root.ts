import { builders, types, util } from '@math-blocks/semantic';

import { cloneNode, getChildren, isNode } from '../node-utils';
import {
  NumberOfSolutions,
  SectionKind,
  StepKind,
  type DraftStep,
  type NodeLink,
} from '../types';
import { simplify } from '../simplify/simplify';
import {
  containsIdentifier,
  isSolvedFor,
  solveLinear,
} from '../solve-linear/solve-linear';

type Node = types.Node;

/**
 * The name of the variable that stands in for the square while it's
 * isolated. It can't clash with a variable a student writes.
 */
const PLACEHOLDER = '□';

/**
 * The squares in `node` whose base contains `ident`, e.g. `(x - 1)^2` in
 * `2(x - 1)^2 + 1`. A square inside another one isn't listed.
 */
const findSquares = (node: Node, ident: types.Identifier): Node[] => {
  if (
    node.type === 'Power' &&
    node.exp.type === 'Number' &&
    node.exp.value === '2' &&
    containsIdentifier(node.base, ident.name)
  ) {
    return [node];
  }
  return getChildren(node).flatMap((child) => findSquares(child, ident));
};

/**
 * Replaces every placeholder in `node` with `square`. Each placeholder keeps
 * its id, so the links of the step it's in still point at it.
 */
const restoreSquare = <T extends Node>(node: T, square: types.Pow): T =>
  util.traverse(node, {
    exit: (n) => {
      if (n.type === 'Identifier' && n.name === PLACEHOLDER) {
        return { ...square, id: n.id };
      }
    },
  }) as T;

/**
 * `step` and its substeps with every placeholder replaced by `square`.
 */
const restoreSquareInStep = (step: DraftStep, square: types.Pow): DraftStep => {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(step) as [string, unknown][]) {
    if (key === 'substeps') {
      result[key] = step.substeps.map((substep) =>
        restoreSquareInStep(substep, square),
      );
    } else if (key !== 'section' && isNode(value)) {
      result[key] = restoreSquare(value, square);
    } else {
      result[key] = value;
    }
  }
  return result as DraftStep;
};

/**
 * Gets `square` alone on one side of `relation`, e.g. `3x^2 - 12 = 0` ->
 * `x^2 = 4`, by solving for it as if it were a variable.
 *
 * @returns The step, or nothing if the square is already alone or can't be
 *   isolated. `isolated` is the relation with the square alone on one side.
 */
const isolateSquare = (
  relation: types.NumericRelation,
  square: types.Pow,
  ident: types.Identifier,
): { step?: DraftStep; isolated: types.NumericRelation } | void => {
  const placeholder: types.Identifier = {
    ...builders.identifier(PLACEHOLDER),
    id: square.id,
  };
  const replaced = util.traverse(relation, {
    exit: (n) => (n.id === square.id ? placeholder : undefined),
  }) as types.NumericRelation;
  if (containsIdentifier(replaced, ident.name)) {
    // `ident` appears outside the square too, e.g. `x^2 + x = 6`.
    return;
  }

  if (isSolvedFor(replaced, placeholder)) {
    return { isolated: relation };
  }

  const solved = solveLinear(replaced, placeholder);
  if (
    !solved ||
    solved.numberOfSolutions !== NumberOfSolutions.One ||
    !isSolvedFor(solved.after as types.NumericRelation, placeholder)
  ) {
    return;
  }
  const { substeps } = restoreSquareInStep(solved, square);
  const isolated = restoreSquare(solved.after as types.NumericRelation, square);
  return {
    step: {
      kind: StepKind.IsolateSquare,
      before: relation,
      after: isolated,
      substeps,
    },
    isolated,
  };
};

/**
 * The value of `node` if it's a rational number, such as `4`, `-4` or `9/4`.
 */
const evalRational = (node: Node): ReturnType<typeof util.evalNode> | void => {
  try {
    return util.evalNode(node);
  } catch {
    // evalNode throws on anything that isn't a rational number, e.g. `√2`.
    return;
  }
};

/**
 * Solves an equation with a variable only inside a square, such as
 * `x^2 = 4`, `3x^2 - 12 = 0` or `(x - 1)^2 = 4`, by taking the square root of
 * both sides. The steps are:
 *
 * 1. Isolate the square, e.g. `3x^2 - 12 = 0` -> `x^2 = 4`
 *    (`StepKind.IsolateSquare`), if it isn't alone already.
 * 2. Take the square root of both sides, e.g. `x^2 = 4` ->
 *    `x = \pm\sqrt{4}` (`StepKind.TakeSquareRootOfBothSides`), and simplify
 *    the root, e.g. to `x = \pm 2`.
 * 3. Split the `\pm` into two equations, e.g. `x = 2, x = -2`
 *    (`StepKind.SplitPlusMinus`).
 * 4. If the square's base isn't the variable, solve each equation, e.g.
 *    `x - 1 = 2` -> `x = 3`.
 *
 * A square equal to zero, e.g. `x^2 = 0`, has one solution: its root is
 * `x = 0`, with nothing to split. A square equal to a negative number, e.g.
 * `x^2 = -4`, has no real solutions, so the step stops at the isolated
 * square with `numberOfSolutions` set to `NumberOfSolutions.None`.
 *
 * @returns The step, or nothing if the equation doesn't have that form.
 */
export function solveBySquareRoot(
  before: types.NumericRelation,
  ident: types.Identifier,
): DraftStep | void {
  if (before.type !== 'Equals' || before.args.length !== 2) {
    return;
  }

  const squares = findSquares(before, ident);
  if (squares.length !== 1) {
    return;
  }
  const square = squares[0] as types.Pow;

  const isolation = isolateSquare(before, square, ident);
  if (!isolation) {
    return;
  }
  const { isolated } = isolation;
  const substeps: DraftStep[] = [];
  if (isolation.step) {
    substeps.push({
      ...isolation.step,
      section: { kind: SectionKind.IsolateSquare },
    });
  }

  // Which side the square is on, so that the variable stays on that side.
  const squareIndex = isolated.args[0].id === square.id ? 0 : 1;
  const value = isolated.args[1 - squareIndex];
  const number = evalRational(value);
  if (!number) {
    return;
  }

  if (number.compare(0) < 0) {
    return {
      kind: StepKind.SolveQuadratic,
      before,
      after: isolated,
      substeps,
      numberOfSolutions: NumberOfSolutions.None,
    };
  }

  const { base } = square;
  const withSides = (side: Node, other: Node): types.Eq =>
    builders.eq(squareIndex === 0 ? [side, other] : [other, side]);

  // `x^2 = 0` -> `x = 0`: there's only one root, so no `\pm`.
  const isZero = number.equals(0);
  const rooted = withSides(
    base,
    isZero ? value : builders.unaryplusminus(builders.sqrt(value)),
  );
  substeps.push({
    kind: StepKind.TakeSquareRootOfBothSides,
    before: isolated,
    after: rooted,
    substeps: [],
    section: { kind: SectionKind.TakeSquareRoot },
  });

  // Simplify the root, e.g. `\pm\sqrt{4}` -> `\pm 2`. Only that side
  // changes, so the step is laid out like a linear equation's 'simplify the
  // right side' step.
  let rootSide = rooted.args[1 - squareIndex];
  let current: types.Eq = rooted;
  // A zero written as an expression, e.g. `x^2 = 1 - 1`, is simplified too.
  const simplified = simplify(rootSide);
  if (simplified) {
    rootSide = simplified.after;
    current = withSides(base, rootSide);
    substeps.push({
      kind:
        squareIndex === 0
          ? StepKind.SimplifyRightHandSide
          : StepKind.SimplifyLeftHandSide,
      before: rooted,
      after: current,
      substeps: simplified.substeps,
    });
  }

  let equations: types.Eq[] = [current];
  if (rootSide.type === 'UnaryPlusMinus') {
    const links: NodeLink[] = [];
    const positive = rootSide.arg;
    const negative = builders.neg(cloneNode(positive, links));
    links.push([rootSide.id, positive.id], [rootSide.id, negative.id]);
    equations = [
      withSides(base, positive),
      withSides(cloneNode(base, links), negative),
    ];
    substeps.push({
      kind: StepKind.SplitPlusMinus,
      before: current,
      // @ts-expect-error: TypeScript doesn't know there are two equations.
      after: builders.sequence(equations),
      substeps: [],
      links,
      section: { kind: SectionKind.SplitIntoCases },
    });
  }

  const solutions: Node[] = [];
  for (const equation of equations) {
    if (isSolvedFor(equation, ident)) {
      solutions.push(equation);
      continue;
    }
    const step = solveLinear(equation, ident);
    if (
      !step ||
      step.numberOfSolutions !== NumberOfSolutions.One ||
      !isSolvedFor(step.after as types.NumericRelation, ident)
    ) {
      return;
    }
    substeps.push({
      ...step,
      section: { kind: SectionKind.SolveFor, variable: ident },
    });
    solutions.push(step.after);
  }

  return {
    kind: StepKind.SolveQuadratic,
    before,
    after:
      solutions.length === 1
        ? solutions[0]
        : // @ts-expect-error: TypeScript doesn't know there are two solutions.
          builders.sequence(solutions),
    substeps,
  };
}
