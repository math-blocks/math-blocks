// Some native tests set Platform.OS to 'web' to test what the editor does in
// a browser. They render with React Native's test renderer, which has no
// <canvas> to draw into on the CPU, and they see what's drawn through Skia's
// Canvas, so math is drawn into a Skia Canvas whatever the platform.
// picture-canvas.test.tsx tests drawing on the CPU.
import { jest } from '@jest/globals';

jest.mock('../draws-on-cpu', () => ({ drawsOnCpu: () => false }));
