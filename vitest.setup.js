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
