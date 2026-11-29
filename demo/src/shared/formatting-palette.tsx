import * as React from 'react';

import type { MathEditorHandle } from '@math-blocks/react';

type Props = {
  // The editor to format: the ref passed to its MathEditor.
  readonly editor: React.RefObject<MathEditorHandle | null>;
};

// Colors, cancels and uncancels the selection in `editor`, through its handle.
// TODO: determine the color based on the current selection
const FormattingPalette: React.FC<Props> = ({ editor }) => {
  return (
    <div>
      <input
        type="color"
        onChange={(e) =>
          editor.current?.apply({ type: 'Color', color: e.target.value })
        }
        onMouseDown={(e) => e.preventDefault()}
      />
      <button
        onClick={() => editor.current?.apply({ type: 'Cancel' })}
        onMouseDown={(e) => e.preventDefault()}
      >
        Cancel
      </button>
      <button
        onClick={() => editor.current?.apply({ type: 'Uncancel' })}
        onMouseDown={(e) => e.preventDefault()}
      >
        Uncancel
      </button>
    </div>
  );
};

export default FormattingPalette;
