import { Platform } from 'react-native';

/**
 * Whether math is drawn on the CPU into a plain `<canvas>`, rather than into
 * a Skia `Canvas`. It is on the web, where each Skia `Canvas` takes a WebGL
 * context of its own and browsers keep only about 16 of them on a page: past
 * that, the oldest are lost and their canvases stop drawing. Drawn on the CPU,
 * a page can have as much math as it likes. iOS and Android have no such
 * limit, and draw on the GPU.
 *
 * It's a module of its own so that the component tests, which run on
 * react-native-web but mock Skia's `Canvas` to see what's drawn, can turn it
 * off (see `__tests__/vitest-setup.ts`).
 */
export const drawsOnCpu = (): boolean => Platform.OS === 'web';
