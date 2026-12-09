import * as Semantic from '@math-blocks/semantic';

import { add, div, mul, rest, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

import { evalNumber, isDecimal } from '../eval-number';

import { addFractionsSteps } from './add-fractions';

const { isRational, isNumeric } = Semantic.util;

/**
 * Multiplies the factors of a product that are numbers, without touching the
 * others, e.g. `(2)(x)(3)(y) -> 6xy`.
 *
 * It multiplies every number factor in one step and puts the result first.
 */
// TODO: figure out why using our local version of getFactors breaks things.
export const evalMul = rule({
  id: 'eval-mul',
  purpose: 'simplify',
  kind: StepKind.EvaluateMultiplication,
  match: mul(rest('factors')),
  condition: ({ factors }, { node }) =>
    factors.filter(isRational).length > 1 && isNumeric(node),
  replace: (_bindings, { node }) => {
    const factors = Semantic.util.getFactors(node);
    const coeff = evalNumber(Semantic.builders.mul(factors.filter(isRational)));
    return Semantic.builders.mul(
      [coeff, ...factors.filter((f) => !isRational(f))],
      true,
    );
  },
});

/**
 * Adds the terms of a sum that are numbers, without touching the others,
 * e.g. `6 + x + 4 -> x + 10`. When every term is a number and some are
 * fractions, the step has substeps, e.g. `1/3 + 2 -> 1/3 + 6/3 -> 7/3`.
 *
 * It adds every number term in one step and puts the result last.
 */
export const evalAdd = rule({
  id: 'eval-add',
  purpose: 'simplify',
  kind: StepKind.EvaluateAddition,
  match: add(rest('terms')),
  condition: ({ terms }, { node }) =>
    terms.filter(isRational).length > 1 && isNumeric(node),
  replace: (_bindings, { node }) => {
    const terms = Semantic.util.getTerms(node);
    const numericTerms = terms.filter(isRational);
    const nonNumericTerms = terms.filter((f) => !isRational(f));

    if (nonNumericTerms.length === 0) {
      // Adding fractions gets substeps, e.g. 1/3 + 2 -> 1/3 + 6/3 -> 7/3.
      const fractionSteps = addFractionsSteps(node, terms, (terms) => {
        const after = Semantic.builders.add(terms);
        return { after, placed: terms.length === 1 ? [after] : terms };
      });
      if (fractionSteps) {
        return { after: fractionSteps.after, substeps: fractionSteps.steps };
      }
    }

    const sum = evalNumber(Semantic.builders.add(numericTerms));
    return Semantic.builders.add([...nonNumericTerms, sum]);
  },
  // E.g. `2/7 + 3/7 -> 5/7` is just adding the numerators.
  inlineSingleSubstep: true,
});

const ONE = Semantic.builders.number('1');

/**
 * Evaluates a fraction of numbers, e.g. `\frac{6}{4} -> \frac{3}{2}` or
 * `\frac{6}{2} -> 3`, or a division of decimals, e.g.
 * `\frac{1}{2.5} -> 0.4`. It leaves alone a fraction whose numerator is one,
 * unless its denominator is a decimal, and one that's already in lowest
 * terms.
 */
// TODO: if the fraction is in lowest terms or otherwise can't be modified,
// don't process it.
export const evalDiv = rule({
  id: 'eval-div',
  purpose: 'simplify',
  kind: StepKind.EvaluateDivision,
  match: div(bind('numerator'), bind('denominator')),
  condition: ({ numerator, denominator }, { node }) =>
    isRational(node) &&
    (!Semantic.util.deepEquals(numerator, ONE) || isDecimal(denominator)),
  replace: ({ numerator, denominator }, { node }) => {
    const result = Semantic.util.evalNode(node);
    // TODO: handle negative fractions
    if (
      Semantic.util.deepEquals(
        numerator,
        Semantic.builders.number(String(result.n)),
      ) &&
      Semantic.util.deepEquals(
        denominator,
        Semantic.builders.number(String(result.d)),
      )
    ) {
      return undefined;
    }
    return evalNumber(node);
  },
});
