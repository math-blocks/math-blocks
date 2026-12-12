import { getFontScale } from '../font-scale';

describe('getFontScale', () => {
  test('follows the system font scale by default', () => {
    expect(getFontScale(1.3, {})).toBe(1.3);
    expect(getFontScale(0.85, {})).toBe(0.85);
  });

  test('is 1 when allowFontScaling is false', () => {
    expect(getFontScale(1.3, { allowFontScaling: false })).toBe(1);
  });

  test('maxFontSizeMultiplier caps it, as on Text', () => {
    expect(getFontScale(2, { maxFontSizeMultiplier: 1.5 })).toBe(1.5);
    expect(getFontScale(1.2, { maxFontSizeMultiplier: 1.5 })).toBe(1.2);
  });

  test('a maxFontSizeMultiplier below 1, such as 0, means no limit', () => {
    expect(getFontScale(2, { maxFontSizeMultiplier: 0 })).toBe(2);
    expect(getFontScale(2, { maxFontSizeMultiplier: 0.5 })).toBe(2);
  });
});
