import '@testing-library/jest-dom/vitest';

// jsdom doesn't compute styles for pseudo-elements, such as ::selection: it
// reports "Not implemented" and returns the element's own style. Return an
// empty style instead, which is what browsers give for a pseudo-element the
// page doesn't style. A test can stub a style of its own on top of this.
if (typeof window !== 'undefined') {
  const getComputedStyle = window.getComputedStyle.bind(window);
  window.getComputedStyle = (element, pseudoElement) =>
    pseudoElement
      ? document.createElement('div').style
      : getComputedStyle(element);
}

// jsdom has no matchMedia, which Reanimated's web build calls as it loads,
// to check the "reduce motion" setting. Nothing matches, as in a browser
// with no media features turned on.
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}
