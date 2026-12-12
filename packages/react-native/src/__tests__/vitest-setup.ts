import { vi } from 'vitest';

// The component tests run on react-native-web, where math is drawn on the
// CPU into a plain <canvas>. jsdom can't draw on one, and the tests see what's
// drawn through the Skia mock's Canvas, so they draw into a Skia Canvas, as
// iOS and Android do. picture-canvas.test.tsx tests drawing on the CPU.
vi.mock('../draws-on-cpu', () => ({ drawsOnCpu: () => false }));
