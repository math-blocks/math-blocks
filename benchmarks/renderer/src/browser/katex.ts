import katex from 'katex';

import { clearChildren, expose } from './common';

// The KaTeX fonts the corpus uses, loaded in setup so that rendering doesn't
// wait for them.
const FONTS = [
  '1em KaTeX_Main',
  'italic 1em KaTeX_Main',
  'italic 1em KaTeX_Math',
  '1em KaTeX_Size1',
  '1em KaTeX_Size2',
  '1em KaTeX_Size3',
  '1em KaTeX_Size4',
  '1em KaTeX_AMS',
];

let editElement: HTMLElement | null = null;

const renderInto = (element: HTMLElement, tex: string): void =>
  katex.render(tex, element, { displayMode: true });

expose({
  async setup(preloadFonts) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = './katex/katex.min.css';
    await new Promise((resolve) => {
      link.onload = resolve;
      document.head.appendChild(link);
    });
    if (preloadFonts) {
      await Promise.all(FONTS.map((font) => document.fonts.load(font)));
    }
  },
  render(container, texs) {
    for (const tex of texs) {
      const element = document.createElement('div');
      renderInto(element, tex);
      container.appendChild(element);
    }
  },
  clear: clearChildren,
  startEdit(container, tex) {
    editElement = document.createElement('div');
    container.appendChild(editElement);
    renderInto(editElement, tex);
  },
  edit(_container, tex) {
    if (editElement) {
      renderInto(editElement, tex);
    }
  },
});
