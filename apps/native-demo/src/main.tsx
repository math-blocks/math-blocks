import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import wasmUrl from 'canvaskit-wasm/bin/full/canvaskit.wasm?url';

// Skia's components need CanvasKit, which is WebAssembly, so it's loaded
// before the app's modules that use Skia are imported. On iOS and Android
// Skia is a native module and this step isn't needed.
const main = async (): Promise<void> => {
  await LoadSkiaWeb({ locateFile: () => wasmUrl });
  const { App } = await import('./app');
  const root = document.getElementById('root');
  if (root) {
    createRoot(root).render(<App />);
  }
};

void main();
