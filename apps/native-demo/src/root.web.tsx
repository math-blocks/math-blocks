import * as React from 'react';
import { Text } from 'react-native';
import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

// On the web, Skia draws with CanvasKit, which is WebAssembly. WithSkiaWeb
// loads it, then imports the app, so that no module that uses Skia runs
// before CanvasKit is ready. `setup-skia-web` (run by `postinstall`) copies
// canvaskit.wasm into public/, which Expo serves at the site's root.
export const Root = (): React.ReactElement => (
  <WithSkiaWeb
    opts={{ locateFile: (file: string) => `/${file}` }}
    getComponent={async () => {
      const { App } = await import('./app');
      return { default: App as React.ComponentType<object> };
    }}
    fallback={<Text>Loading Skia…</Text>}
  />
);
