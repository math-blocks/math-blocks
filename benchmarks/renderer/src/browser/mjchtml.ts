import { CHTML } from '@mathjax/src/js/output/chtml.js';
import { MathJaxNewcmFont } from '@mathjax/mathjax-newcm-font/js/chtml.js';

import { makeMathJax } from './mathjax';

// Loads every font face MathJax's stylesheet declares, so that rendering
// doesn't wait for them.
const preloadFonts = async (): Promise<void> => {
  const families = new Set<string>();
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (rule instanceof CSSFontFaceRule) {
        families.add(
          rule.style.getPropertyValue('font-family').replace(/["']/g, ''),
        );
      }
    }
  }
  await Promise.all(
    [...families].map((family) => document.fonts.load(`1em ${family}`)),
  );
};

makeMathJax(
  () =>
    new CHTML<HTMLElement, Text, Document>({
      fontData: MathJaxNewcmFont,
      fontURL: './mj-woff2',
    }),
  preloadFonts,
);
