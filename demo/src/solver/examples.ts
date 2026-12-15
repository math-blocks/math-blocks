import type * as Solver from '@math-blocks/solver';

import type { SolverSettings } from './parse-options';

export type Example = {
  // The problem as TeX, which Tex.parse turns into the editor's row.
  readonly tex: string;
  // The problem as plain text, for the menu item's accessible name.
  readonly label: string;
  // What the solver does with it.
  readonly action: Solver.Problem['type'];
  // The variable the action is for, when it could be for more than one, e.g.
  // the variable to differentiate with respect to.
  readonly variable?: string;
  // How it reads its letters, when that isn't `DEFAULT_SETTINGS`, e.g. `e`
  // as a variable. Picking the example applies them.
  readonly settings?: SolverSettings;
  // A word after the problem in the menu, where its group doesn't say what
  // the solver does with it.
  readonly note?: string;
};

export type ExampleGroup = {
  readonly name: string;
  readonly examples: readonly Example[];
};

/**
 * The problems in the Solver page's Examples menu, grouped by what the solver
 * does with them. Each one solves; examples.test.ts checks that it does.
 * `x^2 − 9 = 0` and factoring `x^2 − 9` are left out because the solver can't
 * factor a difference of squares yet.
 */
export const EXAMPLE_GROUPS: readonly ExampleGroup[] = [
  {
    name: 'Systems of equations',
    examples: [
      {
        tex: '3x − y = 6, x + 2y = −1',
        label: '3x − y = 6, x + 2y = −1',
        action: 'SolveSystemOfEquations',
      },
      {
        tex: '2x + 3y = 7, x − y = 1',
        label: '2x + 3y = 7, x − y = 1',
        action: 'SolveSystemOfEquations',
      },
    ],
  },
  {
    name: 'Linear equations',
    examples: [
      {
        tex: '2x + 6 = 10',
        label: '2x + 6 = 10',
        action: 'SolveLinearRelation',
      },
      {
        tex: '5(x − 2) = 3x + 4',
        label: '5(x − 2) = 3x + 4',
        action: 'SolveLinearRelation',
      },
      {
        tex: '2x + 3y − 7 = x − y + 1',
        label: '2x + 3y − 7 = x − y + 1',
        action: 'SolveLinearRelation',
        note: 'two variables',
      },
    ],
  },
  {
    name: 'Quadratic equations',
    examples: [
      {
        tex: 'x^2 + 5x + 6 = 0',
        label: 'x² + 5x + 6 = 0',
        action: 'SolveQuadraticEquation',
      },
      {
        tex: 'x^2 − x − 6 = 0',
        label: 'x² − x − 6 = 0',
        action: 'SolveQuadraticEquation',
      },
      {
        tex: 'e^2 − 5e + 6 = 0',
        label: 'e² − 5e + 6 = 0',
        action: 'SolveQuadraticEquation',
        note: 'e is a variable',
        settings: { functions: ['f', 'g', 'h'], eIsConstant: false },
      },
    ],
  },
  {
    name: 'Rational equations',
    examples: [
      {
        tex: '\\frac{1}{x} + 1 = 2',
        label: '1/x + 1 = 2',
        action: 'SolveRationalEquation',
      },
      {
        tex: '\\frac{x}{x + 1} = 2',
        label: 'x/(x + 1) = 2',
        action: 'SolveRationalEquation',
      },
      {
        tex: '\\frac{x}{x − 1} = \\frac{1}{x − 1}',
        label: 'x/(x − 1) = 1/(x − 1)',
        action: 'SolveRationalEquation',
        note: 'extraneous solution',
      },
    ],
  },
  {
    name: 'Derivatives',
    examples: [
      {
        tex: 'f(x) = x^3 − 4x^2 + 5',
        label: 'f(x) = x³ − 4x² + 5',
        action: 'Differentiate',
        variable: 'x',
        note: 'function',
      },
      {
        tex: 'g(x) = \\frac{1}{x} + 2x',
        label: 'g(x) = 1/x + 2x',
        action: 'Differentiate',
        variable: 'x',
        note: 'function',
      },
      {
        tex: 'y = x^2 − 6x + 1',
        label: 'y = x² − 6x + 1',
        action: 'Differentiate',
        variable: 'x',
        note: 'graph',
      },
      {
        tex: 'y = e^x + x^2',
        label: 'y = eˣ + x²',
        action: 'Differentiate',
        variable: 'x',
        note: 'graph',
      },
      {
        tex: 'x = 2y + 3',
        label: 'x = 2y + 3',
        action: 'Differentiate',
        variable: 'x',
        note: 'with respect to x',
      },
      {
        tex: 'z = x^2y + 3y',
        label: 'z = x²y + 3y',
        action: 'Differentiate',
        variable: 'x',
        note: 'partial',
      },
      {
        tex: 'y = (x^2 + 1)(3x − 2)',
        label: 'y = (x² + 1)(3x − 2)',
        action: 'Differentiate',
        variable: 'x',
        note: 'product rule',
      },
      {
        tex: 'f(x) = \\frac{x}{x + 1}',
        label: 'f(x) = x/(x + 1)',
        action: 'Differentiate',
        variable: 'x',
        note: 'quotient rule',
      },
      {
        tex: 'y = e^{x^2}',
        label: 'y = e^(x²)',
        action: 'Differentiate',
        variable: 'x',
        note: 'chain rule',
      },
      {
        tex: 'y = (x^2 + 1)^5',
        label: 'y = (x² + 1)⁵',
        action: 'Differentiate',
        variable: 'x',
        note: 'chain rule',
      },
    ],
  },
  {
    name: 'Simplify or factor',
    examples: [
      {
        tex: '2(x + 3) − 4x',
        label: '2(x + 3) − 4x',
        action: 'SimplifyExpression',
        note: 'simplify',
      },
      {
        tex: '\\frac{1}{2} + \\frac{1}{3}',
        label: '1/2 + 1/3',
        action: 'SimplifyExpression',
        note: 'simplify',
      },
      {
        tex: '\\sqrt{12} + \\sqrt{27}',
        label: '√12 + √27',
        action: 'SimplifyExpression',
        note: 'simplify',
      },
      {
        tex: '2\\sqrt{3} \\cdot 5\\sqrt{6}',
        label: '2√3 · 5√6',
        action: 'SimplifyExpression',
        note: 'simplify',
      },
      {
        tex: 'x^2 + 5x + 6',
        label: 'x² + 5x + 6',
        action: 'FactorPolynomial',
        note: 'factor',
      },
    ],
  },
];
