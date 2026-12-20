import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';

/**
 * A run of text in a label, or a variable's name, which is drawn in italics.
 */
export type LabelPart =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'variable'; readonly name: string };

export type ProblemAction = {
  readonly label: readonly LabelPart[];
  readonly problem: Solver.Problem;
};

/**
 * What the Problem panel shows under the math field:
 * - `typing`: the input doesn't parse yet.
 * - `none`: the solver can't do anything with it.
 * - `actions`: what the input is, and a button for each action that works on
 *   it, the first being the main one.
 */
export type ProblemState =
  | { readonly type: 'typing' }
  | { readonly type: 'none' }
  | {
      readonly type: 'actions';
      readonly description: readonly LabelPart[];
      readonly actions: readonly ProblemAction[];
    };

const text = (value: string): LabelPart => ({ type: 'text', text: value });

const variable = (name: string): LabelPart => ({ type: 'variable', name });

/**
 * The variables as a list, e.g. x, "x and y", or "x, y and z".
 */
const listVariables = (names: readonly string[]): LabelPart[] => {
  const parts: LabelPart[] = [];
  names.forEach((name, index) => {
    if (index > 0) {
      parts.push(text(index === names.length - 1 ? ' and ' : ', '));
    }
    parts.push(variable(name));
  });
  return parts;
};

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'];

const countWord = (count: number): string =>
  NUMBER_WORDS[count] ?? String(count);

/**
 * The degree of a term made of numbers, variables and whole powers of
 * variables, such as 2, 5x or 3x^2 y, or undefined for any other term.
 */
const termDegree = (node: Semantic.types.Node): number | undefined => {
  switch (node.type) {
    case 'Number':
      return 0;
    case 'Identifier':
      return 1;
    case 'Neg':
      return termDegree(node.arg);
    case 'Power': {
      const { base, exp } = node;
      if (base.type !== 'Identifier' || exp.type !== 'Number') {
        return undefined;
      }
      const power = Number(exp.value);
      return Number.isInteger(power) && power >= 0 ? power : undefined;
    }
    case 'Mul': {
      let degree = 0;
      for (const factor of node.args) {
        const factorDegree = termDegree(factor);
        if (factorDegree === undefined) {
          return undefined;
        }
        degree += factorDegree;
      }
      return degree;
    }
    default:
      return undefined;
  }
};

/**
 * The degree of a polynomial written as a sum of terms, or undefined when the
 * expression isn't one, e.g. when it has parentheses or fractions with a
 * variable in them.
 */
const polynomialDegree = (node: Semantic.types.Node): number | undefined => {
  const terms = node.type === 'Add' ? node.args : [node];
  let degree = 0;
  for (const term of terms) {
    const d = termDegree(term);
    if (d === undefined) {
      return undefined;
    }
    degree = Math.max(degree, d);
  }
  return degree;
};

const POLYNOMIAL_NAMES: Record<number, string> = {
  1: 'linear',
  2: 'quadratic',
  3: 'cubic',
};

const describeExpression = (
  node: Semantic.types.Node,
  variables: readonly string[],
): LabelPart[] => {
  if (variables.length === 0) {
    return [text('An expression with numbers only')];
  }
  const degree = polynomialDegree(node);
  const name = degree !== undefined ? POLYNOMIAL_NAMES[degree] : undefined;
  return [
    text(name ? `A ${name} expression in ` : 'An expression in '),
    ...listVariables(variables),
  ];
};

/**
 * What the panel says it sees, e.g. "A linear equation in x and y".
 */
const describe = (
  node: Semantic.types.Node,
  { kind, variables }: Solver.ApplicableProblems,
): LabelPart[] => {
  const inVariables =
    variables.length > 0 ? [text(' in '), ...listVariables(variables)] : [];
  switch (kind) {
    case 'expression':
      return describeExpression(node, variables);
    case 'function':
      // The variables it's a function of, e.g. x in f(x) = x^2.
      return variables.length > 0
        ? [text('A function of '), ...listVariables(variables)]
        : [text('A function')];
    case 'system of linear equations':
    case 'system of equations': {
      const count = node.type === 'Sequence' ? node.args.length : 0;
      const linear = kind === 'system of linear equations' ? 'linear ' : '';
      return [
        text(`A system of ${countWord(count)} ${linear}equations`),
        ...inVariables,
      ];
    }
    case 'linear equation':
    case 'linear inequality':
    case 'quadratic equation':
      return [text(`A ${kind}`), ...inVariables];
    case 'equation':
    case 'inequality':
      return [text(`An ${kind}`), ...inVariables];
    case 'angle':
      return [text('An angle')];
    case 'other':
      return [text('Something the solver doesn’t know')];
  }
};

const actionLabel = (problem: Solver.Problem): LabelPart[] => {
  switch (problem.type) {
    case 'Differentiate':
      return [
        text('Differentiate with respect to '),
        variable(problem.variable.name),
      ];
    case 'EvaluateExpression':
      return [text('Evaluate')];
    case 'FactorPolynomial':
      return [text('Factor')];
    case 'SimplifyExpression':
      return [text('Simplify')];
    case 'SolveSystemOfEquations':
      return [text('Solve the system')];
    case 'SolveLinearRelation':
    case 'SolveQuadraticEquation':
      return [text('Solve for '), variable(problem.variable.name)];
    case 'ConvertAngle':
      return [
        text(
          problem.to === 'radian' ? 'Convert to radians' : 'Convert to degrees',
        ),
      ];
    case 'FindCoterminalAngle':
      return [text('Find the coterminal angle')];
    case 'FindReferenceAngle':
      return [text('Find the reference angle')];
    case 'FindArcLength':
      return [text('Find the arc length')];
  }
};

/**
 * The text of a label, for an accessible name or a test.
 */
export const labelText = (label: readonly LabelPart[]): string =>
  label.map((part) => (part.type === 'text' ? part.text : part.name)).join('');

/**
 * A button for each of `problems`, with one "Solve for x" for each variable.
 * The solver could take an equation in x as both linear and quadratic, and
 * then the problem that fits what the equation is called wins, so that a
 * quadratic equation is solved as one.
 */
export const uniqueActions = (
  problems: readonly Solver.Problem[],
  kind: Solver.NodeKind,
): ProblemAction[] => {
  const actions: ProblemAction[] = [];
  const indexByLabel = new Map<string, number>();
  for (const problem of problems) {
    const label = actionLabel(problem);
    const key = labelText(label);
    const index = indexByLabel.get(key);
    if (index === undefined) {
      indexByLabel.set(key, actions.length);
      actions.push({ label, problem });
    } else if (
      kind === 'quadratic equation' &&
      problem.type === 'SolveQuadraticEquation'
    ) {
      actions[index] = { label, problem };
    }
  }
  return actions;
};

/**
 * The problem to solve when an example is picked: the one of its action, else
 * the panel's main action, or undefined when nothing fits.
 */
export const getExampleProblem = (
  node: Semantic.types.Node | null,
  action: Solver.Problem['type'],
  // The variable the action is for, e.g. the x in "Differentiate with respect
  // to x". Any variable will do when it's left out.
  variableName?: string,
): Solver.Problem | undefined => {
  if (!node) {
    return undefined;
  }
  const { kind, problems } = Solver.getApplicableProblems(node);
  return (
    problems.find(
      (problem) =>
        problem.type === action &&
        (variableName === undefined ||
          ('variable' in problem && problem.variable.name === variableName)),
    ) ?? uniqueActions(problems, kind)[0]?.problem
  );
};

/**
 * What the Problem panel offers for `node`, the math field's input as parsed,
 * or null when it doesn't parse.
 */
export const getProblemState = (
  node: Semantic.types.Node | null,
): ProblemState => {
  if (!node) {
    return { type: 'typing' };
  }

  const applicable = Solver.getApplicableProblems(node);

  const actions = uniqueActions(applicable.problems, applicable.kind);

  if (actions.length === 0) {
    return { type: 'none' };
  }

  return {
    type: 'actions',
    description: describe(node, applicable),
    actions,
  };
};
