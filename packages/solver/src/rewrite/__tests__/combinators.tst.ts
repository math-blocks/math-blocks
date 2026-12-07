import { describe, expect, test } from 'tstyche';

import { StepKind } from '../../types';
import { identity, named } from '../combinators';

describe('named', () => {
  test('only accepts kinds that need no extra fields', () => {
    expect(named).type.toBeCallableWith(
      StepKind.Distribute,
      'distribute',
      identity,
    );
    // 'solve for variable' steps need numberOfSolutions.
    expect(named).type.not.toBeCallableWith(
      StepKind.SolveForVariable,
      'solve for variable',
      identity,
    );
  });

  test("only accepts the message that goes with the step's kind", () => {
    // 'collect like terms' is the message of another kind.
    expect(named).type.not.toBeCallableWith(
      StepKind.Distribute,
      'collect like terms',
      identity,
    );
  });
});
