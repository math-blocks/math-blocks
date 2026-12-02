import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter, RouterProvider, Link } from 'react-router-dom';

import BaselinePage from './basline/baseline-page';
import EditorPage from './editor/editor-page';
import EditorApiPage from './editor-api/editor-api-page';
import MathFieldsPage from './math-fields/math-fields-page';
import MathRendererPage from './math-renderer/math-renderer-page';
import FontsPage from './fonts/fonts-page';
import ParserPage from './parser/parser-page';
import MathmlPage from './mathml/mathml-page';
import HandwritingPage from './handwriting/handwriting-page';
import SolverPage from './solver/solver-page';
import OpenTypeDemo from './opentype/opentype-demo';
import SvgPage from './svg/svg-page';
import WorksheetPage from './worksheet/worksheet-page';
import NarrowEditorPage from './narrow-editor/narrow-editor-page';

const container = document.createElement('div');

if (document.body) {
  document.body.appendChild(container);
}

const Homepage = () => {
  return (
    <div>
      <h1>MathBlocks Demos</h1>
      <ul>
        <li>
          <Link to="/baseline">Baseline</Link>
        </li>
        <li>
          <Link to="/editor">Editor</Link>
        </li>
        <li>
          <Link to="/math-fields">Math fields (the editor as an input)</Link>
        </li>
        <li>
          <Link to="/math-renderer">Math renderer</Link>
        </li>
        <li>
          <Link to="/fonts">Fonts and typography</Link>
        </li>
        <li>
          <Link to="/editor-api">Driving the editor from code</Link>
        </li>
        <li>
          <Link to="/parser">Parser</Link>
        </li>
        <li>
          <Link to="/mathml">Mathml</Link>
        </li>
        <li>
          <Link to="/handwriting">Handwriting input</Link>
        </li>
        <li>
          <Link to="/auto-solver">Auto-solver</Link>
        </li>
        <li>
          <Link to="/opentype-demo">OpenType Demo</Link>
        </li>
        <li>
          <Link to="/svg">SVG</Link>
        </li>
        <li>
          <Link to="/worksheet">Worksheet (shared glyph definitions)</Link>
        </li>
        <li>
          <Link to="/narrow-editor">Narrow editors (scrolling)</Link>
        </li>
      </ul>
      <p>
        {/* Relative to the page's <base>, so it works on GitHub Pages. */}
        <a href="docs/">API documentation</a>
      </p>
    </div>
  );
};

const NotFound = () => {
  return (
    <div>
      <h1>404: Not Found</h1>
    </div>
  );
};

const router = createHashRouter([
  {
    path: '/',
    Component: Homepage,
  },
  {
    path: '/baseline',
    Component: BaselinePage,
  },
  {
    path: '/editor',
    Component: EditorPage,
  },
  {
    path: '/math-fields',
    Component: MathFieldsPage,
  },
  {
    path: '/math-renderer',
    Component: MathRendererPage,
  },
  {
    path: '/fonts',
    Component: FontsPage,
  },
  {
    path: '/editor-api',
    Component: EditorApiPage,
  },
  {
    path: '/parser',
    Component: ParserPage,
  },
  {
    path: '/mathml',
    Component: MathmlPage,
  },
  {
    path: '/handwriting',
    Component: HandwritingPage,
  },
  {
    path: '/auto-solver',
    Component: SolverPage,
  },
  {
    path: '/opentype-demo',
    Component: OpenTypeDemo,
  },
  {
    path: '/svg',
    Component: SvgPage,
  },
  {
    path: '/worksheet',
    Component: WorksheetPage,
  },
  {
    path: '/narrow-editor',
    Component: NarrowEditorPage,
  },
  {
    path: '/*',
    Component: NotFound,
  },
]);

const root = createRoot(container);
root.render(<RouterProvider router={router} />);

console.log('hello, world!');
