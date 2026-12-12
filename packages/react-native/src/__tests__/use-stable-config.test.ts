/**
 * @vitest-environment jsdom
 */
import { renderHook } from '@testing-library/react';

import { useStableConfig } from '../use-stable-config';

describe('useStableConfig', () => {
  test('keeps the same object while only its functions change, which call the latest', () => {
    const calls: string[] = [];
    const { result, rerender } = renderHook(
      ({ name, enabled }: { name: string; enabled: boolean }) =>
        useStableConfig({
          enabled,
          onUpdate: (n: number): void => {
            calls.push(`${name} ${n}`);
          },
        }),
      { initialProps: { name: 'first', enabled: true } },
    );
    const first = result.current;
    rerender({ name: 'second', enabled: true });
    expect(result.current).toBe(first);
    first.onUpdate(1);
    expect(calls).toEqual(['second 1']);

    rerender({ name: 'third', enabled: false });
    expect(result.current).not.toBe(first);
    expect(result.current.enabled).toBe(false);
    result.current.onUpdate(2);
    expect(calls).toEqual(['second 1', 'third 2']);
  });
});
