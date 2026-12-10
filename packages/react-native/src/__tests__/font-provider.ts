import type * as React from 'react';

import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react-common';

/**
 * `FontDataContext.Provider`, typed for React 19. In this repository,
 * react-common's types use React 18's, from its own project, so its Provider
 * can't take React 19 children. An app that installs the packages has one
 * React, so this is only needed here.
 */
export const FontProvider = FontDataContext.Provider as unknown as React.FC<{
  readonly value: FontData;
  readonly children: React.ReactNode;
}>;
