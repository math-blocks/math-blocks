// Drives a MathEditor from code, through the handle its ref gives, to build
// the quadratic formula step by step. It shows each call as it runs, so it
// doubles as documentation for MathEditorHandle.
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';

import * as Editor from '@math-blocks/editor';
import { FontDataContext, MathEditor } from '@math-blocks/react';
import type { MathEditorHandle } from '@math-blocks/react';
import { print } from '@math-blocks/tex';

import { FONTS, useFont } from '../shared/fonts';

import DemoPage, { DemoContent } from '../components/demo-page';
import pageStyles from '../components/demo-page.module.css';

import classes from './editor-api-page.module.css';
import { QUADRATIC_STEPS } from './quadratic-script';
import type { Step } from './quadratic-script';

// How long each step shows while playing.
const STEP_MS = 600;

// Buttons that run steps keep focus where it is when clicked, so the editor
// stays focused and keeps showing its cursor. MathEditor only draws its cursor
// while it has focus.
// TODO(#900): drop this once MathEditor can show its cursor without focus.
const keepFocus = (e: React.MouseEvent): void => e.preventDefault();

// Whether the script starts playing when the page opens. It doesn't when the
// reader asks for reduced motion, or when the URL has `?autoplay=0`, which
// the e2e tests use to start from the first step.
const useAutoplay = (): boolean => {
  const [searchParams] = useSearchParams();
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return searchParams.get('autoplay') !== '0' && !reducedMotion;
};

const EditorApiPage: React.FunctionComponent = () => {
  const fontData = useFont(FONTS[0].folder);
  const editorRef = React.useRef<MathEditorHandle>(null);
  // A new row resets the editor, including its undo history.
  const [row, setRow] = React.useState(() => Editor.builders.row([]));
  // How many steps have run, and Tex.print of the math after the last one.
  const [count, setCount] = React.useState(0);
  const [tex, setTex] = React.useState('');
  const autoplay = useAutoplay();
  const [playing, setPlaying] = React.useState(autoplay);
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

  // The editor is drawn once the font has loaded. Until then, there's nothing
  // for the script to run on.
  const ready = fontData !== null;

  // While playing, run a step every STEP_MS until the script is done.
  React.useEffect(() => {
    if (!playing || !ready) {
      return;
    }
    if (done) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(runNextStep, STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, ready, done, count, runNextStep]);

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
      <DemoPage title="Driving the editor from code" route="/editor-api">
        <DemoContent
          heading="Build the quadratic formula from code"
          lede={
            <>
              This page builds the quadratic formula by calling methods on the{' '}
              <code>MathEditorHandle</code> that <code>MathEditor</code> gives
              its <code>ref</code>. No key events are faked. The editor is{' '}
              <code>readonly</code>, so only the script changes it. It plays
              when the page opens: pause it, or step through it one call at a
              time.
            </>
          }
        >
          <pre className={`${pageStyles.card} ${classes.snippet}`}>
            {`const editor = useRef<MathEditorHandle>(null);
<MathEditor ref={editor} math={row} readonly />;
editor.current.insert('x');`}
          </pre>

          <section className={pageStyles.panel}>
            <MathEditor
              ref={editorRef}
              math={row}
              readonly
              fontSize={64}
              className={classes.editor}
            />

            <div
              className={classes.controls}
              role="toolbar"
              aria-label="Script"
            >
              <button
                type="button"
                className={pageStyles.primary}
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
                className={pageStyles.secondary}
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
                className={pageStyles.secondary}
                onMouseDown={keepFocus}
                onClick={(e) => {
                  focusEditorOnClick(e);
                  reset();
                }}
                disabled={count === 0}
              >
                Reset
              </button>
              <span aria-live="polite" className={classes.count}>
                {done
                  ? `Done: ${QUADRATIC_STEPS.length} steps`
                  : `Step ${count} of ${QUADRATIC_STEPS.length}`}
              </span>
            </div>

            <dl className={classes.calls}>
              <dt>Ran</dt>
              <dd data-testid="last-call" className={classes.current}>
                {lastStep ? (
                  <>
                    <code>{lastStep.code}</code>{' '}
                    <span className={classes.note}>{lastStep.note}</span>
                  </>
                ) : (
                  'nothing yet.'
                )}
              </dd>
              <dt>Next</dt>
              <dd>
                {nextStep ? (
                  <>
                    <code>{nextStep.code}</code>{' '}
                    <span className={classes.note}>{nextStep.note}</span>
                  </>
                ) : (
                  'nothing, the formula is done.'
                )}
              </dd>
              <dt>
                <code>Tex.print</code>
              </dt>
              <dd>
                <output data-testid="tex">{tex}</output>
              </dd>
            </dl>
          </section>
        </DemoContent>
      </DemoPage>
    </FontDataContext.Provider>
  );
};

export default EditorApiPage;
