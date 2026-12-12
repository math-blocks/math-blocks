import { makeFrameThrottle } from '../frame-throttle';

describe('makeFrameThrottle', () => {
  let frames: Map<number, () => void>;
  let nextId: number;

  // Runs the frame callbacks waiting now.
  const endFrame = (): void => {
    const waiting = [...frames.values()];
    frames.clear();
    for (const callback of waiting) {
      callback();
    }
  };

  beforeEach(() => {
    frames = new Map();
    nextId = 1;
    vi.stubGlobal('requestAnimationFrame', (callback: () => void): number => {
      const id = nextId++;
      frames.set(id, callback);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
      frames.delete(id);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('runs the first call at once, and the last of the rest when the frame ends', () => {
    const fn = vi.fn();
    const throttle = makeFrameThrottle(fn);
    throttle.run(1);
    throttle.run(2);
    throttle.run(3);
    expect(fn.mock.calls).toEqual([[1]]);
    endFrame();
    expect(fn.mock.calls).toEqual([[1], [3]]);
    // That call started a frame of its own, which has nothing waiting.
    endFrame();
    expect(fn.mock.calls).toEqual([[1], [3]]);
    // With no call in the last frame, the next runs at once.
    endFrame();
    throttle.run(4);
    expect(fn.mock.calls).toEqual([[1], [3], [4]]);
  });

  test('flush runs the waiting call now, and cancel drops it', () => {
    const fn = vi.fn();
    const throttle = makeFrameThrottle(fn);
    throttle.run(1);
    throttle.run(2);
    throttle.flush();
    expect(fn.mock.calls).toEqual([[1], [2]]);
    throttle.flush();
    expect(fn.mock.calls).toEqual([[1], [2]]);
    // The frame was stopped, so the next call runs at once.
    throttle.run(3);
    throttle.run(4);
    throttle.cancel();
    endFrame();
    expect(fn.mock.calls).toEqual([[1], [2], [3]]);
  });
});
