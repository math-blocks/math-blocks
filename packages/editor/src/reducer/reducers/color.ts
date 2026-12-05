import * as transforms from '../../char/transforms';
import type { State } from '../types';

import { isPrefix } from '../path-utils';
import { getPathAndRange } from '../selection-utils';

// Sets the color of the selection, or removes it when `color` is null.
export const color = (state: State, color: string | null): State => {
  const { selection } = state;
  const { path, start, end } = getPathAndRange(selection);

  if (end - start > 0) {
    const newRow = transforms.traverseNode(
      state.row,
      {
        exit: (node, nodePath) => {
          if (isPrefix(path, nodePath)) {
            const remainder = nodePath.slice(path.length);
            const head = remainder[0];
            if (head >= start && head < end) {
              if (color === null) {
                const { color: _removed, ...style } = node.style;
                return { ...node, style };
              }
              return {
                ...node,
                style: {
                  ...node.style,
                  color,
                },
              };
            }
          }
          return node;
        },
      },
      [],
    );

    return {
      ...state,
      row: newRow,
    };
  }

  return state;
};
