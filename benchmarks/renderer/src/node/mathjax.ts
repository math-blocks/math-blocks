// MathJax 4 in direct mode, without its loader, with the New Computer Modern
// font. Each output gets its own document, so each can be timed on its own.
// With 'svg-global', each call's markup ends with the shared glyph paths, as
// a page would include them once.
import { mathjax } from '@mathjax/src/js/mathjax.js';
import { TeX } from '@mathjax/src/js/input/tex.js';
import { SVG } from '@mathjax/src/js/output/svg.js';
import { CHTML } from '@mathjax/src/js/output/chtml.js';
import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js';
import type { LiteElement } from '@mathjax/src/js/adaptors/lite/Element.js';
import type { LiteText } from '@mathjax/src/js/adaptors/lite/Text.js';
import type { LiteDocument } from '@mathjax/src/js/adaptors/lite/Document.js';
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js';
import '@mathjax/src/js/input/tex/base/BaseConfiguration.js';
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js';
import { MathJaxNewcmFont as SvgFont } from '@mathjax/mathjax-newcm-font/js/svg.js';
import { MathJaxNewcmFont as ChtmlFont } from '@mathjax/mathjax-newcm-font/js/chtml.js';

import type { CreateRenderer } from './renderer';

export const create: CreateRenderer = (_fontDir, output) => {
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const svg =
    output === 'chtml'
      ? null
      : new SVG<LiteElement, LiteText, LiteDocument>({
          fontData: SvgFont,
          fontCache: output === 'svg-global' ? 'global' : 'local',
        });
  const doc = mathjax.document('', {
    InputJax: new TeX({ packages: ['base', 'ams'] }),
    OutputJax: svg ?? new CHTML({ fontData: ChtmlFont }),
  });
  return Promise.resolve({
    render: (texs) => {
      const markup = texs
        .map((tex) =>
          adaptor.outerHTML(doc.convert(tex, { display: true }) as LiteElement),
        )
        .join('');
      if (output !== 'svg-global' || !svg) return markup;
      const cache = adaptor.outerHTML(svg.fontCache.getCache());
      svg.fontCache.clearCache();
      return markup + cache;
    },
  });
};
