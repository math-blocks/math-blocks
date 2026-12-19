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

// jsdom has no PointerEvent, so React Testing Library's fireEvent.pointerDown
// and friends would send a plain Event without pointerType or coordinates.
// This is a MouseEvent with the pointer fields the components read.
if (typeof window !== 'undefined' && !('PointerEvent' in window)) {
  class PointerEvent extends window.MouseEvent {
    constructor(type, init = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? 'mouse';
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  window.PointerEvent = PointerEvent;
}
