import { areEquivalent, haveSameSolutions } from '../../oracle/equivalence';
import { simplifyRules } from '../../simplify/rules';
import { parse, print } from '../../test-util';

import {
  divideOnlyOneTerm,
  distributeToFirstTermOnly,
  dropSignWhenDistributingNegative,
  MistakeKind,
  type MistakeRule,
  mistakeRules,
  moveTermWithoutChangingSign,
  raiseEachTermToPower,
} from '../mistakes';

// What each way of making the mistake at `input` gives.
const results = (rule: MistakeRule, input: string): string[] =>
  [...rule.apply(parse(input))].map((step) => print(step.after));

describe('moveTermWithoutChangingSign', () => {
  test.each([
    ['x + 3 = 5', ['3=5+x', 'x=5+3']],
    ['x - 3 = 5', ['-3=5+x', 'x=5-3']],
    ['2x = x + 4', ['2x+x=4', '2x+4=x']],
    ['5 = 2 - x', ['5+2=-x', '5-x=2']],
  ])('%s', (input, expected) => {
    expect(results(moveTermWithoutChangingSign, input)).toEqual(expected);
  });

  test("doesn't apply to a relation with one term on each side", () => {
    expect(results(moveTermWithoutChangingSign, '2x = 4')).toEqual([]);
    expect(results(moveTermWithoutChangingSign, 'x + 3')).toEqual([]);
  });
});

describe('divideOnlyOneTerm', () => {
  test.each([
    ['\\frac{2x + 4}{2}', ['x+4', '2x+2']],
    ['\\frac{6x - 3}{3}', ['2x-3', '6x-1']],
    ['\\frac{2x + 3}{2}', ['x+3']],
    ['2x + 4 = 6', ['x+4=3']],
    ['3x + 1 = 2', ['x+1=\\frac{2}{3}']],
    ['5 = 4 - 2x', ['\\frac{5}{2}=4-x']],
  ])('%s', (input, expected) => {
    expect(results(divideOnlyOneTerm, input)).toEqual(expected);
  });

  test("doesn't apply without a sum to divide", () => {
    expect(results(divideOnlyOneTerm, '\\frac{4x}{2}')).toEqual([]);
    expect(results(divideOnlyOneTerm, '2x = 6')).toEqual([]);
    expect(results(divideOnlyOneTerm, '\\frac{x + 1}{y}')).toEqual([]);
    expect(results(divideOnlyOneTerm, 'x + 0 = 5')).toEqual([]);
    expect(results(divideOnlyOneTerm, '0x + 1 = 2')).toEqual([]);
  });
});

describe('distributeToFirstTermOnly', () => {
  test.each([
    ['a(b + c)', ['ab+c']],
    ['2(x + 1)', ['2x+1']],
    ['3(x - 2)', ['3x-2']],
  ])('%s', (input, expected) => {
    expect(results(distributeToFirstTermOnly, input)).toEqual(expected);
  });

  test("doesn't apply to a product without a sum", () => {
    expect(results(distributeToFirstTermOnly, '2xy')).toEqual([]);
  });
});

describe('dropSignWhenDistributingNegative', () => {
  test.each([
    ['-(x + 1)', ['-x+1']],
    ['-(x - 1)', ['-x-1']],
    ['-(-x + 2)', ['x+2']],
  ])('%s', (input, expected) => {
    expect(results(dropSignWhenDistributingNegative, input)).toEqual(expected);
  });

  test("doesn't apply to a negation of a single term", () => {
    expect(results(dropSignWhenDistributingNegative, '-x')).toEqual([]);
  });

  test('a subtracted sum', () => {
    const node = parse('5 - (x + 1)');
    if (node.type !== 'Add') {
      throw new Error('expected a sum');
    }
    const steps = [...dropSignWhenDistributingNegative.apply(node.args[1])];
    expect(steps.map((step) => print(step.after))).toEqual(['-x+1']);
  });
});

describe('raiseEachTermToPower', () => {
  test.each([
    ['(a + b)^2', ['a^{2}+b^{2}']],
    ['(x - 3)^2', ['x^{2}-3^{2}']],
    ['(x + 1)^3', ['x^{3}+1^{3}']],
  ])('%s', (input, expected) => {
    expect(results(raiseEachTermToPower, input)).toEqual(expected);
  });

  test("doesn't apply to a power of a single term", () => {
    expect(results(raiseEachTermToPower, '(2x)^2')).toEqual([]);
    expect(results(raiseEachTermToPower, '(x + 1)^1')).toEqual([]);
  });
});

describe('mistake rules', () => {
  test.each([
    'x + 3 = 5',
    '\\frac{2x + 4}{2}',
    '2x + 4 = 6',
    'a(b + c)',
    '-(x + 1)',
    '(a + b)^2',
  ])('each mistake at %s is wrong', (input) => {
    const node = parse(input);
    const steps = mistakeRules.flatMap((rule) => [...rule.apply(node)]);
    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
      const check =
        node.type === 'Equals'
          ? haveSameSolutions(step.before, step.after)
          : areEquivalent(step.before, step.after);
      expect([print(step.after), check]).toEqual([
        print(step.after),
        node.type === 'Equals' ? 'different' : 'not-equivalent',
      ]);
    }
  });

  test('each has its own id and mistake', () => {
    expect(new Set(mistakeRules.map((rule) => rule.id)).size).toEqual(
      mistakeRules.length,
    );
    expect(new Set(mistakeRules.map((rule) => rule.mistake))).toEqual(
      new Set(Object.values(MistakeKind)),
    );
  });

  test('none shares an id with a simplify rule', () => {
    const ids = new Set<string>(simplifyRules.map((rule) => rule.id));
    expect(mistakeRules.filter((rule) => ids.has(rule.id))).toEqual([]);
  });
});
