import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';

const { NodeType } = Semantic;

export type CheckStepResult =
  | {
      /** Both steps have the same solution. */
      readonly status: 'equivalent';
      readonly answer: Semantic.types.Node;
      /**
       * Whether `next` is a finished answer in simplest form: the variable
       * alone on one side and a simplified number on the other, such as
       * `x = 5/2` or `x = 2.5`, or for an expression, a simplified number
       * such as `0.75`. It's false for a correct step that still has work
       * left, such as `x = 5 * 1/2`, `x = 10/4` or `2x = 5`. See
       * `Semantic.util.isSimplifiedNumber`.
       *
       * TODO(#743): answers that aren't numbers, such as `5x`, are never
       * considered simplified yet.
       */
      readonly simplified: boolean;
    }
  | {
      /** The steps have different solutions. */
      readonly status: 'not-equivalent';
      readonly prevAnswer: Semantic.types.Node;
      readonly nextAnswer: Semantic.types.Node;
    }
  | ({
      /** The solver couldn't solve one of the steps, so we can't tell. */
      readonly status: 'unknown';
    } & UnsolvedReason);

/**
 * Why `checkStep` couldn't tell whether a step is valid. These are codes for
 * the app to word (and translate) itself, not text to show.
 */
export type UnsolvedReason =
  | {
      /**
       * The solver ran out of its budget. `limit` says which one, but a
       * student can't act on it, so an app will usually show one message
       * for all of them, such as "This is too complicated to check".
       */
      readonly reason: 'gave-up';
      readonly limit: Solver.GaveUpReason;
    }
  | {
      /**
       * - 'not-one-variable': a step is an equation or inequality, but the
       *   two steps don't share exactly one variable, such as `x + y = 5`,
       *   or `x + 1 = 3` followed by `y + 1 = 3`.
       * - 'unsolved-relation': the solver can't solve the equation or
       *   inequality, such as a cubic, a quadratic inequality, or one with
       *   the variable in an exponent.
       */
      readonly reason: 'not-one-variable' | 'unsolved-relation';
    };

type Solved =
  | {
      readonly kind: 'expression' | 'relation';
      readonly answer: Semantic.types.Node;
    }
  | ({ readonly kind: 'unsolved' } & UnsolvedReason);

const RELATION_TYPES: readonly string[] = [
  NodeType.Equals,
  NodeType.NotEquals,
  NodeType.LessThan,
  NodeType.LessThanOrEquals,
  NodeType.GreaterThan,
  NodeType.GreaterThanOrEquals,
];

const isNumericRelation = (
  node: Semantic.types.Node,
): node is Semantic.types.NumericRelation => RELATION_TYPES.includes(node.type);

const IGNORED_KEYS = ['id', 'loc', 'source', 'type', 'implicit', 'subtraction'];

const isNode = (value: unknown): value is Semantic.types.Node =>
  typeof value === 'object' && value !== null && 'type' in value;

/**
 * Rewrites `<` and `≤` as `>` and `≥` with their sides swapped, so that
 * `x < 3` and `3 > x` get the same canonical string. This only goes one way:
 * mapping `>` back to `<` as well would swap the two spellings instead of
 * making them match.
 */
const TO_GREATER_THAN: Readonly<Record<string, string>> = {
  [NodeType.LessThan]: NodeType.GreaterThan,
  [NodeType.LessThanOrEquals]: NodeType.GreaterThanOrEquals,
};

/**
 * Nodes whose children can appear in any order once they've been turned into
 * canonical strings. For `Add`, this relies on `canonicalString` ignoring the
 * `subtraction` flag: `x - 2` is `x + (-2)`, so its terms can be reordered to
 * `-2 + x` without changing its value. Sorting the raw nodes instead would move a
 * subtraction to the front, where it would read as a different expression.
 */
const UNORDERED: readonly string[] = [
  NodeType.Add,
  NodeType.Mul,
  NodeType.Equals,
  NodeType.NotEquals,
  // A quadratic's solutions, e.g. `x = -2, x = -3`.
  'Sequence',
];

const evalRelation = (
  relation: Semantic.types.NumericRelation,
): boolean | undefined => {
  if (relation.args.length !== 2) {
    return undefined;
  }
  try {
    const [left, right] = relation.args.map((arg) =>
      Semantic.util.evalNode(arg),
    );
    switch (relation.type) {
      case NodeType.Equals:
        return left.equals(right);
      case NodeType.NotEquals:
        return !left.equals(right);
      case NodeType.LessThan:
        return left.compare(right) < 0;
      case NodeType.LessThanOrEquals:
        return left.compare(right) <= 0;
      case NodeType.GreaterThan:
        return left.compare(right) > 0;
      case NodeType.GreaterThanOrEquals:
        return left.compare(right) >= 0;
      default:
        return undefined;
    }
  } catch {
    // evalNode throws on anything that isn't a number.
    return undefined;
  }
};

/**
 * Returns a string that's the same for two answers that differ only in ways
 * that don't change their meaning: term and factor order, which side of an
 * equation is which, implicit versus explicit multiplication, and whether a
 * negative was written as subtraction, and the order of a quadratic's
 * solutions. A relation with no variables, such as `0 = 0`, becomes `true`
 * or `false`.
 */
const canonicalString = (node: Semantic.types.Node): string => {
  if (node.type === NodeType.Identifier) {
    return node.name;
  }
  if (node.type === NodeType.Number) {
    return node.value;
  }
  // No solutions, which matches a relation between numbers that's false:
  // a quadratic with no real solutions, or a rational equation whose
  // solutions were all extraneous.
  if (node.type === NodeType.False || node.type === NodeType.EmptySet) {
    return 'false';
  }
  if (isNumericRelation(node) && getVariableNames(node).size === 0) {
    const value = evalRelation(node);
    if (value !== undefined) {
      return String(value);
    }
  }

  let type: string = node.type;
  let children: string[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (IGNORED_KEYS.includes(key) || value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      children.push(
        ...value.map((v) =>
          isNode(v) ? canonicalString(v) : JSON.stringify(v),
        ),
      );
    } else if (isNode(value)) {
      children.push(`${key}:${canonicalString(value)}`);
    } else {
      children.push(`${key}:${JSON.stringify(value)}`);
    }
  }

  if (type in TO_GREATER_THAN) {
    type = TO_GREATER_THAN[type];
    children = [...children].reverse();
  }
  if (UNORDERED.includes(type)) {
    children = [...children].sort();
  }
  return `(${type} ${children.join(' ')})`;
};

const getVariableNames = (node: Semantic.types.Node): Set<string> => {
  const names = new Set<string>();
  Semantic.util.traverse(node, {
    exit: (n) => {
      if (n.type === NodeType.Identifier) {
        names.add(n.name);
      }
    },
  });
  return names;
};

/**
 * Whether `answer` is fully solved for `variable`: the variable alone on one
 * side of each relation, or no variable at all. Quadratic equations give a
 * sequence of such relations.
 */
const isSolvedFor = (
  answer: Semantic.types.Node,
  variable: Semantic.types.Identifier,
): boolean => {
  if (answer.type === 'Sequence') {
    return answer.args.every((arg) => isSolvedFor(arg, variable));
  }
  // A rational equation whose solutions were all extraneous.
  if (answer.type === NodeType.EmptySet) {
    return true;
  }
  if (!isNumericRelation(answer)) {
    return false;
  }
  if (getVariableNames(answer).size === 0) {
    return true;
  }
  if (answer.args.length !== 2) {
    return false;
  }
  const isVariable = (n: Semantic.types.Node): boolean =>
    n.type === NodeType.Identifier && n.name === variable.name;
  const [left, right] = answer.args;
  return (
    (isVariable(left) && !getVariableNames(right).has(variable.name)) ||
    (isVariable(right) && !getVariableNames(left).has(variable.name))
  );
};

/**
 * Returns the degree of `node` as a polynomial in `variable`, e.g. 2 for
 * `x^2 + 5x + 6`. Returns `undefined` if `node` isn't a polynomial in
 * `variable`, such as when the variable is in a denominator or an exponent.
 */
const polynomialDegree = (
  node: Semantic.types.Node,
  variable: Semantic.types.Identifier,
): number | undefined => {
  const hasVariable = (n: Semantic.types.Node): boolean =>
    getVariableNames(n).has(variable.name);

  const factorDegree = (factor: Semantic.types.Node): number | undefined => {
    if (!hasVariable(factor)) {
      return 0;
    }
    switch (factor.type) {
      case NodeType.Identifier:
        return 1;
      case NodeType.Neg:
        return factorDegree(factor.arg);
      case NodeType.Power: {
        const { base, exp } = factor;
        if (
          base.type === NodeType.Identifier &&
          exp.type === NodeType.Number &&
          Number.isInteger(Number(exp.value))
        ) {
          return Number(exp.value);
        }
        return undefined;
      }
      case NodeType.Div: {
        // A numeric denominator, as in `x / 2`, doesn't change the degree.
        const [numerator, denominator] = factor.args;
        return hasVariable(denominator) ? undefined : termDegree(numerator);
      }
      case NodeType.Mul:
      case NodeType.Add:
        return termDegree(factor);
      default:
        return undefined;
    }
  };

  // The degree of a sum is its highest-degree term. The degree of a product
  // is the sum of its factors' degrees, so `x * x` has degree 2.
  const termDegree = (term: Semantic.types.Node): number | undefined => {
    if (term.type === NodeType.Add) {
      let max = 0;
      for (const t of term.args) {
        const d = termDegree(t);
        if (d === undefined) {
          return undefined;
        }
        max = Math.max(max, d);
      }
      return max;
    }
    let total = 0;
    for (const factor of Semantic.util.getFactors(term)) {
      const d = factorDegree(factor);
      if (d === undefined) {
        return undefined;
      }
      total += d;
    }
    return total;
  };

  return termDegree(node);
};

const solveRelation = (
  relation: Semantic.types.NumericRelation,
  variable: Semantic.types.Identifier,
): Semantic.types.Node | Solver.GaveUp | undefined => {
  if (relation.args.length !== 2) {
    // Chained relations such as `1 < x < 3` aren't supported.
    return undefined;
  }

  // An equation with the variable in a denominator, such as
  // `\frac{1}{x} + 1 = 2`. Its answer leaves out the values that make a
  // denominator zero, so `\frac{x}{x} = 1 -> x = x` isn't equivalent: the
  // first holds for every `x` but 0, the second for every `x`.
  if (relation.type === NodeType.Equals) {
    const rational = Solver.solveProblem({
      type: 'SolveRationalEquation',
      relation,
      variable,
    });
    if (Solver.isGaveUp(rational)) {
      return rational;
    }
    if (rational) {
      return isSolvedFor(rational.answer, variable)
        ? rational.answer
        : undefined;
    }
  }

  // Move every term to the left and simplify, so that `x^2 + 5x = -6`
  // becomes `x^2 + 5x + 6`. This tells us the relation's degree, and it's
  // the `... = 0` form the quadratic solver needs.
  const [left, right] = relation.args;
  const difference = Semantic.builders.add([
    left,
    Semantic.builders.neg(right, true),
  ]);
  const simplified = Solver.solveProblem({
    type: 'SimplifyExpression',
    expression: difference,
  });
  if (Solver.isGaveUp(simplified)) {
    return simplified;
  }
  const leftSide = simplified ? simplified.answer : difference;
  const degree = polynomialDegree(leftSide, variable);

  if (degree === 2) {
    // Only equations can be quadratic here; the solver doesn't handle
    // quadratic inequalities.
    if (relation.type !== NodeType.Equals) {
      return undefined;
    }
    // Try the equation as written first: `(x - 1)^2 = 7` can be solved by
    // taking square roots, but not once it's expanded to `x^2 - 2x - 6 = 0`.
    const zeroForm = Semantic.builders.eq([
      leftSide,
      Semantic.builders.number('0'),
    ]);
    // Skip the second form when it's the equation as written.
    const forms =
      canonicalString(relation) === canonicalString(zeroForm)
        ? [relation]
        : [relation, zeroForm];
    for (const quadraticRelation of forms) {
      const quadratic = Solver.solveProblem({
        type: 'SolveQuadraticEquation',
        relation: quadraticRelation,
        variable,
      });
      if (Solver.isGaveUp(quadratic)) {
        return quadratic;
      }
      if (quadratic?.numberOfSolutions === Solver.NumberOfSolutions.None) {
        // No real solutions, e.g. `x^2 = -4`.
        return Semantic.builders.false();
      }
      // Check the answer, since the solver can return a step that doesn't
      // isolate the variable.
      if (quadratic && isSolvedFor(quadratic.answer, variable)) {
        return quadratic.answer;
      }
    }
    return undefined;
  }

  if (degree !== undefined && degree > 2) {
    // Neither solver handles cubics or higher.
    return undefined;
  }

  // Degree 0 or 1, or not a polynomial in the variable. The linear solver
  // handles terms on both sides, so give it the original relation.
  const linear = Solver.solveProblem({
    type: 'SolveLinearRelation',
    relation,
    variable,
  });
  if (Solver.isGaveUp(linear)) {
    return linear;
  }
  // As above, check that the variable is isolated rather than trusting the
  // solver's answer.
  return linear && isSolvedFor(linear.answer, variable)
    ? linear.answer
    : undefined;
};

/**
 * The relations that `node` stands for: each relation of a sequence, such as
 * a quadratic's `x = 2, x = -2`, with each `\pm` split into its two signs,
 * so `x = \pm 2` stands for `x = 2` and `x = -2`. Returns `undefined` if
 * `node` isn't a relation or a sequence of them.
 */
const getRelations = (
  node: Semantic.types.Node,
): Semantic.types.NumericRelation[] | undefined => {
  const items = node.type === 'Sequence' ? node.args : [node];
  const relations: Semantic.types.NumericRelation[] = [];
  for (const item of items) {
    if (!isNumericRelation(item)) {
      return undefined;
    }
    relations.push(
      ...(splitPlusMinus(item) as Semantic.types.NumericRelation[]),
    );
  }
  return relations;
};

/**
 * `node` with its first `\pm` replaced by `+` and by `-`, and so on for each
 * `\pm` after it, e.g. `x = \pm 2` -> `[x = 2, x = -2]`. A `\mp` is split the
 * same way, minus first. Returns `[node]` if it has neither.
 */
const splitPlusMinus = (node: Semantic.types.Node): Semantic.types.Node[] => {
  let sign:
    | Semantic.types.UnaryPlusMinus
    | Semantic.types.UnaryMinusPlus
    | undefined;
  Semantic.util.traverse(node, {
    enter: (n) => {
      if (
        !sign &&
        (n.type === 'UnaryPlusMinus' || n.type === 'UnaryMinusPlus')
      ) {
        sign = n;
      }
    },
  });
  if (!sign) {
    return [node];
  }
  const { id, arg } = sign;
  const replace = (replacement: Semantic.types.Node): Semantic.types.Node =>
    Semantic.util.traverse(node, {
      exit: (n) => (n.id === id ? replacement : undefined),
    });
  const plus = splitPlusMinus(replace(arg));
  const minus = splitPlusMinus(replace(Semantic.builders.neg(arg)));
  return sign.type === 'UnaryPlusMinus'
    ? [...plus, ...minus]
    : [...minus, ...plus];
};

const solve = (
  node: Semantic.types.Node,
  variable: Semantic.types.Identifier | undefined,
): Solved => {
  const relations = getRelations(node);
  if (relations && relations.length > 1) {
    // Solve each relation on its own, e.g. `x - 1 = \pm 2` as `x - 1 = 2`
    // and `x - 1 = -2`, and list all of their solutions.
    const answers: Semantic.types.Node[] = [];
    for (const relation of relations) {
      const solved = solve(relation, variable);
      if (solved.kind !== 'relation') {
        return solved;
      }
      answers.push(
        ...(solved.answer.type === 'Sequence'
          ? solved.answer.args
          : [solved.answer]),
      );
    }
    return {
      kind: 'relation',
      // @ts-expect-error: TypeScript doesn't know there are two or more.
      answer: Semantic.builders.sequence(answers),
    };
  }

  if (isNumericRelation(node)) {
    if (!variable) {
      return { kind: 'unsolved', reason: 'not-one-variable' };
    }
    const answer = solveRelation(node, variable);
    if (Solver.isGaveUp(answer)) {
      return { kind: 'unsolved', reason: 'gave-up', limit: answer.reason };
    }
    return answer
      ? { kind: 'relation', answer }
      : { kind: 'unsolved', reason: 'unsolved-relation' };
  }

  // `simplify` returns nothing when there's nothing left to simplify, in
  // which case the expression is its own answer.
  const solution = Solver.solveProblem({
    type: 'SimplifyExpression',
    expression: node,
  });
  if (Solver.isGaveUp(solution)) {
    return { kind: 'unsolved', reason: 'gave-up', limit: solution.reason };
  }
  return { kind: 'expression', answer: solution ? solution.answer : node };
};

/**
 * The inverse of each relation, for when its sides are swapped, so that
 * `3 > x` reads as `x < 3`.
 */
const SWAPPED: Readonly<Record<string, string>> = {
  [NodeType.Equals]: NodeType.Equals,
  [NodeType.NotEquals]: NodeType.NotEquals,
  [NodeType.LessThan]: NodeType.GreaterThan,
  [NodeType.LessThanOrEquals]: NodeType.GreaterThanOrEquals,
  [NodeType.GreaterThan]: NodeType.LessThan,
  [NodeType.GreaterThanOrEquals]: NodeType.LessThanOrEquals,
};

type Value = ReturnType<typeof Semantic.util.evalNode>;

/** A solved relation with the variable on the left, e.g. `x < 5/2`. */
type NumericAnswer = {
  /**
   * The relation's node type with the variable on the left, e.g.
   * `NodeType.GreaterThan` for both `x > 3` and `3 < x`. Two answers only
   * match if their types match, so `x > 3` doesn't match `x < 3` or
   * `x ≥ 3`.
   */
  readonly type: string;
  /** The name of the variable, e.g. `x`. */
  readonly variable: string;
  /** The exact value the variable is compared with, e.g. 3. */
  readonly value: Value;
  /** The side of the relation that gives the value, as written. */
  readonly node: Semantic.types.Node;
};

/**
 * Returns the exact value of `node`, or `undefined` if it isn't a number,
 * e.g. because it contains a variable or a power.
 */
const evalNumber = (node: Semantic.types.Node): Value | undefined => {
  try {
    return Semantic.util.evalNode(node);
  } catch {
    // evalNode throws on anything that isn't a number.
    return undefined;
  }
};

/**
 * Turns a solved relation such as `x = 5/2` or `2.5 > x` into a
 * `NumericAnswer`, with the variable moved to the left. A quadratic's
 * sequence of solutions gives one answer per solution. Returns `undefined`
 * if any relation doesn't have a variable alone on one side and a number on
 * the other.
 */
const toNumericAnswers = (
  node: Semantic.types.Node,
): NumericAnswer[] | undefined => {
  if (node.type === 'Sequence') {
    const answers: NumericAnswer[] = [];
    for (const arg of node.args) {
      const argAnswers = toNumericAnswers(arg);
      if (!argAnswers) {
        return undefined;
      }
      answers.push(...argAnswers);
    }
    return answers;
  }
  if (!isNumericRelation(node) || node.args.length !== 2) {
    return undefined;
  }
  const [left, right] = node.args;
  if (left.type === NodeType.Identifier) {
    const value = evalNumber(right);
    return (
      value && [{ type: node.type, variable: left.name, value, node: right }]
    );
  }
  if (right.type === NodeType.Identifier) {
    const value = evalNumber(left);
    return (
      value && [
        { type: SWAPPED[node.type], variable: right.name, value, node: left },
      ]
    );
  }
  return undefined;
};

/**
 * Whether `next`, as written, is a finished answer in simplest form. For a
 * relation, every solution must have the variable alone on one side and a
 * simplified number on the other, e.g. `x = 5/2`, `2.5 = x` or a quadratic's
 * `x = 2, x = 3`. For an expression, `next` must itself be a simplified
 * number.
 */
const isSimplifiedAnswer = (
  next: Semantic.types.Node,
  kind: 'expression' | 'relation',
): boolean => {
  if (kind === 'expression') {
    return Semantic.util.isSimplifiedNumber(next);
  }
  // `x = \pm 2` is as simple as `x = 2, x = -2`.
  const relations = getRelations(next) ?? [next];
  return relations.every(
    (relation) =>
      toNumericAnswers(relation)?.every((answer) =>
        Semantic.util.isSimplifiedNumber(answer.node),
      ) ?? false,
  );
};

/**
 * Whether `prev` and `next` have the same answers, in any order, since a
 * quadratic's solutions can be listed either way. An answer listed twice
 * counts once, so `x = \pm 0` matches `x = 0`, and `x = 6, x = 6` matches
 * `x = 6`, which is how a rational equation lists it.
 */
const sameNumericAnswers = (
  prev: readonly NumericAnswer[],
  next: readonly NumericAnswer[],
): boolean => {
  const matches = (a: NumericAnswer, b: NumericAnswer): boolean =>
    a.type === b.type && a.variable === b.variable && a.value.equals(b.value);
  return (
    prev.every((p) => next.some((n) => matches(p, n))) &&
    next.every((n) => prev.some((p) => matches(p, n)))
  );
};

/**
 * Compares two solved answers by their numeric values. Returns `undefined`
 * when either answer isn't numeric, so the caller can fall back to comparing
 * them as written.
 *
 * `evalNode` works with exact fractions, and decimals such as `2.5` are
 * read exactly too, so equal values compare equal without a tolerance.
 */
const compareValues = (prev: Solved, next: Solved): boolean | undefined => {
  if (prev.kind === 'unsolved' || prev.kind !== next.kind) {
    return undefined;
  }
  if (prev.kind === 'expression') {
    const prevValue = evalNumber(prev.answer);
    const nextValue = evalNumber(next.answer);
    return prevValue && nextValue ? prevValue.equals(nextValue) : undefined;
  }
  const prevAnswers = toNumericAnswers(prev.answer);
  const nextAnswers = toNumericAnswers(next.answer);
  return prevAnswers && nextAnswers
    ? sameNumericAnswers(prevAnswers, nextAnswers)
    : undefined;
};

/**
 * Checks whether `next` is a valid step from `prev` by solving both and
 * comparing their solutions.
 *
 * Expressions are simplified. Equations and inequalities are solved for
 * their variable, so both must contain the same single variable. Steps
 * that the solver can't handle come back as `'unknown'` rather than
 * `'not-equivalent'`.
 *
 * Numeric answers are compared by their exact values, however they're
 * written, so `x + 3 = 5 -> x = 4/2` and `2x + 5 = 10 -> x = 2.5` are
 * equivalent. Answers that aren't numeric are compared as written. An
 * equivalent result also says whether `next` is a finished, simplified
 * answer, so a caller can accept a correct step but still ask for the
 * answer to be simplified: `x = 2.5` is simplified, while `x = 4/2` and
 * `2x = 5` aren't.
 */
export const checkStep = (
  prev: Semantic.types.Node,
  next: Semantic.types.Node,
): CheckStepResult => {
  const prevVars = getVariableNames(prev);
  const nextVars = getVariableNames(next);

  let variable: Semantic.types.Identifier | undefined;
  if (prevVars.size === 1) {
    const [name] = prevVars;
    // A relation in `next` may have lost its variable, e.g. `0 = 0`, but it
    // can't have gained a different one.
    if (nextVars.size === 0 || (nextVars.size === 1 && nextVars.has(name))) {
      variable = Semantic.builders.identifier(name);
    }
  }

  const prevSolved = solve(prev, variable);
  if (prevSolved.kind === 'unsolved') {
    const { kind: _, ...reason } = prevSolved;
    return { status: 'unknown', ...reason };
  }
  const nextSolved = solve(next, variable);
  if (nextSolved.kind === 'unsolved') {
    const { kind: _, ...reason } = nextSolved;
    return { status: 'unknown', ...reason };
  }

  // If either answer isn't numeric, compare how they're written instead.
  const equivalent =
    compareValues(prevSolved, nextSolved) ??
    (prevSolved.kind === nextSolved.kind &&
      canonicalString(prevSolved.answer) ===
        canonicalString(nextSolved.answer));
  if (equivalent) {
    return {
      status: 'equivalent',
      answer: prevSolved.answer,
      simplified: isSimplifiedAnswer(next, nextSolved.kind),
    };
  }

  return {
    status: 'not-equivalent',
    prevAnswer: prevSolved.answer,
    nextAnswer: nextSolved.answer,
  };
};
