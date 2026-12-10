/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { renderHook } from '@testing-library/react';

import type { FontData } from '@math-blocks/opentype';

import { FontDataContext, useFontData } from '../font-data-context';

describe('useFontData', () => {
  test('returns the font from the nearest provider', () => {
    // Only `font` is checked, so a stand-in will do.
    const fontData = { font: {}, fontFamily: 'Test' } as unknown as FontData;
    const { result } = renderHook(() => useFontData('MathRenderer'), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <FontDataContext.Provider value={fontData}>
          {children}
        </FontDataContext.Provider>
      ),
    });
    expect(result.current).toBe(fontData);
  });

  test('names the component that needs a font when there is no provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useFontData('MathEditor'))).toThrow(
      'MathEditor needs a font: render it inside a FontDataContext.Provider',
    );
  });
});
