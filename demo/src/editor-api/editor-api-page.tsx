// Drives a MathEditor from code, through the handle its ref gives, to build
// the quadratic formula step by step. It shows each call as it runs, so it
// doubles as documentation for MathEditorHandle.
import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import { FontDataContext, MathEditor } from '@math-blocks/react';
import type { MathEditorHandle } from '@math-blocks/react';
import { print } from '@math-blocks/tex';

import { FONTS, useFont } from '../shared/fonts';

import { QUADRATIC_STEPS } from './quadratic-script';
import type { Step } from './quadratic-script';

// How long each step shows while playing.
const STEP_MS = 600;

const styles = {
  page: {
    fontFamily: 'sans-serif',
    maxWidth: 900,
    margin: '0 auto',
    padding: 16,
  },
  controls: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    margin: '16px 0',
  },
  code: {
    fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
    fontSize: 14,
  },
  current: {
    background: '#fff6d6',
  },
  note: {
    color: '#555',
  },
} satisfies Record<string, React.CSSProperties>;

// Buttons that run steps keep focus where it is when clicked, so the editor
// stays focused and keeps showing its cursor. MathEditor only draws its cursor
// while it has focus.
// TODO(#900): drop this once MathEditor can show its cursor without focus.
const keepFocus = (e: React.MouseEvent): void => e.preventDefault();

const EditorApiPage: React.FunctionComponent = () => {
  const fontData = useFont(FONTS[0].folder);
  const editorRef = React.useRef<MathEditorHandle>(null);
  // A new row resets the editor, including its undo history.
  const [row, setRow] = React.useState(() => Editor.builders.row([]));
  // How many steps have run, and Tex.print of the math after the last one.
  const [count, setCount] = React.useState(0);
  const [tex, setTex] = React.useState('');
  const [playing, setPlaying] = React.useState(false);
  // The index of the next step. A ref, so that runNextStep always sees the
  // latest one.
  const nextIndexRef = React.useRef(0);

  const done = count === QUADRATIC_STEPS.length;
  const lastStep: Step | undefined = QUADRATIC_STEPS[count - 1];
  const nextStep: Step | undefined = QUADRATIC_STEPS[count];

  const runNextStep = React.useCallback((): void => {
    const editor = editorRef.current;
    const step = QUADRATIC_STEPS[nextIndexRef.current];
    if (!editor || !step) {
      return;
    }
    nextIndexRef.current += 1;
    step.run(editor);
    setCount(nextIndexRef.current);
    setTex(print(editor.getState().row));
  }, []);

  // While playing, run a step every STEP_MS until the script is done.
  React.useEffect(() => {
    if (!playing) {
      return;
    }
    if (done) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(runNextStep, STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, done, count, runNextStep]);

  // A click with the mouse (detail > 0) focuses the editor so its cursor
  // shows. Pressing a button from the keyboard leaves focus on the button.
  const focusEditorOnClick = (e: React.MouseEvent): void => {
    if (e.detail > 0) {
      editorRef.current?.focus();
    }
  };

  const reset = (): void => {
    setPlaying(false);
    setCount(0);
    setTex('');
    nextIndexRef.current = 0;
    setRow(Editor.builders.row([]));
  };

  if (!fontData) {
    return null;
  }

  return (
    <FontDataContext.Provider value={fontData}>
      <div style={styles.page}>
        <h1>Driving the editor from code</h1>
        <p>
          This page builds the quadratic formula by calling methods on the{' '}
          <code style={styles.code}>MathEditorHandle</code> that{' '}
          <code style={styles.code}>MathEditor</code> gives its{' '}
          <code style={styles.code}>ref</code>. No key events are faked. The
          editor is <code style={styles.code}>readonly</code>, so only the
          script changes it.
        </p>
        <pre style={styles.code}>
          {`const editor = useRef<MathEditorHandle>(null);
<MathEditor ref={editor} row={row} readonly />;
editor.current.insert('x');`}
        </pre>

        <MathEditor ref={editorRef} row={row} readonly fontSize={64} />

        <div style={styles.controls} role="toolbar" aria-label="Script">
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={(e) => {
              focusEditorOnClick(e);
              setPlaying((playing) => !playing);
            }}
            disabled={done}
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={(e) => {
              focusEditorOnClick(e);
              setPlaying(false);
              runNextStep();
            }}
            disabled={done}
          >
            Step
          </button>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={(e) => {
              focusEditorOnClick(e);
              reset();
            }}
            disabled={count === 0}
          >
            Reset
          </button>
          <span aria-live="polite">
            {done
              ? `Done: ${QUADRATIC_STEPS.length} steps`
              : `Step ${count} of ${QUADRATIC_STEPS.length}`}
          </span>
        </div>

        <p data-testid="last-call" style={styles.current}>
          Ran:{' '}
          {lastStep ? (
            <>
              <code style={styles.code}>{lastStep.code}</code>{' '}
              <span style={styles.note}>{lastStep.note}</span>
            </>
          ) : (
            'nothing yet.'
          )}
        </p>
        <p>
          Next:{' '}
          {nextStep ? (
            <>
              <code style={styles.code}>{nextStep.code}</code>{' '}
              <span style={styles.note}>{nextStep.note}</span>
            </>
          ) : (
            'nothing, the formula is done.'
          )}
        </p>
        <p>
          <code style={styles.code}>Tex.print</code>:{' '}
          <output data-testid="tex" style={styles.code}>
            {tex}
          </output>
        </p>
      </div>
    </FontDataContext.Provider>
  );
};

export default EditorApiPage;
