// MathEditors that are narrower than their math, as in a step of a multi-step
// equation in Show Your Work. See
// https://github.com/math-blocks/math-blocks/issues/904. The e2e tests in
// e2e/scroll.spec.ts use this page.
import * as React from 'react';

import { FontDataContext, MathEditor } from '@math-blocks/react';
import type { CursorRect } from '@math-blocks/react';
import * as Tex from '@math-blocks/tex';
import * as Editor from '@math-blocks/editor';

import { useFont } from '../shared/fonts';

const LONG = '3(x+4)−2(x−5)=\\frac{1}{2}(4x+6)+7x−11';
const OTHER = '2x+5=10+3y+7z+8w+4v−6u+9t';

const WIDTH = 240;

const label: React.CSSProperties = { fontFamily: 'sans-serif', margin: 0 };

const section: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  marginBottom: 32,
};

// The editor shares a row with buttons, which it mustn't draw over.
const row: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
};

// A row of a fixed width, for the overflow: 'visible' example.
const fixedRow: React.CSSProperties = { ...row, width: WIDTH };

const NarrowEditorPage: React.FunctionComponent = () => {
  const fontData = useFont('stix-two-math');
  const initial = React.useMemo(() => Tex.parse(LONG), []);
  const [math, setMath] = React.useState<Editor.types.CharRow>(initial);

  // An app-owned scroll box for the overflow: 'visible' editor, scrolled to
  // the cursor with onCursorMove.
  const appScroller = React.useRef<HTMLDivElement>(null);
  const handleCursorMove = React.useCallback((rect: CursorRect) => {
    const box = appScroller.current;
    if (!box) {
      return;
    }
    const bounds = box.getBoundingClientRect();
    const margin = 32;
    if (rect.left - margin < bounds.left) {
      box.scrollLeft -= bounds.left - (rect.left - margin);
    } else if (rect.right + margin > bounds.right) {
      box.scrollLeft += rect.right + margin - bounds.right;
    }
  }, []);

  if (!fontData) {
    return null;
  }

  return (
    <FontDataContext.Provider value={fontData}>
      <h1 style={{ fontFamily: 'sans-serif' }}>Narrow editors</h1>

      <section style={section} data-testid="scroll">
        <p style={label}>
          overflow: &apos;scroll&apos; (the default), with max-width: {WIDTH}px:
          the editor grows with its math up to its max-width, then the math
          scrolls inside it, keeping the cursor in view.
        </p>
        <div style={row}>
          <MathEditor
            row={math}
            readonly={false}
            fontSize={48}
            style={{ maxWidth: WIDTH }}
          />
          <button type="button" onClick={() => setMath(Tex.parse(OTHER))}>
            New
          </button>
          <button type="button" onClick={() => setMath(Tex.parse(LONG))}>
            Reset
          </button>
        </div>
      </section>

      <section style={section} data-testid="visible">
        <p style={label}>
          overflow: &apos;visible&apos;: the editor grows to fit its math, past
          its {WIDTH}px container (outlined).
        </p>
        <div style={{ ...fixedRow, outline: '1px dashed gray' }}>
          <MathEditor
            row={initial}
            readonly={false}
            fontSize={48}
            overflow="visible"
          />
        </div>
      </section>

      <section style={section} data-testid="app-scroll">
        <p style={label}>
          overflow: &apos;visible&apos; in the app&apos;s own scroll box, which
          scrolls to the cursor with onCursorMove.
        </p>
        <div
          ref={appScroller}
          style={{ width: WIDTH, overflowX: 'auto', lineHeight: 0 }}
        >
          <MathEditor
            row={initial}
            readonly={false}
            fontSize={48}
            overflow="visible"
            onCursorMove={handleCursorMove}
          />
        </div>
      </section>
    </FontDataContext.Provider>
  );
};

export default NarrowEditorPage;
