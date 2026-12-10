/**
 * @vitest-environment jsdom
 */
import { renderHook } from '@testing-library/react';
import type { RenderHookResult } from '@testing-library/react';

import { useMissingGlyphs } from '../use-missing-glyphs';
import type { MissingGlyphCallback } from '../use-missing-glyphs';

type Chars = readonly (readonly [string, string?])[];

// Renders the hook, recording `chars` during each render, as the typesetter
// would.
const setup = (
  onMissingGlyph: MissingGlyphCallback | undefined,
): RenderHookResult<MissingGlyphCallback | undefined, { chars: Chars }> =>
  renderHook(
    ({ chars }: { chars: Chars }) => {
      const record = useMissingGlyphs(onMissingGlyph);
      for (const [char, group] of chars) {
        record?.(char, group);
      }
      return record;
    },
    { initialProps: { chars: [] as Chars } },
  );

describe('useMissingGlyphs', () => {
  test('returns undefined when there is no onMissingGlyph', () => {
    const { result } = setup(undefined);
    expect(result.current).toBeUndefined();
  });

  test('reports each missing character once, after render', () => {
    const onMissingGlyph = vi.fn<MissingGlyphCallback>();
    const { rerender } = setup(onMissingGlyph);
    expect(onMissingGlyph).not.toHaveBeenCalled();

    rerender({
      chars: [
        ['α', 'greek'],
        ['α', 'greek'],
        ['∫', 'calculus'],
      ],
    });
    expect(onMissingGlyph.mock.calls).toEqual([
      ['α', 'greek'],
      ['∫', 'calculus'],
    ]);
  });

  test('reports again only when the set of missing characters changes', () => {
    const onMissingGlyph = vi.fn<MissingGlyphCallback>();
    const { rerender } = setup(onMissingGlyph);

    rerender({ chars: [['α', 'greek']] });
    rerender({ chars: [['α', 'greek']] });
    expect(onMissingGlyph).toHaveBeenCalledTimes(1);

    rerender({
      chars: [
        ['α', 'greek'],
        ['β', 'greek'],
      ],
    });
    expect(onMissingGlyph.mock.calls.slice(1)).toEqual([
      ['α', 'greek'],
      ['β', 'greek'],
    ]);
  });
});
