import * as React from 'react';

import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react-common';

import { MathProviderContext } from './math-provider-context';

// FontDataContext comes from @math-blocks/react-common, which is typed
// against React 18's types; this package uses React 19's.
const FontContext = FontDataContext as unknown as React.Context<FontData>;

/** The props of {@link OverlayPortal}. */
export type OverlayPortalProps = {
  readonly children?: React.ReactNode;
};

/**
 * Draws its children in the overlay of the nearest `MathProvider`, above the
 * app and below the keypad, instead of where it's rendered. Without a
 * `MathProvider`, it draws nothing. Position the children absolutely, in the
 * overlay's coordinates: `OverlayHost.measure` turns a view's box into them.
 *
 * React Native has no `createPortal`, so the children are handed to the
 * provider, which renders them in its own tree, under the provider's context.
 * The portal forwards these contexts from where it's rendered, so the
 * children see the same values there as here:
 *
 * - `FontDataContext`, so math drawn in the overlay, such as a loupe, uses
 *   the font of the nearest font provider, even a nested one.
 *
 * Any other context the children need has to be provided again inside the
 * portal.
 */
export const OverlayPortal = (props: OverlayPortalProps): null => {
  const overlay = React.useContext(MathProviderContext)?.overlay;
  const fontData = React.useContext(FontContext);
  const key = React.useId();

  React.useLayoutEffect(() => {
    overlay?.set(
      key,
      <FontContext.Provider value={fontData}>
        {props.children}
      </FontContext.Provider>,
    );
  }, [overlay, key, fontData, props.children]);

  React.useLayoutEffect(() => {
    return () => overlay?.remove(key);
  }, [overlay, key]);

  return null;
};
