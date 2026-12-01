// Reads the CSS font settings that apply to math. Glyphs are drawn as SVG
// paths, so the browser doesn't apply properties such as
// `font-variation-settings` to them; MathEditor and MathRenderer read the
// computed values and typeset with them instead. That lets a theme or an
// ancestor element choose where to draw a variable font, and keeps the math
// matching text around it in the same font.
//
// Only `font-variation-settings` is read, not `font-weight` or
// `font-stretch`: the computed `font-weight` is 400 even when the page sets
// nothing, so reading it would draw every variable font at weight 400, not at
// its Regular instance.
import * as React from 'react';

import { useIsomorphicLayoutEffect } from './glyph-defs';

/** The font settings read from CSS. */
export type FontSettings = {
  // `font-variation-settings`, by axis tag. Empty when it's `normal`.
  readonly fontVariations: Readonly<Record<string, number>>;
};

// Every property that FontSettings is read from. They're watched for changes
// together, so that one change to several of them typesets once.
const WATCHED_PROPERTIES = [
  'font-variation-settings',
  'font-optical-sizing',
  'font-feature-settings',
];

// One setting in `font-variation-settings`: a quoted four-character tag and a
// number, e.g. `"wght" 600`. Browsers serialize the computed value with
// double quotes.
const VARIATION =
  /^\s*(["'])(.{4})\1\s+(-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?)\s*$/i;

/**
 * Parses a `font-variation-settings` value, such as `"wght" 600, "MLNT"
 * -7.5`, into values by axis tag. `normal`, and anything it can't parse,
 * give no values. A tag given twice takes its last value, as in CSS.
 */
export const parseFontVariationSettings = (
  value: string,
): Record<string, number> => {
  const result: Record<string, number> = {};
  if (value.trim() === 'normal') {
    return result;
  }
  for (const setting of value.split(',')) {
    const match = VARIATION.exec(setting);
    if (match) {
      result[match[2]] = Number(match[3]);
    }
  }
  return result;
};

/**
 * Reads the font settings that apply to `element` from its computed style.
 * Without an element, there are none.
 */
export const readFontSettings = (element: Element | null): FontSettings => {
  const style = element?.ownerDocument.defaultView?.getComputedStyle(element);
  return {
    fontVariations: parseFontVariationSettings(
      style?.getPropertyValue('font-variation-settings') ?? '',
    ),
  };
};

const sameValues = (
  a: Readonly<Record<string, number>>,
  b: Readonly<Record<string, number>>,
): boolean => {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => a[key] === b[key])
  );
};

// Every mounted MathEditor's and MathRenderer's way of reading its settings
// again; see refreshFontSettings.
const mounted = new Set<() => void>();

/**
 * Reads the CSS font settings again for every MathEditor and MathRenderer on
 * the page, and re-typesets the ones whose settings changed. They notice most
 * changes on their own: call this after changing settings in a browser where
 * they can't, or in a way they don't see, such as a CSS animation.
 */
export const refreshFontSettings = (): void => {
  mounted.forEach((refresh) => refresh());
};

// Zero-size, out of the layout and invisible, but rendered: the observer
// notices changes through CSS transitions, which don't run in a
// `display: none` element.
const PROBE_STYLE: React.CSSProperties = {
  position: 'absolute',
  width: 0,
  height: 0,
  overflow: 'hidden',
  visibility: 'hidden',
  pointerEvents: 'none',
};

// One StyleObserver watches every component's probe. Components that mount
// together start being watched together: all their probes are observed,
// which sets a transition on each, before any is read, so the browser works
// out styles once rather than once per component.
type StyleObserverClass = typeof import('style-observer').default;
// Each probe's way of reading its settings again.
const watched = new Map<Element, () => void>();
// Probes to start observing once style-observer has loaded.
const pending = new Set<Element>();
let observer: InstanceType<StyleObserverClass> | null = null;
let loading: Promise<StyleObserverClass | null> | null = null;

const startObserving = (StyleObserver: StyleObserverClass | null): void => {
  if (!StyleObserver || pending.size === 0) {
    return;
  }
  // It calls back once for each batch of changes, with a record for each
  // changed property of each probe.
  observer ??= new StyleObserver((records) => {
    new Set(records.map((record) => record.target)).forEach((target) =>
      watched.get(target)?.(),
    );
  });
  const probes = [...pending];
  pending.clear();
  for (const probe of probes) {
    observer.observe(probe, WATCHED_PROPERTIES);
  }
  // Catch anything that changed while it loaded.
  for (const probe of probes) {
    watched.get(probe)?.();
  }
};

/**
 * Watches `probe`, calling `refresh` when its settings change, and returns a
 * function to stop.
 */
const watch = (probe: Element, refresh: () => void): (() => void) => {
  watched.set(probe, refresh);
  pending.add(probe);
  // style-observer is loaded only once a component mounts in a browser:
  // importing it changes the document (it registers a CSS property and adds
  // elements to test for browser bugs), and most pages never need it.
  // Without it, settings are still read at the other times listed in
  // useFontSettings' docs.
  loading ??= import('style-observer').then(
    (module) => module.default,
    () => null,
  );
  loading.then(startObserving).catch(() => {
    // style-observer can't run in this browser, e.g. without
    // IntersectionObserver.
  });
  return () => {
    watched.delete(probe);
    // It may unmount before style-observer loads.
    if (!pending.delete(probe)) {
      observer?.unobserve(probe, WATCHED_PROPERTIES);
    }
    if (watched.size === 0) {
      observer = null;
    }
  };
};

type FontSettingsResult = {
  // The `fontVariations` to typeset with: the prop's values, then CSS's for
  // axes the prop leaves out.
  readonly fontVariations: Readonly<Record<string, number>>;
  // A hidden element to render inside the component, where the settings are
  // read. It's the component's own, so that the observer, which changes the
  // `transition` of the element it watches, never touches the app's elements.
  readonly probe: React.ReactElement;
  readonly probeRef: React.RefObject<HTMLSpanElement | null>;
  // Reads the settings again, and re-renders if they changed.
  readonly refresh: () => void;
};

const NO_VALUES: Readonly<Record<string, number>> = {};

/**
 * Reads the CSS font settings where a component is, and combines them with
 * its `fontVariations` prop, which wins axis by axis.
 *
 * The settings are read when the component mounts, whenever any of `deps`
 * changes (things that re-typeset anyway, such as the font), on `refresh` and
 * `refreshFontSettings`, and whenever the computed values change, which
 * `style-observer` notices in browsers that support it. They're never read
 * while typing, since reading computed styles makes the browser work out
 * every style on the page.
 */
export const useFontSettings = (
  prop: Readonly<Record<string, number>> | undefined,
  deps: readonly unknown[],
): FontSettingsResult => {
  const probeRef = React.useRef<HTMLSpanElement>(null);
  const [fromCss, setFromCss] = React.useState(NO_VALUES);

  const refresh = React.useCallback((): void => {
    // It's only called while the component is mounted, when the probe is
    // rendered: watch and refreshFontSettings drop it when it unmounts.
    const { fontVariations } = readFontSettings(probeRef.current);
    setFromCss((current) =>
      sameValues(current, fontVariations) ? current : fontVariations,
    );
  }, []);

  // Before the browser paints, so the first frame already uses them.
  useIsomorphicLayoutEffect(refresh, deps);

  React.useEffect(() => {
    mounted.add(refresh);
    return () => {
      mounted.delete(refresh);
    };
  }, [refresh]);

  React.useEffect(() => {
    const probe = probeRef.current;
    return probe ? watch(probe, refresh) : undefined;
  }, [refresh]);

  const fontVariations = React.useMemo(
    () => (prop ? { ...fromCss, ...prop } : fromCss),
    // A new object with the same values, as an inline prop is on every
    // render, isn't a change.
    // oxlint-disable-next-line react/exhaustive-deps
    [fromCss, JSON.stringify(prop ?? null)],
  );

  return {
    fontVariations,
    probe: <span ref={probeRef} aria-hidden="true" style={PROBE_STYLE} />,
    probeRef,
    refresh,
  };
};
