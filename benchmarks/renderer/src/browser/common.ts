// What each library's page exposes to the runner as window.LIB. Every timed
// call resolves to `script`, the time spent in the render call itself, and
// `paint`, the time from the call to the next frame, which includes style,
// layout and paint.
import { EDIT, PAGE, SINGLE } from '../corpus';

export type Timing = { readonly script: number; readonly paint: number };

/** What the runner calls, as window.LIB. */
export type BenchmarkPage = {
  /**
   * Sets the library up and returns how long that took. With `preloadFonts`
   * false, web fonts aren't loaded ahead of time, so the size measurement can
   * see which ones rendering needs.
   */
  readonly setup: (preloadFonts?: boolean) => Promise<number>;
  readonly clear: () => void;
  /** The number of elements, and the size of the HTML, in the container. */
  readonly dom: () => { readonly elements: number; readonly bytes: number };
  readonly page: () => Promise<Timing>;
  readonly single: () => Promise<Timing>;
  readonly startEdit: () => Promise<void>;
  readonly edit: (i: number) => Promise<Timing>;
};

/** What each library's page implements. */
export type Library = {
  readonly setup: (preloadFonts: boolean) => Promise<void>;
  readonly render: (container: HTMLElement, texs: readonly string[]) => void;
  readonly clear: (container: HTMLElement) => void;
  readonly startEdit: (container: HTMLElement, tex: string) => void;
  readonly edit: (container: HTMLElement, tex: string) => void;
};

declare global {
  interface Window {
    LIB?: BenchmarkPage;
  }
}

const nextFrame = (start: number, script: number): Promise<Timing> =>
  new Promise((resolve) =>
    requestAnimationFrame(() =>
      setTimeout(() => resolve({ script, paint: performance.now() - start })),
    ),
  );

const time = (fn: () => void): Promise<Timing> => {
  const start = performance.now();
  fn();
  return nextFrame(start, performance.now() - start);
};

export const expose = (library: Library): void => {
  const container = document.getElementById('c');
  if (!container) {
    throw new Error('The page has no #c container');
  }
  window.LIB = {
    async setup(preloadFonts = true) {
      const start = performance.now();
      await library.setup(preloadFonts);
      return performance.now() - start;
    },
    clear: () => library.clear(container),
    dom: () => ({
      elements: container.querySelectorAll('*').length,
      bytes: container.innerHTML.length,
    }),
    page: () => time(() => library.render(container, PAGE)),
    single: () => time(() => library.render(container, [SINGLE])),
    async startEdit() {
      library.startEdit(container, EDIT[0]);
      await nextFrame(0, 0);
    },
    // The first edit changes i^2 to i^3, the next changes it back, and so on.
    edit: (i) => time(() => library.edit(container, EDIT[(i + 1) % 2])),
  };
};

export const clearChildren = (container: HTMLElement): void => {
  container.textContent = '';
};
