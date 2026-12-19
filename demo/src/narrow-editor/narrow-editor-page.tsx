// MathEditors that are narrower than their math, as in a step of a multi-step
// equation in Show Your Work. See
// https://github.com/math-blocks/math-blocks/issues/904. The e2e tests in
// e2e/scroll.spec.ts use this page.
import * as React from 'react';

import { FontDataContext, MathEditor } from '@math-blocks/react';
import * as Tex from '@math-blocks/tex';
import * as Editor from '@math-blocks/editor';

import { useFont } from '../shared/fonts';

const LONG = '3(x+4)−2(x−5)=\\frac{1}{2}(4x+6)+7x−11';
const OTHER = '2x+5=10+3y+7z+8w+4v−6u+9t';
// Short enough to fit in the second editor's container, so that it has room
// to grow as you type.
const SHORT = '2x+5=10';

// The first editor's max-width.
const MAX_WIDTH = 480;

// The width of the second editor's container.
const CONTAINER_WIDTH = 600;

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

const NarrowEditorPage: React.FunctionComponent = () => {
  const fontData = useFont('stix-two-math');
  const initial = React.useMemo(() => Tex.parse(LONG), []);
  const short = React.useMemo(() => Tex.parse(SHORT), []);
  const [math, setMath] = React.useState<Editor.types.CharRow>(initial);

  if (!fontData) {
    return null;
  }

  return (
    <FontDataContext.Provider value={fontData}>
      <h1 style={{ fontFamily: 'sans-serif' }}>Narrow editors</h1>

      <section style={section} data-testid="scroll">
        <p style={label}>
          With max-width: {MAX_WIDTH}px: the editor grows with its math up to
          its max-width, then the math scrolls inside it, keeping the cursor in
          view.
        </p>
        <div style={row}>
          <MathEditor
            math={math}
            readonly={false}
            fontSize={48}
            style={{ maxWidth: MAX_WIDTH }}
          />
          <button type="button" onClick={() => setMath(Tex.parse(OTHER))}>
            New
          </button>
          <button type="button" onClick={() => setMath(Tex.parse(LONG))}>
            Reset
          </button>
        </div>
      </section>

      <section style={section} data-testid="grow">
        <p style={label}>
          With no max-width: the editor grows to fit its math. If its math gets
          wider than the editor&apos;s container ({CONTAINER_WIDTH}px,
          outlined), the editor stops at the container&apos;s width and the math
          scrolls inside it.
        </p>
        <div
          style={{
            width: CONTAINER_WIDTH,
            // On a phone the container is as wide as the page.
            maxWidth: '100%',
            outline: '1px dashed gray',
          }}
          data-testid="grow-container"
        >
          <MathEditor math={short} readonly={false} fontSize={48} />
        </div>
      </section>
    </FontDataContext.Provider>
  );
};

export default NarrowEditorPage;
