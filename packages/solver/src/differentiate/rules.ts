import { builders, types } from '@math-blocks/semantic';

import { applyStep } from '../apply';
import { cloneNode } from '../node-utils';
import { simplifyKeepingRationalExpressions } from '../simplify/simplify';
import {
  FactKind,
  StepKind,
  type DraftStep,
  type Fact,
  type NodeLink,
} from '../types';

/**
 * What applying a rule such as the product rule to a derivative needs to
 * know about the derivative it's in.
 */
export type RuleContext = {
  /** Wraps `node` in the derivative, e.g. `d/dx(node)` or `∂/∂x(node)`. */
  readonly d: (node: types.Node) => types.Node;
  /**
   * The arguments of the functions that the rules are stated with, e.g.
   * `['x']` for `f(x)`.
   */
  readonly args: readonly string[];
  /**
   * The names of the two functions that the rules are stated with, e.g.
   * `['f', 'g']`. They're names the problem doesn't use.
   */
  readonly names: readonly [string, string];
  /**
   * The step from `diff`, the derivative of `inner` such as `d/dx(e^x)`, to
   * `inner` differentiated, or nothing when it can't be differentiated.
   */
  readonly differentiate: (
    inner: types.Node,
    diff: types.Node,
  ) => DraftStep | void;
};

// `f′(x)g(x)`, with a dot after a derivative such as `d/dx(x^2 + 1)`, since
// `d/dx(x^2 + 1)(3x - 2)` would read as the derivative of the whole product.
const derivativeTimes = (df: types.Node, g: types.Node): types.Node => {
  const isExpression =
    (df.type === 'Derivative' || df.type === 'PartialDerivative') &&
    df.arg.type !== 'Function';
  return builders.mul([df, g], !isExpression);
};

// A rule's shape, built from a function for each of its parts so that each
// part can be a fresh node every time it appears.
type Template = (
  f: () => types.Node,
  g: () => types.Node,
  df: () => types.Node,
  dg: () => types.Node,
) => types.Node;

type Rule = {
  readonly kind: StepKind.ProductRule | StepKind.QuotientRule;
  readonly fact: FactKind;
  // What the rule differentiates, e.g. `f(x)g(x)`.
  readonly lhs: (f: types.Node, g: types.Node) => types.Node;
  // Its derivative, e.g. `f′(x)g(x) + f(x)g′(x)`.
  readonly rhs: Template;
};

const productRule: Rule = {
  kind: StepKind.ProductRule,
  fact: FactKind.ProductRule,
  lhs: (f, g) => builders.mul([f, g], true),
  rhs: (f, g, df, dg) =>
    builders.add([derivativeTimes(df(), g()), builders.mul([f(), dg()], true)]),
};

const quotientRule: Rule = {
  kind: StepKind.QuotientRule,
  fact: FactKind.QuotientRule,
  lhs: (f, g) => builders.div(f, g),
  rhs: (f, g, df, dg) =>
    builders.div(
      builders.add([
        derivativeTimes(df(), g()),
        builders.neg(builders.mul([f(), dg()], true), true),
      ]),
      builders.pow(g(), builders.number('2')),
    ),
};

// A call of the function `name`, e.g. `f(x)`.
const call = (name: string, ctx: RuleContext): types.Node =>
  builders.function(
    builders.identifier(name),
    ctx.args.map((arg) => builders.identifier(arg)),
  );

const statement = (rule: Rule, ctx: RuleContext): Fact => {
  const [f, g] = ctx.names.map((name) => (): types.Node => call(name, ctx));
  return {
    kind: rule.fact,
    statement: builders.eq([
      ctx.d(rule.lhs(f(), g())),
      rule.rhs(
        f,
        g,
        () => ctx.d(f()),
        () => ctx.d(g()),
      ),
    ]),
  };
};

/**
 * The step that differentiates `derivative`, the derivative of a product of
 * `f` and `g` such as `d/dx(xe^x)`, with `rule`. Its substeps:
 * - `StepKind.RecallFact`: states the rule, e.g.
 *   `d/dx(f(x)g(x)) = f′(x)g(x) + f(x)g′(x)`.
 * - `StepKind.IdentifyFunctions`: says what the rule's functions stand for,
 *   e.g. `f(x) = x` and `g(x) = e^x`.
 * - `StepKind.SubstituteIntoFact`: puts `f` and `g` into it, e.g.
 *   `d/dx(x)e^x + x d/dx(e^x)`. When `inSum` says that `derivative` is a
 *   term of a sum, a sum it makes goes in parentheses, so that it stays one
 *   term.
 * - A step for each derivative that it puts in, e.g. `d/dx(x)` -> `1`.
 * - `StepKind.SimplifyExpression`, when the result can be simplified.
 * - `StepKind.DropParentheses`, for the parentheses that `inSum` adds.
 */
const applyRule = (
  rule: Rule,
  ctx: RuleContext,
  derivative: types.Node,
  [f, g]: readonly [types.Node, types.Node],
  inSum: boolean,
): DraftStep | void => {
  const fact = statement(rule, ctx);
  const [fName, gName] = ctx.names;
  const values = { [fName]: f, [gName]: g };

  // Every appearance of `f` and `g` is a copy, linked to the original.
  const links: NodeLink[] = [];
  const parts: { inner: types.Node; diff: types.Node }[] = [];
  const copy = (node: types.Node) => (): types.Node => cloneNode(node, links);
  const dCopy = (node: types.Node) => (): types.Node => {
    const inner = cloneNode(node, links);
    const diff = ctx.d(inner);
    parts.push({ inner, diff });
    return diff;
  };
  const substituted = rule.rhs(copy(f), copy(g), dCopy(f), dCopy(g));
  const parens =
    inSum && substituted.type === 'Add'
      ? builders.parens(substituted)
      : undefined;

  const substeps: DraftStep[] = [
    {
      kind: StepKind.RecallFact,
      before: derivative,
      after: derivative,
      substeps: [],
      links: [],
      fact,
    },
    {
      kind: StepKind.IdentifyFunctions,
      before: derivative,
      after: derivative,
      substeps: [],
      links: [],
      fact,
      values,
      definitions: builders.sequence([
        builders.eq([call(fName, ctx), cloneNode(f, [])]),
        builders.eq([call(gName, ctx), cloneNode(g, [])]),
      ]),
    },
    {
      kind: StepKind.SubstituteIntoFact,
      before: derivative,
      after: parens ?? substituted,
      substeps: [],
      links,
      fact,
      values,
    },
  ];

  // The inside of the parentheses, if any, as the steps go.
  let result: types.Node = substituted;
  for (const { inner, diff } of parts) {
    const step = ctx.differentiate(inner, diff);
    if (!step) {
      return;
    }
    substeps.push(step);
    result = applyStep(result, step);
  }

  // Like `differentiate`, keep rational expressions whole.
  const simplified = simplifyKeepingRationalExpressions(result);
  if (simplified) {
    substeps.push(simplified);
    result = simplified.after;
  }

  if (parens) {
    substeps.push({
      kind: StepKind.DropParentheses,
      // The parentheses keep their id as the steps inside them go.
      before: { ...parens, arg: result },
      after: result,
      substeps: [],
    });
  }

  return {
    kind: rule.kind,
    before: derivative,
    after: result,
    substeps,
  };
};

/** Differentiates `derivative`, e.g. `d/dx(xe^x)`, with the product rule. */
export const applyProductRule = (
  ctx: RuleContext,
  derivative: types.Node,
  factors: readonly [types.Node, types.Node],
  inSum: boolean,
): DraftStep | void => applyRule(productRule, ctx, derivative, factors, inSum);

/** Differentiates `derivative`, e.g. `d/dx(x/(1+x))`, with the quotient rule. */
export const applyQuotientRule = (
  ctx: RuleContext,
  derivative: types.Node,
  quotient: types.Div,
  inSum: boolean,
): DraftStep | void =>
  applyRule(quotientRule, ctx, derivative, quotient.args, inSum);
