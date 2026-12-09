import type { OneOrMore } from '@math-blocks/core';
import { types, builders, util, NodeType } from '@math-blocks/semantic';

import { composeLinks, finishStep } from '../../links';
import {
  choice,
  guard,
  named,
  seq,
  tryS,
  type PlainStepKind,
} from '../../rewrite/combinators';
import { bind, type Pattern } from '../../rewrite/pattern';
import { rule, type Replacement } from '../../rewrite/rule';
import { fromRule } from '../../rewrite/trace';
import type { Rule, Strategy } from '../../rewrite/types';
import { cloneNode, getIds, getNodes } from '../../node-utils';
import { getCoeff } from '../../solve-linear/util';
import {
  StepKind,
  type DraftStep,
  type NodeId,
  type NodeLink,
} from '../../types';

import { evalNumber as evalNode } from '../eval-number';

import { addFractionsSteps } from './add-fractions';

/**
 * A step of collecting like terms, applied to the whole sum.
 *
 * @param id The rule's id.
 * @param kind The kind of step.
 * @param match The pattern the sum must match.
 * @param replace Works out the step's result and substeps from the sum, or
 *   returns `undefined` if there's nothing to do.
 * @returns A strategy that takes the step at the node it's given, or fails.
 */
const phase = <K extends PlainStepKind>(
  id: string,
  kind: K,
  match: Pattern,
  replace: (node: types.Node) => Replacement | undefined,
): Strategy =>
  fromRule(
    rule({
      id,
      purpose: 'simplify',
      kind,
      match,
      replace: (_bindings, { node }) => replace(node),
    }),
  );

// A `bind` with a test, not `add(rest('terms'))`: the phases only need to
// know the node is a sum, and a pattern without a `rest` is matched without a
// generator.
const anySum = bind('sum', (node) => node.type === NodeType.Add);
const anyNode = bind('node');

const reorderLikeTerms = phase(
  'reorder-like-terms',
  StepKind.ReorderLikeTerms,
  anySum,
  (node) => orderTerms(node as types.Add),
);
const addNumberTerms = phase(
  'add-number-terms',
  StepKind.EvaluateAddition,
  anySum,
  (node) => addNumbers(node as types.Add),
);
const writeCoefficients = phase(
  'write-coefficients',
  StepKind.WriteCoefficients,
  anySum,
  (node) => writeCoeffs(node as types.Add),
);
const factorVariableParts = phase(
  'factor-variable-parts',
  StepKind.FactorVariablePartOfLikeTerms,
  anySum,
  (node) => groupTerms(node as types.Add),
);
const computeNewCoefficients = phase(
  'compute-new-coefficients',
  StepKind.ComputeNewCoefficients,
  anyNode,
  (node) => evaluteCoeffs(node),
);
const dropZeroTermsStep = phase(
  'drop-zero-terms',
  StepKind.DropAddingZero,
  anyNode,
  (node) => dropZeroTerms(node),
);
const simplifyTermsStep = phase(
  'simplify-terms',
  StepKind.SimplifyTerms,
  anyNode,
  (node) => simplifyTerms(node),
);

/**
 * Whether `node` is a sum with like terms to collect. A sum of numbers is
 * left to `eval-add`.
 */
const hasLikeTerms = (node: types.Node): boolean => {
  if (node.type !== NodeType.Add) {
    return false;
  }
  const groups = getGroups(node.args);
  const keys = [...groups.keys()];
  return (
    !(keys.length === 1 && keys[0] === null) &&
    [...groups.values()].some((group) => group.length > 1)
  );
};

/**
 * Whether `node` is a sum with like terms other than numbers, e.g. `2x + x`.
 * In `2 - 2 + x` the only like terms are numbers.
 */
const hasLikeVariableTerms = (node: types.Node): boolean =>
  node.type === NodeType.Add &&
  [...getGroups(node.args).entries()].some(
    ([key, group]) => key !== null && group.length > 1,
  );

/**
 * Collects like terms as a sequence of smaller steps, which become the
 * substeps: reorder the terms, add the numbers, write the coefficients,
 * factor out each variable part, compute the new coefficients, drop zero
 * terms and simplify the terms. Each of them is skipped when there's
 * nothing for it to do.
 *
 * When the numbers are the only like terms, e.g. `2 - 2 + x`, the step only
 * adds the numbers (moving them next to each other first, and dropping the
 * sum if it's zero), so it's an 'evaluate addition' step rather than
 * 'collect like terms'.
 */
const collectLikeTermsStrategy: Strategy = guard(
  hasLikeTerms,
  choice(
    guard(
      hasLikeVariableTerms,
      named(
        StepKind.CollectLikeTerms,
        seq(
          tryS(reorderLikeTerms),
          tryS(addNumberTerms),
          tryS(writeCoefficients),
          tryS(factorVariableParts),
          tryS(computeNewCoefficients),
          tryS(dropZeroTermsStep),
          tryS(simplifyTermsStep),
        ),
      ),
    ),
    named(
      StepKind.EvaluateAddition,
      seq(tryS(reorderLikeTerms), addNumberTerms, tryS(dropZeroTermsStep)),
    ),
  ),
);

/**
 * Collects like terms in a sum, e.g. `2x + 3 + x - 1 -> 3x + 2`.
 *
 * The step's substeps are finished (see `finishStep`), and the step's links
 * join whole terms rather than following each coefficient and variable part
 * (see `linkWholeTerms`).
 */
export const collectLikeTerms: Rule = {
  id: 'collect-like-terms',
  purpose: 'simplify',
  *apply(node, context) {
    for (const branch of collectLikeTermsStrategy(node, context)) {
      if (branch.type !== 'step') {
        continue;
      }
      const { step } = branch;
      const finished = step.substeps.map((substep) => finishStep(substep));
      if (step.kind === StepKind.EvaluateAddition && finished.length === 1) {
        // Only adding the numbers, e.g. `2 - 2 + x -> 0 + x`: the step is
        // that substep, rather than a step wrapping a step of the same kind.
        yield finished[0];
        continue;
      }
      yield {
        ...step,
        substeps: finished,
        links: linkWholeTerms(
          node as types.Add,
          step.after,
          composeLinks(node, step.after, finished),
        ),
      };
    }
  },
};

/**
 * Widens each link to the whole terms its nodes are part of, e.g. `3x, x ->
 * 4x` rather than `3, x, x -> 4x`.  The substeps follow each coefficient and
 * variable part on its own, but the step as a whole collects terms.
 */
const linkWholeTerms = (
  before: types.Add,
  after: types.Node,
  links: readonly NodeLink[],
): readonly NodeLink[] => {
  const termOf = (terms: readonly types.Node[], id: NodeId): NodeId =>
    terms.find((term) => getIds(term).has(id))?.id ?? id;
  const afterTerms = after.type === NodeType.Add ? after.args : [after];
  const seen = new Set<string>();
  const result: NodeLink[] = [];
  for (const [from, to] of links) {
    const link: NodeLink =
      from === undefined
        ? [undefined, termOf(afterTerms, to)]
        : [
            termOf(before.args, from),
            to === undefined ? undefined : termOf(afterTerms, to),
          ];
    const key = `${link[0]}:${link[1]}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(link);
    }
  }
  return result;
};

type Groups = ReadonlyMap<types.Node | null, readonly types.Node[]>;

/**
 * Given an array of terms, it groups them in a map where the key is the variable
 * part of the term and the value is an array of all terms of that type.
 */
const getGroups = (terms: readonly types.Node[]): Groups => {
  const map = new Map<types.Node | null, types.Node[]>();

  for (const term of terms) {
    const key = getVarPart(term);
    let existingKey: types.Node | null | undefined = undefined;
    for (const k of map.keys()) {
      if (k === key || (k && key && util.deepEquals(k, key))) {
        existingKey = k;
      }
    }
    if (existingKey === undefined) {
      map.set(key, [term]);
    } else {
      map.get(existingKey)?.push(term);
    }
  }

  return map;
};

/**
 * Whether a factor is a number that can be part of a term's coefficient, e.g.
 * `6` or `1/9`.  A power of a number, e.g. `7^3`, is left in the variable part
 * until it's been evaluated, since the coefficients are computed without
 * evaluating powers.  `util.isNumber` and `util.isRational` both accept
 * powers, and `util.isNumber` accepts roots too.
 */
const isCoeffNumber = (node: types.Node): boolean =>
  util.isRational(node) &&
  !getNodes(node).some((child) => child.type === NodeType.Power);

/**
 * The variable part of a term, e.g. `xy` for `-3xy` and `x` for `x · 6`, or
 * `null` if the term is a number.
 */
const getVarPart = (term: types.Node): types.Node | null => {
  if (isCoeffNumber(term)) {
    return null;
  }
  const factors = fancyGetFactors(term);
  const nonNumericFactors = factors.filter((f) => !isCoeffNumber(f));
  return builders.mul(nonNumericFactors, true);
};

/**
 * Reorder terms if necessary so that like terms are next to each other, e.g.
 * 2x + 3y + x -> 2x + x + 3y.
 *
 * Each group of like terms starts where its first term was, so the first term
 * stays first and every other term keeps its sign.
 *
 * @param node A sum with like terms.
 * @returns The reordered sum, or `undefined` if like terms are already beside
 *   each other.
 */
const orderTerms = (node: types.Add): Replacement | undefined => {
  const newTerms = [...getGroups(node.args).values()].flat();

  // It's possible that the terms were already ordered with like terms beside
  // each other.
  if (newTerms.every((term, index) => term === node.args[index])) {
    return undefined;
  }

  return { after: builders.add(newTerms), substeps: [] };
};

/**
 * Splits a term into its sign and the rest of it, e.g. `- 3x` (a subtraction)
 * into `'sub'` and `3x`.
 */
const splitSign = (
  term: types.Node,
): { sign: 'plus' | 'sub' | 'neg'; abs: types.Node } => {
  if (term.type === NodeType.Neg) {
    return { sign: term.subtraction ? 'sub' : 'neg', abs: term.arg };
  }
  return { sign: 'plus', abs: term };
};

const withSign = (sign: 'plus' | 'sub' | 'neg', abs: types.Node): types.Node =>
  sign === 'plus' ? abs : builders.neg(abs, sign === 'sub');

/**
 * The value of a sum of numbers as a term of a larger sum: a negative value
 * after the first term is written as a subtraction, e.g. `- 6`.
 */
const evalSum = (
  sum: types.Node,
  rest: readonly types.Node[],
  first: boolean,
): types.Node => placeValue(evalNode(sum), rest, first);

/**
 * Puts a number in place as a term of a larger sum, e.g. `-1/2` with `x` after
 * the first term as `- 1/2 x`.
 */
const placeValue = (
  value: types.Node,
  rest: readonly types.Node[],
  first: boolean,
): types.Node => {
  const { sign, abs } = splitSign(value);
  const term = builders.mul([abs, ...rest], true);
  return sign === 'plus' ? term : builders.neg(term, !first);
};

/**
 * Adds the numbers, e.g. 5x - 3x + 1 - 7 -> 5x - 3x - 6.  The numbers are
 * beside each other after `orderTerms`.  Returns the same node if there's at
 * most one number.
 *
 * @param node The sum.
 * @returns The step's replacement, or `undefined` if there's nothing to do.
 */
const addNumbers = (node: types.Add): Replacement | undefined => {
  const numbers = node.args.filter((term) => getVarPart(term) === null);
  if (numbers.length < 2) {
    return undefined;
  }

  const firstIndex = node.args.indexOf(numbers[0]);
  const first = firstIndex === 0;
  const coeffs = numbers.map(
    (term, index) => getSignedCoeff(term, index === 0).signed,
  );
  const prefix = node.args.slice(0, firstIndex);
  const suffix = node.args.slice(firstIndex + numbers.length);

  // Adding fractions gets substeps, e.g. 1/3 + 2 -> 1/3 + 6/3 -> 7/3.
  const fractionSteps = addFractionsSteps(node, numbers, (terms) => {
    const placed =
      terms.length === 1 ? [placeValue(terms[0], [], first)] : terms;
    return {
      after: builders.add([...prefix, ...placed, ...suffix]),
      placed,
    };
  });

  const value = fractionSteps
    ? util.getTerms(fractionSteps.after)[firstIndex]
    : evalSum(builders.add(coeffs), [], first);
  const newNode =
    fractionSteps?.after ?? builders.add([...prefix, value, ...suffix]);
  return {
    after: newNode,
    substeps: fractionSteps?.steps ?? [],
    links: numbers.map((term) => [term.id, value.id] as const),
  };
};

/**
 * Splits a product into its numbers and its other factors, e.g. `x · 6` into
 * `[6]` and `[x]`.
 */
const splitFactors = (
  node: types.Node,
): {
  readonly numbers: readonly types.Node[];
  readonly others: readonly types.Node[];
} => {
  const factors = util.getFactors(node);
  return {
    numbers: factors.filter(isCoeffNumber),
    others: factors.filter((factor) => !isCoeffNumber(factor)),
  };
};

/**
 * Writes a variable term with its coefficient in front, e.g. `x -> 1x`,
 * `x · 6 -> 6x` and `x/3 -> 1/3 x`.  Returns the same node if the coefficient
 * is already in front.
 */
const withExplicitCoeff = (node: types.Node): types.Node => {
  if (node.type === NodeType.Neg) {
    const arg = withExplicitCoeff(node.arg);
    return arg === node.arg ? node : builders.neg(arg, node.subtraction);
  }
  if (node.type === NodeType.Div && util.isRational(node.args[1])) {
    const [num, den] = node.args;
    const { numbers, others } = splitFactors(num);
    const coeff =
      numbers.length === 0
        ? builders.number('1')
        : builders.mul(numbers, false);
    return builders.mul([builders.div(coeff, den), ...others], true);
  }
  const factors = util.getFactors(node);
  const { numbers, others } = splitFactors(node);
  // The coefficient is in front when every number comes before every other
  // factor, e.g. `2 · 1/3 · x` but not `2 · x · 3`.
  if (
    factors.slice(0, numbers.length).every(isCoeffNumber) &&
    numbers.length > 0
  ) {
    return node;
  }
  return builders.mul(
    [...(numbers.length === 0 ? [builders.number('1')] : numbers), ...others],
    true,
  );
};

/**
 * Writes the coefficient of each variable term that has like terms in front
 * of it, e.g. 2x - x -> 2x - 1x.
 *
 * @param node The sum.
 * @returns The step's replacement, or `undefined` if there's nothing to do.
 */
const writeCoeffs = (node: types.Add): Replacement | undefined => {
  const groups = getGroups(node.args);
  const links: NodeLink[] = [];
  const newTerms = node.args.map((term) => {
    const key = getVarPart(term);
    const group = [...groups.entries()].find(([, values]) =>
      values.includes(term),
    );
    if (key === null || !group || group[1].length < 2) {
      return term;
    }
    const newTerm = withExplicitCoeff(term);
    if (newTerm !== term) {
      links.push([term.id, newTerm.id]);
    }
    return newTerm;
  });

  if (links.length === 0) {
    return undefined;
  }

  return { after: builders.add(newTerms), substeps: [], links };
};

/**
 * The coefficient of a term as it appears in a sum of coefficients, keeping
 * the term's sign, e.g. `- 3` for `- 3x`.  The first coefficient in the sum
 * can't be a subtraction, so a subtraction there becomes a negative.
 * `copy` makes the coefficient that goes in the sum, e.g. a fresh copy of it.
 */
const getSignedCoeff = (
  term: types.Node,
  first: boolean,
  copy: (coeff: types.Node) => types.Node = (coeff) => coeff,
): { readonly coeff: types.Node; readonly signed: types.Node } => {
  const { sign, abs } = splitSign(term);
  const coeff = isCoeffNumber(abs) ? abs : getCoeff(abs, isCoeffNumber);
  const signed = withSign(sign === 'sub' && first ? 'neg' : sign, copy(coeff));
  return { coeff, signed };
};

/**
 * Factors out the variable part of each group of like terms, e.g.
 * 2x - 1x -> (2 - 1)x.
 *
 * @param node The sum.
 * @returns The step's replacement, or `undefined` if there's nothing to do.
 */
const groupTerms = (node: types.Add): Replacement | undefined => {
  const groups = getGroups(node.args);
  const newTerms: types.Node[] = [];
  // Each term's coefficient is linked to its place in the sum of
  // coefficients, so that each coefficient can be followed on its own.  The
  // term itself isn't linked, even for its sign, since a link around the
  // whole term would join its variable part to the coefficient's group.  The
  // variable parts of the terms are all linked to the one variable part
  // they're factored into.
  const links: NodeLink[] = [];
  for (const [key, values] of groups.entries()) {
    if (key === null || values.length === 1) {
      // `addNumbers` has already added the numbers.
      newTerms.push(...values);
      continue;
    }
    const varFactors = util
      .getFactors(key)
      .map((factor) => cloneNode(factor, []));
    const coeffs = values.map((value, index) => {
      const { coeff, signed } = getSignedCoeff(value, index === 0, (c) =>
        cloneNode(c, []),
      );
      const { abs } = splitSign(value);
      const valueIds = new Set(getNodes(value).map((node) => node.id));
      // A coefficient with several numbers, e.g. `8 · 1/9`, is a new
      // product, so each of its numbers is linked instead.
      const coeffParts =
        valueIds.has(coeff.id) || coeff.type !== NodeType.Mul
          ? [coeff]
          : coeff.args;
      for (const part of coeffParts) {
        if (valueIds.has(part.id)) {
          links.push([part.id, signed.id]);
        }
      }
      const valueVars = fancyGetFactors(abs).filter(
        (factor) => !isCoeffNumber(factor),
      );
      if (valueVars.length === varFactors.length) {
        valueVars.forEach((factor, i) => {
          if (valueIds.has(factor.id)) {
            links.push([factor.id, varFactors[i].id]);
          }
        });
      }
      return signed;
    });
    // ax - bx + cx -> (a - b + c)x
    const newTerm = builders.mul([builders.add(coeffs), ...varFactors], true);
    newTerms.push(newTerm);
  }

  if (links.length === 0) {
    return undefined;
  }

  return { after: builders.add(newTerms), substeps: [], links };
};

/**
 * Evaluates each sum of coefficients, e.g. (2 - 1)x -> 1x.  A negative result
 * after the first term is written as a subtraction, e.g. 3 + (1 - 2)x -> 3 - 1x.
 *
 * @param node The sum.
 * @returns The step's replacement, or `undefined` if there's nothing to do.
 */
const evaluteCoeffs = (node: types.Node): Replacement | undefined => {
  // Each term whose coefficient needs computing, e.g. a sum of numbers from
  // `groupTerms` or a product like (2·3), is linked to the term with the
  // coefficient's value.
  const links: NodeLink[] = [];
  // The substeps of each coefficient, e.g. the steps of adding fractions.
  const termSteps: DraftStep[][] = [];
  let hasFractions = false;
  const newTerms = util.getTerms(node).map((term, index) => {
    if (
      term.type !== NodeType.Mul ||
      !isCoeffNumber(term.args[0]) ||
      // Leave a coefficient that's already in its simplest form, e.g. `3`,
      // as it is, so that it keeps its id.
      util.deepEquals(evalNode(term.args[0]), term.args[0])
    ) {
      return term;
    }

    const [sum, ...rest] = term.args;
    const first = index === 0;
    const fractionSteps =
      sum.type === NodeType.Add
        ? addFractionsSteps(term, sum.args, (terms) => {
            if (terms.length === 1) {
              const placed = placeValue(terms[0], rest, first);
              return { after: placed, placed: [placed] };
            }
            return {
              after: builders.mul([builders.add(terms), ...rest], true),
              placed: terms,
            };
          })
        : undefined;

    let newTerm: types.Node;
    if (fractionSteps) {
      hasFractions = true;
      newTerm = fractionSteps.after;
      termSteps.push(fractionSteps.steps);
    } else {
      newTerm = evalSum(sum, rest, first);
      const common = { before: term, after: newTerm, substeps: [] } as const;
      termSteps.push([
        sum.type === NodeType.Mul
          ? {
              kind: StepKind.EvaluateMultiplication,
              ...common,
            }
          : sum.type === NodeType.Div
            ? {
                kind: StepKind.EvaluateDivision,
                ...common,
              }
            : {
                kind: StepKind.EvaluateAddition,
                ...common,
              },
      ]);
    }
    links.push([term.id, newTerm.id]);
    return newTerm;
  });

  if (links.length === 0) {
    return undefined;
  }

  return {
    after: builders.add(newTerms),
    // Only show how each coefficient was computed if some of them added
    // fractions.  Adding whole numbers needs no substeps.
    substeps: hasFractions ? termSteps.flat() : [],
    links,
  };
};

const isZero = (node: types.Node): boolean => {
  const { abs } = splitSign(node);
  if (abs.type === NodeType.Number) {
    return abs.value === '0';
  }
  return abs.type === NodeType.Mul && isZero(abs.args[0]);
};

/**
 * Drops terms that are zero, e.g. 0x - 7 -> -7.
 *
 * @param node The sum.
 * @returns The step's replacement, or `undefined` if there's nothing to do.
 */
const dropZeroTerms = (node: types.Node): Replacement | undefined => {
  const terms = util.getTerms(node);
  if (!terms.some(isZero)) {
    return undefined;
  }

  const links: NodeLink[] = [];
  const newTerms: types.Node[] = [];
  for (const term of terms) {
    if (isZero(term)) {
      links.push([term.id, undefined]);
    } else if (newTerms.length === 0 && util.isSubtraction(term)) {
      // The new first term can't be a subtraction: 0 - 7 -> -7
      const newTerm = builders.neg(term.arg);
      links.push([term.id, newTerm.id]);
      newTerms.push(newTerm);
    } else {
      newTerms.push(term);
    }
  }

  return { after: builders.add(newTerms), substeps: [], links };
};

/**
 * Drops coefficients of 1, e.g. 1x -> x and -1x -> -x.
 *
 * @param node The sum.
 * @returns The step's replacement, or `undefined` if there's nothing to do.
 */
const simplifyTerms = (node: types.Node): Replacement | undefined => {
  const links: NodeLink[] = [];
  const newTerms = util.getTerms(node).map((term) => {
    const { sign, abs } = splitSign(term);
    if (
      abs.type === NodeType.Mul &&
      abs.args[0].type === NodeType.Number &&
      abs.args[0].value === '1'
    ) {
      const newTerm = withSign(sign, builders.mul(abs.args.slice(1), true));
      links.push([term.id, newTerm.id]);
      return newTerm;
    }
    return term;
  });

  if (links.length === 0) {
    return undefined;
  }

  return { after: builders.add(newTerms), substeps: [], links };
};

//
// Utility functions
//

const getFactors = (node: types.Node): OneOrMore<types.Node> => {
  if (node.type === NodeType.Neg) {
    return [builders.number('-1'), ...getFactors(node.arg)];
  } else {
    return node.type === NodeType.Mul ? node.args : [node];
  }
};

// TODO: add unit tests just for this
const fancyGetFactors = (arg: types.Node): readonly types.Node[] => {
  let factors: readonly types.Node[];

  // TODO: move this logic into `getFactors`.
  if (arg.type === NodeType.Div && util.isRational(arg.args[1])) {
    const [num, den] = arg.args;
    factors = [
      ...getFactors(num),
      // convert division in to mul-by-reciprocal
      // TODO: make this a substep
      builders.div(builders.number('1'), den),
    ];
  } else if (arg.type === NodeType.Neg) {
    if (arg.arg.type === NodeType.Div && util.isRational(arg.arg.args[1])) {
      const [num, den] = arg.arg.args;
      factors = [
        ...getFactors(num),
        // convert division in to mul-by-reciprocal
        // TODO: make this a substep
        builders.div(builders.number('1'), den),
      ];
    } else {
      factors = getFactors(arg.arg);
    }
  } else {
    factors = getFactors(arg);
  }

  return factors;
};
