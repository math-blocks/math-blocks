import katex from 'katex';

import type { CreateRenderer } from './renderer';

export const create: CreateRenderer = () =>
  Promise.resolve({
    render: (texs) =>
      texs
        .map((tex) => katex.renderToString(tex, { displayMode: true }))
        .join(''),
  });
