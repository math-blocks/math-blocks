import * as Semantic from '@math-blocks/semantic';
import { describe, expect, test } from 'tstyche';

import { StepKind } from '../../types';
import { bind, mul, num, pow, rest } from '../pattern';
import { rule } from '../rule';

type Node = Semantic.types.Node;

const isZero = (node: Node): boolean =>
  node.type === Semantic.NodeType.Number && node.value === '0';

// Each test checks that `rule()` rejects one mistake, and accepts the same
// spec without it, so a spec that fails for another reason doesn't pass.
describe('rule', () => {
  test('checks the message against the kind', () => {
    expect(rule).type.toBeCallableWith({
      id: 'drop-power-of-one',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      message: 'drop power of one',
      match: pow(bind('base'), num('1')),
      replace: bind('base'),
    });
    expect(rule).type.not.toBeCallableWith({
      id: 'drop-power-of-one',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      // Not the message of `DropPowerOfOne` steps.
      message: 'drop the power of one',
      match: pow(bind('base'), num('1')),
      replace: bind('base'),
    });
  });

  test('checks conditions against the bindings', () => {
    // A matcher can't check this one: an argument of `toBeCallableWith`
    // isn't contextually typed by `rule()`'s parameter, so the condition's
    // bindings would need a type annotation of their own. TSTyche checks that
    // the error under the directive has this message.
    rule({
      id: 'drop-power-of-one',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      message: 'drop power of one',
      match: pow(bind('base'), num('1')),
      condition: ({ base }) => !isZero(base),
      replace: bind('base'),
    });
    rule({
      id: 'drop-power-of-one',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      message: 'drop power of one',
      match: pow(bind('base'), num('1')),
      // @ts-expect-error Property 'exp' does not exist on type 'NoBindings & { readonly base: Node; }'.
      condition: ({ exp }) => isZero(exp),
      replace: bind('base'),
    });
  });

  test('checks replacements against the bindings', () => {
    expect(rule).type.toBeCallableWith({
      id: 'drop-power-of-one',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      message: 'drop power of one',
      match: pow(bind('base'), num('1')),
      replace: bind('base'),
    });
    expect(rule).type.not.toBeCallableWith({
      id: 'drop-power-of-one',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      message: 'drop power of one',
      match: pow(bind('base'), num('1')),
      // The pattern doesn't bind `bse`.
      replace: bind('bse'),
    });
  });

  test('rejects a bind pattern for a rest binding', () => {
    expect(rule).type.toBeCallableWith({
      id: 'unwrap-product',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      message: 'drop power of one',
      match: mul(rest('factors')),
      replace: mul(rest('factors')),
    });
    expect(rule).type.not.toBeCallableWith({
      id: 'unwrap-product',
      purpose: 'simplify',
      kind: StepKind.DropPowerOfOne,
      message: 'drop power of one',
      match: mul(rest('factors')),
      // `factors` is a run of nodes, not one node.
      replace: bind('factors'),
    });
  });
});
