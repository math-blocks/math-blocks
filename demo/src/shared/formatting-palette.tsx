import * as React from 'react';

import { getFocusedEditor } from '@math-blocks/react';

// Colors, cancels and uncancels the selection in whichever editor has focus.
// Each control keeps focus in the editor on mousedown.
// TODO: determine the color based on the current selection
const FormattingPalette: React.FC = () => {
  return (
    <div>
      <input
        type="color"
        onChange={(e) =>
          getFocusedEditor()?.apply({ type: 'Color', color: e.target.value })
        }
        onMouseDown={(e) => e.preventDefault()}
      />
      <button
        onClick={() => getFocusedEditor()?.apply({ type: 'Cancel' })}
        onMouseDown={(e) => e.preventDefault()}
      >
        Cancel
      </button>
      <button
        onClick={() => getFocusedEditor()?.apply({ type: 'Uncancel' })}
        onMouseDown={(e) => e.preventDefault()}
      >
        Uncancel
      </button>
    </div>
  );
};

export default FormattingPalette;
