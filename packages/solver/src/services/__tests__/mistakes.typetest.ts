import { describe, expect, test } from 'tstyche';

import { fromRule } from '../../rewrite/trace';
import type { Rule } from '../../rewrite/types';
import { dropAddIdentityRule } from '../../simplify/rules';

import { raiseEachTermToPower, type MistakeRule } from '../mistakes';

describe('mistake rules', () => {
  test("aren't rules, so no strategy can use them", () => {
    expect<MistakeRule>().type.not.toBeAssignableTo<Rule>();
  });

  test('fromRule turns down a mistake rule', () => {
    expect(fromRule).type.toBeCallableWith(dropAddIdentityRule);
    expect(fromRule).type.not.toBeCallableWith(raiseEachTermToPower);
  });
});
