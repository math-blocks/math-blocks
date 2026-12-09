import { describe, expect, test } from 'vitest';

import { DEFAULT_SETTINGS, sameSettings } from '../parse-options';

describe('sameSettings', () => {
  test('the same functions in any order and the same e', () => {
    expect(
      sameSettings(DEFAULT_SETTINGS, {
        functions: ['h', 'g', 'f'],
        eIsConstant: true,
      }),
    ).toBe(true);
  });

  test('a different reading of e', () => {
    expect(
      sameSettings(DEFAULT_SETTINGS, {
        ...DEFAULT_SETTINGS,
        eIsConstant: false,
      }),
    ).toBe(false);
  });

  test('different functions', () => {
    expect(
      sameSettings(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, functions: ['f'] }),
    ).toBe(false);
    expect(
      sameSettings(DEFAULT_SETTINGS, {
        ...DEFAULT_SETTINGS,
        functions: ['f', 'g', 'k'],
      }),
    ).toBe(false);
  });
});
