import * as React from 'react';

import { MathProviderContext } from './math-provider-context';

/** The props of {@link OverlayPortal}. */
export type OverlayPortalProps = {
  readonly children?: React.ReactNode;
};

/**
 * Draws its children in the overlay of the nearest `MathProvider`, above the
 * app and the keypad, instead of where it's rendered. Without a
 * `MathProvider`, it draws nothing. Position the children absolutely, in the
 * overlay's coordinates: `OverlayHost.measure` turns a view's box into them.
 *
 * React Native has no `createPortal`, so the children are handed to the
 * provider, which renders them in its own tree. They get the provider's
 * context, not the context where the portal is.
 */
export const OverlayPortal = (props: OverlayPortalProps): null => {
  const overlay = React.useContext(MathProviderContext)?.overlay;
  const key = React.useId();

  React.useLayoutEffect(() => {
    overlay?.set(key, props.children);
  }, [overlay, key, props.children]);

  React.useLayoutEffect(() => {
    return () => overlay?.remove(key);
  }, [overlay, key]);

  return null;
};
