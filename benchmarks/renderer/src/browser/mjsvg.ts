import { SVG } from '@mathjax/src/js/output/svg.js';
import { MathJaxNewcmFont } from '@mathjax/mathjax-newcm-font/js/svg.js';

import { makeMathJax } from './mathjax';

// 'local' writes each glyph's path into every SVG that uses it.
makeMathJax(
  () =>
    new SVG<HTMLElement, Text, Document>({
      fontData: MathJaxNewcmFont,
      fontCache: 'local',
    }),
);
