// MathJax 4 in direct mode, without its loader. makeMathJax is shared by the
// SVG and CHTML pages.
import { mathjax } from '@mathjax/src/js/mathjax.js';
import { TeX } from '@mathjax/src/js/input/tex.js';
import { browserAdaptor } from '@mathjax/src/js/adaptors/browserAdaptor.js';
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js';
import type { MathDocument } from '@mathjax/src/js/core/MathDocument.js';
import type { SVG } from '@mathjax/src/js/output/svg.js';
import type { CHTML } from '@mathjax/src/js/output/chtml.js';
import '@mathjax/src/js/input/tex/base/BaseConfiguration.js';
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js';

import { clearChildren, expose } from './common';

type Output =
  | SVG<HTMLElement, Text, Document>
  | CHTML<HTMLElement, Text, Document>;

export const makeMathJax = (
  createOutput: () => Output,
  preloadFonts?: () => Promise<void>,
): void => {
  let doc: MathDocument<HTMLElement, Text, Document> | null = null;
  let output: Output | null = null;
  let sheet: HTMLElement | null = null;
  let editElement: HTMLElement | null = null;

  // CHTML adds CSS for each character it draws, so its stylesheet is updated
  // after every render. That's part of the timed render, as in a real page.
  const updateStyleSheet = (): void => {
    if (!output || !doc) return;
    const next = output.styleSheet(doc);
    if (next !== sheet) {
      sheet?.remove();
      sheet = next;
      document.head.appendChild(next);
    }
  };
  const convert = (tex: string): HTMLElement => {
    if (!doc) throw new Error('MathJax is not set up');
    return doc.convert(tex, { display: true }) as HTMLElement;
  };

  expose({
    async setup(preload) {
      RegisterHTMLHandler(browserAdaptor());
      output = createOutput();
      doc = mathjax.document(document, {
        InputJax: new TeX({ packages: ['base', 'ams'] }),
        OutputJax: output,
      }) as MathDocument<HTMLElement, Text, Document>;
      updateStyleSheet();
      if (preload) {
        await preloadFonts?.();
      }
    },
    render(container, texs) {
      for (const tex of texs) {
        const element = document.createElement('div');
        element.appendChild(convert(tex));
        container.appendChild(element);
      }
      updateStyleSheet();
    },
    clear: clearChildren,
    startEdit(container, tex) {
      editElement = document.createElement('div');
      container.appendChild(editElement);
      editElement.appendChild(convert(tex));
      updateStyleSheet();
    },
    edit(_container, tex) {
      editElement?.replaceChildren(convert(tex));
      updateStyleSheet();
    },
  });
};
