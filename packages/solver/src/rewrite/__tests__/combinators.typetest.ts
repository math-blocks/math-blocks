import { describe, expect, test } from 'tstyche';

import { StepKind } from '../../types';
import { identity, named } from '../combinators';

describe('named', () => {
  test('only accepts kinds that need no extra fields', () => {
    expect(named).type.toBeCallableWith(StepKind.Distribute, identity);
    // 'solve for variable' steps need numberOfSolutions.
    expect(named).type.not.toBeCallableWith(
      StepKind.SolveForVariable,
      identity,
    );
  });
});
