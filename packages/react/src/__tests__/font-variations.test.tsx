/**
 * @vitest-environment jsdom
 */
// The fontVariations prop and CSS font-variation-settings, which choose where
// MathEditor and MathRenderer draw a variable font.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, render, waitFor } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { Font, FontData } from '@math-blocks/opentype';

import MathEditor from '../math-editor';
import MathRenderer from '../math-renderer';
import { FontDataContext } from '../font-data-context';
import {
  parseFontVariationSettings,
  refreshFontSettings,
} from '../font-settings';
import type { MathEditorHandle } from '../editor-handle';

// jsdom doesn't run CSS transitions, which style-observer relies on, so a fake
// stands in for it. Tests call `observers[i].callback` to report a change.
// The components keep one observer for the life of the page, so it carries
// over from one test to the next.
type FakeRecord = { readonly target: Element };
type FakeObserver = {
  readonly callback: (records: readonly FakeRecord[]) => void;
  readonly observed: Set<Element>;
};
const observers = vi.hoisted((): FakeObserver[] => []);
// The order in which probes are observed and computed styles are read.
const events = vi.hoisted((): string[] => []);
vi.mock('style-observer', () => ({
  default: class {
    readonly observer: FakeObserver;
    constructor(callback: (records: readonly FakeRecord[]) => void) {
      this.observer = { callback, observed: new Set() };
      observers.push(this.observer);
    }
    observe(target: Element): void {
      events.push('observe');
      this.observer.observed.add(target);
    }
    unobserve(target: Element): void {
      this.observer.observed.delete(target);
    }
  },
}));

const { row, char } = Editor.builders;
const math = row([char('x'), char('+'), char('1')]);

const ASSETS = path.join(__dirname, '../../../../assets');

let fontData: FontData;
let staticFontData: FontData;

beforeAll(async () => {
  const load = async (file: string): Promise<Font> =>
    parse(new Blob([fs.readFileSync(path.join(ASSETS, file))]));
  fontData = getFontData(await load('PennstanderMathVF.ttf'), 'Pennstander');
  staticFontData = getFontData(await load('STIX2Math.otf'), 'STIX2');
});

// What `font-variation-settings` computes to, as jsdom doesn't inherit it.
let cssValue = 'normal';
// How many times the components have read computed styles.
let reads = 0;

beforeEach(() => {
  events.length = 0;
  cssValue = 'normal';
  const original = window.getComputedStyle.bind(window);
  reads = 0;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    reads++;
    events.push('read');
    const style = original(element, pseudo);
    return new Proxy(style, {
      get: (target, key) =>
        key === 'getPropertyValue'
          ? (name: string) =>
              name === 'font-variation-settings'
                ? cssValue
                : target.getPropertyValue(name)
          : Reflect.get(target, key),
    });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// The location in the glyph definition IDs: a variable font away from its
// Regular instance is named by its location, e.g. Pennstander-wght900-....
const locationOf = (container: HTMLElement): string | null => {
  const href = container.querySelector('use')?.getAttribute('href') ?? '';
  return /-(wght[^-]+)-/.exec(href)?.[1] ?? null;
};
const drawsAt = (container: HTMLElement): string =>
  locationOf(container) ?? 'Regular';

// Renderers here read and watch CSS unless a test says otherwise. They
// don't by default; see the 'cssFontSettings' tests.
const renderer = (
  props: Partial<React.ComponentProps<typeof MathRenderer>> = {},
  font = fontData,
): React.ReactElement => (
  <FontDataContext.Provider value={font}>
    <MathRenderer row={math} cssFontSettings="observe" {...props} />
  </FontDataContext.Provider>
);

describe('parseFontVariationSettings', () => {
  test.each([
    ['normal', {}],
    ['"wght" 600', { wght: 600 }],
    ['"wght" 600, "MLNT" -7.5', { wght: 600, MLNT: -7.5 }],
    // Browsers normalize the computed value to `"wght" 600, "MWGT" 0.5`, but
    // jsdom returns it as written, so the parser accepts anything CSS does:
    // no space after the comma, single quotes and no leading zero.
    ["'wght' 600,'MWGT' .5", { wght: 600, MWGT: 0.5 }],
    ['"wght" 300, "wght" 700', { wght: 700 }],
    ['"wght" 1e2', { wght: 100 }],
    ['wght 600, "toolong" 1, "MLNT" -15', { MLNT: -15 }],
    ['', {}],
  ])('parses %j', (value, expected) => {
    expect(parseFontVariationSettings(value)).toEqual(expected);
  });
});

describe('MathRenderer', () => {
  test('draws a variable font at its Regular instance by default', () => {
    const { container } = render(renderer());
    expect(drawsAt(container)).toBe('Regular');
  });

  test('draws at the location the prop gives, and redraws when it changes', () => {
    const { container, rerender } = render(
      renderer({ fontVariations: { wght: 900 } }),
    );
    expect(drawsAt(container)).toBe('wght900');
    rerender(renderer({ fontVariations: { wght: 200 } }));
    expect(drawsAt(container)).toBe('wght200');
    rerender(renderer());
    expect(drawsAt(container)).toBe('Regular');
  });

  test('reads font-variation-settings when it mounts', () => {
    cssValue = '"wght" 700, "MLNT" 0';
    const { container } = render(renderer());
    expect(container.querySelector('use')?.getAttribute('href')).toContain(
      'wght700-MWGT0-MLNT0',
    );
  });

  test('takes the prop over CSS, axis by axis', () => {
    cssValue = '"wght" 700, "MLNT" 0';
    const { container } = render(renderer({ fontVariations: { wght: 300 } }));
    expect(container.querySelector('use')?.getAttribute('href')).toContain(
      'wght300-MWGT0-MLNT0',
    );
  });

  test('ignores the prop and CSS for a static font, and unknown axes', () => {
    cssValue = '"XXXX" 5';
    const { container } = render(
      renderer({ fontVariations: { wght: 900 } }, staticFontData),
    );
    expect(container.querySelector('use')?.getAttribute('href')).toMatch(
      /-STIX2-\d+$/,
    );
    const variable = render(renderer());
    expect(drawsAt(variable.container)).toBe('Regular');
  });

  test('refreshFontSettings picks up a change', () => {
    const { container } = render(renderer());
    cssValue = '"wght" 800';
    expect(drawsAt(container)).toBe('Regular');
    act(() => refreshFontSettings());
    expect(drawsAt(container)).toBe('wght800');
  });

  test('re-reads CSS when it re-typesets anyway, such as for a new font size', () => {
    const { container, rerender } = render(renderer({ fontSize: 40 }));
    cssValue = '"wght" 800';
    rerender(renderer({ fontSize: 50 }));
    expect(drawsAt(container)).toBe('wght800');
  });

  test("doesn't read CSS on a re-render that wouldn't re-typeset otherwise", () => {
    const { rerender } = render(renderer({ fontSize: 40 }));
    const calls = reads;
    rerender(renderer({ fontSize: 40, showCursor: true }));
    rerender(renderer({ fontSize: 40, showCursor: false }));
    expect(reads).toBe(calls);
  });

  test("redraws when style-observer reports a change, reading CSS once per batch, and stops observing when it's unmounted", async () => {
    const { container, unmount } = render(renderer());
    await waitFor(() => expect(observers[0]?.observed.size).toBe(1));
    const [observer] = observers;
    const [probe] = observer.observed;
    // It watches its own hidden element, not the app's.
    expect(probe.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('svg')?.contains(probe)).toBe(false);

    cssValue = '"wght" 600';
    const calls = reads;
    act(() =>
      observer.callback([
        { target: probe },
        { target: probe },
        { target: probe },
      ]),
    );
    expect(drawsAt(container)).toBe('wght600');
    expect(reads - calls).toBe(1);

    unmount();
    expect(observer.observed.size).toBe(0);
    // A callback that was already on its way does nothing.
    const before = reads;
    expect(() => observer.callback([{ target: probe }])).not.toThrow();
    expect(reads).toBe(before);
  });

  test('shares one observer, observing every probe before reading any', async () => {
    const { container } = render(
      <>
        <div>{renderer()}</div>
        <div>{renderer()}</div>
      </>,
    );
    await waitFor(() => expect(observers[0]?.observed.size).toBe(2));
    expect(observers).toHaveLength(1);
    const [observer] = observers;
    const reading = events.slice(events.indexOf('observe'));
    expect(reading).toEqual(['observe', 'observe', 'read', 'read']);

    // A change reaches only the renderer whose probe changed.
    cssValue = '"wght" 600';
    const [first] = observer.observed;
    act(() => observer.callback([{ target: first }]));
    const [a, b] = container.querySelectorAll<HTMLElement>(':scope > div');
    expect(drawsAt(a)).toBe('wght600');
    expect(drawsAt(b)).toBe('Regular');
  });

  test("doesn't start observing if it unmounts before style-observer loads", async () => {
    const { unmount } = render(renderer());
    unmount();
    await import('style-observer');
    // Let the component's own import() settle too.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(events).not.toContain('observe');
  });

  test('keeps one observer for the life of the page', async () => {
    const first = render(renderer());
    await waitFor(() => expect(observers[0]?.observed.size).toBe(1));
    first.unmount();
    expect(observers[0].observed.size).toBe(0);
    render(renderer());
    await waitFor(() => expect(observers[0].observed.size).toBe(1));
    expect(observers).toHaveLength(1);
  });
});

describe('cssFontSettings', () => {
  // Lets style-observer's import, if any, settle.
  const settle = async (): Promise<void> => {
    await import('style-observer');
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  test("is 'off' by default: CSS is never read or watched", async () => {
    cssValue = '"wght" 600';
    const { container } = render(renderer({ cssFontSettings: undefined }));
    await settle();
    expect(drawsAt(container)).toBe('Regular');
    expect(reads).toBe(0);
    expect(events).not.toContain('observe');
    // There's no probe to copy or to read from.
    expect(container.querySelector('span[aria-hidden="true"]')).toBeNull();
    act(() => refreshFontSettings());
    expect(reads).toBe(0);
  });

  test("'read' reads CSS without watching it", async () => {
    cssValue = '"wght" 600';
    const { container } = render(renderer({ cssFontSettings: 'read' }));
    await settle();
    expect(drawsAt(container)).toBe('wght600');
    expect(events).not.toContain('observe');
    cssValue = '"wght" 300';
    act(() => refreshFontSettings());
    expect(drawsAt(container)).toBe('wght300');
  });

  test("switching to 'off' drops CSS's settings and stops watching", async () => {
    cssValue = '"wght" 600';
    const { container, rerender } = render(renderer());
    await waitFor(() => expect(observers[0]?.observed.size).toBe(1));
    expect(drawsAt(container)).toBe('wght600');
    rerender(renderer({ cssFontSettings: 'off' }));
    expect(drawsAt(container)).toBe('Regular');
    expect(observers[0].observed.size).toBe(0);
  });
});

describe('MathEditor', () => {
  const editor = (
    ref: React.Ref<MathEditorHandle>,
    fontVariations?: Record<string, number>,
  ): React.ReactElement => (
    <FontDataContext.Provider value={fontData}>
      <MathEditor
        ref={ref}
        row={math}
        readonly={false}
        fontVariations={fontVariations}
        cssFontSettings="read"
      />
    </FontDataContext.Provider>
  );

  test('redraws when the prop changes, keeping the selection and the undo history', () => {
    const ref = React.createRef<MathEditorHandle>();
    const { container, rerender } = render(editor(ref));
    act(() => {
      ref.current?.insert('y');
      ref.current?.run('extendLeft');
    });
    const before = ref.current?.getState();
    expect(drawsAt(container)).toBe('Regular');

    rerender(editor(ref, { wght: 900 }));
    expect(drawsAt(container)).toBe('wght900');
    expect(ref.current?.getState()).toBe(before);
    expect(ref.current?.canUndo()).toBe(true);
  });

  test("its handle's refresh picks up a change to CSS", () => {
    const ref = React.createRef<MathEditorHandle>();
    const { container } = render(editor(ref));
    cssValue = '"wght" 250';
    act(() => ref.current?.refresh());
    expect(drawsAt(container)).toBe('wght250');
  });
});
