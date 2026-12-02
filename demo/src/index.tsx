import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter, Navigate, RouterProvider } from 'react-router-dom';

import HomePage from './home/home-page';
import EditorPage from './editor/editor-page';
import EditorApiPage from './editor-api/editor-api-page';
import MathFieldsPage from './math-fields/math-fields-page';
import MathRendererPage from './math-renderer/math-renderer-page';
import FontsPage from './fonts/fonts-page';
import ParserPage from './parser/parser-page';
import SolverPage from './solver/solver-page';
import BaselinePage from './basline/baseline-page';
import WorksheetPage from './worksheet/worksheet-page';
import NarrowEditorPage from './narrow-editor/narrow-editor-page';

const container = document.createElement('div');

if (document.body) {
  document.body.appendChild(container);
}

const NotFound = (): React.ReactElement => {
  return (
    <div>
      <h1>404: Not Found</h1>
    </div>
  );
};

const router = createHashRouter([
  { path: '/', Component: HomePage },
  { path: '/editor', Component: EditorPage },
  { path: '/math-fields', Component: MathFieldsPage },
  { path: '/math-renderer', Component: MathRendererPage },
  { path: '/fonts', Component: FontsPage },
  { path: '/editor-api', Component: EditorApiPage },
  { path: '/parser', Component: ParserPage },
  { path: '/solver', Component: SolverPage },
  // The solver's old route, so that links to it still work.
  { path: '/auto-solver', element: <Navigate to="/solver" replace /> },
  // Pages for the e2e tests, which the home page doesn't link to. The
  // baseline page has math inside lines of text, for the renderer's selection
  // and copying tests (e2e/demo.spec.ts). The worksheet has enough math on
  // one page to test shared glyph definitions (e2e/glyph-defs.spec.ts). The
  // narrow editors test scrolling and focus (e2e/scroll.spec.ts,
  // e2e/scrollbar.spec.ts and e2e/focus.spec.ts).
  { path: '/baseline', Component: BaselinePage },
  { path: '/worksheet', Component: WorksheetPage },
  { path: '/narrow-editor', Component: NarrowEditorPage },
  { path: '/*', Component: NotFound },
]);

const root = createRoot(container);
root.render(<RouterProvider router={router} />);
