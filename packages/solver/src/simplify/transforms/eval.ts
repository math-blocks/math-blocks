import * as Semantic from '@math-blocks/semantic';

import { add, div, mul, rest, v } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

import { addFractionsSteps } from './add-fractions';

// TODO: backport this to @math-blocks/semantic
const evalNode = (node: Semantic.types.Node): Semantic.types.Node => {
  const result = Semantic.util.evalNode(node);
  if (result.d === 1) {
    if (result.s === 1) {
      return Semantic.builders.number(result.n.toString());
    } else {
      return Semantic.builders.neg(
        Semantic.builders.number(result.n.toString()),
      );
    }
  } else {
    if (result.s === 1) {
      return Semantic.builders.div(
        Semantic.builders.number(result.n.toString()),
        Semantic.builders.number(result.d.toString()),
      );
    } else {
      return Semantic.builders.neg(
        Semantic.builders.div(
          Semantic.builders.number(result.n.toString()),
          Semantic.builders.number(result.d.toString()),
        ),
      );
    }
  }
};

const { isNumber, isNumeric } = Semantic.util;

/**
 * Multiplies the factors of a product that are numbers, without touching the
 * others, e.g. `(2)(x)(3)(y) -> 6xy`.
 *
 * It matches two number factors, then multiplies every number factor in one
 * step and puts the result first.
 */
// TODO: figure out why using our local version of getFactors breaks things.
export const evalMul = rule({
  id: 'eval-mul',
  purpose: 'simplify',
  kind: StepKind.EvaluateMultiplication,
  message: 'evaluate multiplication',
  match: mul(rest('before'), v('a'), rest('between'), v('b'), rest('after')),
  condition: ({ a, b }, { node }) =>
    isNumber(a) && isNumber(b) && isNumeric(node),
  replace: (_bindings, { node }) => {
    const factors = Semantic.util.getFactors(node);
    const coeff = evalNode(Semantic.builders.mul(factors.filter(isNumber)));
    return Semantic.builders.mul(
      [coeff, ...factors.filter((f) => !isNumber(f))],
      true,
    );
  },
});

/**
 * Adds the terms of a sum that are numbers, without touching the others,
 * e.g. `6 + x + 4 -> x + 10`. When every term is a number and some are
 * fractions, the step has substeps, e.g. `1/3 + 2 -> 1/3 + 6/3 -> 7/3`.
 *
 * It matches two number terms, then adds every number term in one step and
 * puts the result last.
 */
export const evalAdd = rule({
  id: 'eval-add',
  purpose: 'simplify',
  kind: StepKind.EvaluateAddition,
  message: 'evaluate addition',
  match: add(rest('before'), v('a'), rest('between'), v('b'), rest('after')),
  condition: ({ a, b }, { node }) =>
    isNumber(a) && isNumber(b) && isNumeric(node),
  replace: (_bindings, { node }) => {
    const terms = Semantic.util.getTerms(node);
    const numericTerms = terms.filter(isNumber);
    const nonNumericTerms = terms.filter((f) => !isNumber(f));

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

    const sum = evalNode(Semantic.builders.add(numericTerms));
    return Semantic.builders.add([...nonNumericTerms, sum]);
  },
});

const ONE = Semantic.builders.number('1');

/**
 * Evaluates a fraction of numbers, e.g. `\frac{6}{4} -> \frac{3}{2}` or
 * `\frac{6}{2} -> 3`. It leaves alone a fraction whose numerator is one,
 * and one that's already in lowest terms.
 */
// TODO: if the fraction is in lowest terms or otherwise can't be modified,
// don't process it.
export const evalDiv = rule({
  id: 'eval-div',
  purpose: 'simplify',
  kind: StepKind.EvaluateDivision,
  message: 'evaluate division',
  match: div(v('numerator'), v('denominator')),
  condition: ({ numerator }, { node }) =>
    isNumber(node) && !Semantic.util.deepEquals(numerator, ONE),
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
    return evalNode(node);
  },
});
