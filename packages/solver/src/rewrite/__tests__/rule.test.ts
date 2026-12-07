import * as Semantic from '@math-blocks/semantic';

import { finishStep } from '../../links';
import { parse, print } from '../../test-util';
import { StepKind, type DraftStep } from '../../types';

import { named, repeat } from '../combinators';
import { add, mul, num, pow, rest, bind } from '../pattern';
import { rule } from '../rule';
import { fromRule, rootContext, run } from '../trace';
import { oncebu } from '../traversals';

type Node = Semantic.types.Node;

const isZero = (node: Node): boolean =>
  node.type === Semantic.NodeType.Number && node.value === '0';

const mulByZero = rule({
  id: 'mul-by-zero-is-zero',
  purpose: 'simplify',
  kind: StepKind.MultiplyingByZeroIsZero,
  message: 'multiplying by zero is equivalent to zero',
  match: mul(rest('before'), bind('z'), rest('after')),
  condition: ({ z }) => isZero(z),
  replace: num('0'),
});

const removePowOne = rule({
  id: 'remove-pow-one',
  purpose: 'simplify',
  kind: StepKind.DropPowerOfOne,
  message: 'drop power of one',
  match: pow(bind('base'), num('1')),
  replace: bind('base'),
});

// Drops one zero term at a time.
const dropOneZero = rule({
  id: 'drop-one-zero',
  purpose: 'simplify',
  kind: StepKind.DropAddingZero,
  message: 'drop adding zero',
  match: add(rest('before'), num('0'), rest('after')),
  replace: add(rest('before'), rest('after')),
});

const stepsOf = (r: typeof mulByZero, input: string): readonly DraftStep[] => {
  const node = parse(input);
  return [...r.apply(node, rootContext())];
};

describe('rule', () => {
  test('builds a step from a match, with the node as before', () => {
    const node = parse('x^1');
    const [step, ...others] = removePowOne.apply(node, rootContext());
    expect(others).toEqual([]);
    expect(step.kind).toEqual(StepKind.DropPowerOfOne);
    expect(step.message).toEqual('drop power of one');
    expect(step.before).toBe(node);
    expect(print(step.after)).toEqual('x');
    expect(step.substeps).toEqual([]);
  });

  test("yields nothing when the pattern doesn't match", () => {
    expect(stepsOf(removePowOne, 'x^2')).toEqual([]);
    expect(stepsOf(removePowOne, 'x + 1')).toEqual([]);
  });

  test('skips matches that fail the condition', () => {
    expect(stepsOf(mulByZero, '2x')).toEqual([]);
    // Each match drops a different factor, so a step from a match that
    // fails the condition, `z` bound to `2` or `x`, would show up as a
    // different result. Only the match with `z` bound to `0` gives a step.
    const dropZeroFactor = rule({
      id: 'drop-zero-factor',
      purpose: 'simplify',
      kind: StepKind.MultiplyingByZeroIsZero,
      message: 'multiplying by zero is equivalent to zero',
      match: mul(rest('before'), bind('z'), rest('after')),
      condition: ({ z }) => isZero(z),
      replace: mul(rest('before'), rest('after')),
    });
    expect(stepsOf(dropZeroFactor, '2x0').map((s) => print(s.after))).toEqual([
      '2x',
    ]);
  });

  test('yields one step per match, in order', () => {
    expect(
      stepsOf(dropOneZero, '0 + x + 0 + y').map((s) => print(s.after)),
    ).toEqual(['x+0+y', '0+x+y']);
  });

  test('skips a match whose result equals an earlier one', () => {
    // Both zeros give `0`.
    expect(stepsOf(mulByZero, '(0)(x)(0)')).toHaveLength(1);
  });

  test('a function replace gets the bindings and the node', () => {
    const seen: string[] = [];
    const r = rule({
      id: 'swap',
      purpose: 'transform',
      kind: StepKind.SimplifyExpression,
      message: 'simplify expression',
      match: add(bind('a'), bind('b')),
      replace: ({ a, b }, { node, context }) => {
        seen.push(`${print(node)} at depth ${context.path.length}`);
        return Semantic.builders.add([b, a]);
      },
    });
    expect(stepsOf(r, 'x + 1').map((s) => print(s.after))).toEqual(['1+x']);
    expect(seen).toEqual(['x+1 at depth 0']);
  });

  test('a function replace can give up or give substeps', () => {
    const substep = [...removePowOne.apply(parse('x^1'), rootContext())][0];
    const r = rule({
      id: 'with-substeps',
      purpose: 'simplify',
      kind: StepKind.SimplifyExpression,
      message: 'simplify expression',
      match: pow(bind('base'), bind('exp')),
      replace: ({ base, exp }) =>
        isZero(exp) ? undefined : { after: base, substeps: [substep] },
    });
    expect(stepsOf(r, 'x^0')).toEqual([]);
    const [step] = stepsOf(r, 'x^1');
    expect(step.substeps).toEqual([substep]);
  });

  test('records the node types its pattern matches', () => {
    expect(removePowOne.matches).toEqual([Semantic.NodeType.Power]);
    expect(
      rule({
        id: 'any',
        purpose: 'transform',
        kind: StepKind.SimplifyExpression,
        message: 'simplify expression',
        match: bind('x'),
        replace: bind('x'),
      }).matches,
    ).toBeUndefined();
  });

  // The next two tests are checked by the type checker, not at run time:
  // each `@ts-expect-error` is the assertion. `pnpm typecheck`, which CI
  // runs, fails if the line under one of them type-checks, so these tests
  // fail if `rule()` stops rejecting that mistake.
  test('checks the message against the kind', () => {
    rule({
      id: 'typo',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      // @ts-expect-error: not the message of `DropPowerOfOne` steps.
      message: 'drop the power of one',
      match: pow(bind('base'), num('1')),
      replace: bind('base'),
    });
  });

  test('checks conditions and replacements against the bindings', () => {
    rule({
      id: 'bindings',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      message: 'drop power of one',
      match: pow(bind('base'), num('1')),
      // @ts-expect-error: the pattern doesn't bind `exp`.
      condition: ({ exp }) => isZero(exp),
      replace: bind('base'),
    });
    rule({
      id: 'typo',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      message: 'drop power of one',
      match: pow(bind('base'), num('1')),
      // @ts-expect-error: the pattern doesn't bind `bse`.
      replace: bind('bse'),
    });
    rule({
      id: 'typo',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      message: 'drop power of one',
      match: mul(rest('factors')),
      // @ts-expect-error: `factors` is a run of nodes, not one node.
      replace: bind('factors'),
    });
  });

  test('the engine builds steps with substeps from rule applications', () => {
    // A strategy that applies the rules wherever they apply, as one step.
    const strategy = named(
      StepKind.SimplifyExpression,
      'simplify expression',
      repeat(
        oncebu((node, context) => [
          ...fromRule(removePowOne)(node, context),
          ...fromRule(dropOneZero)(node, context),
        ]),
        { max: 10 },
      ),
    );
    const derivation = run(strategy, parse('x^1 + 0'));
    if (!derivation) {
      throw new Error('expected a derivation');
    }
    const [step] = derivation.steps;
    const finished = finishStep(step);
    expect(print(finished.before)).toEqual('x^{1}+0');
    expect(print(finished.after)).toEqual('x');
    expect(
      finished.substeps.map((s) => `${s.message}: ${print(s.after)}`),
    ).toEqual(['drop power of one: x', 'drop adding zero: x']);
  });
});
