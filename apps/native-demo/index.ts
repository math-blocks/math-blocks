// Before anything that draws with Skia.
import './src/skia-reload-fix';

import { registerRootComponent } from 'expo';

import { Root } from './src/root';

registerRootComponent(Root);
