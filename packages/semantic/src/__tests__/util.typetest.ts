import { describe, expect, test } from 'tstyche';

import { builders, util } from '../index';

const node = builders.pi();
const { getAngleUnit } = util;

describe('getAngleUnit', () => {
  test('multiplesOfPi is radian or number', () => {
    expect(getAngleUnit).type.toBeCallableWith(node, {
      multiplesOfPi: 'number',
    });
    expect(getAngleUnit).type.not.toBeCallableWith(node, {
      multiplesOfPi: 'degree',
    });
  });
});
