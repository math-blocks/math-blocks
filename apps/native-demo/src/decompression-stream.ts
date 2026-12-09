import { unzlibSync } from 'fflate';

// Hermes, the JavaScript engine of React Native, has no DecompressionStream,
// which @math-blocks/opentype uses to inflate the tables of a WOFF font. This
// installs a stand-in that inflates with fflate, in JavaScript, when there's
// no DecompressionStream. Browsers keep their own.
//
// It covers only what woff.ts uses: 'deflate' (zlib) data, written in chunks
// through `writable.getWriter()`, then read back through
// `readable.getReader()`. Everything is inflated at once, when the writer is
// closed. A real ReadableStream and WritableStream aren't needed.

type ReadResult =
  | { done: true; value?: undefined }
  | { done: false; value: Uint8Array };

class InflateStream {
  private readonly input: Uint8Array[] = [];
  private output: Uint8Array | null = null;
  private error: Error | null = null;
  private closed = false;
  private waiting: (() => void)[] = [];

  constructor(format: string) {
    if (format !== 'deflate') {
      throw new TypeError(`Unsupported compression format: ${format}`);
    }
  }

  private settle(): void {
    this.closed = true;
    const waiting = this.waiting;
    this.waiting = [];
    waiting.forEach((resolve) => resolve());
  }

  readonly writable = {
    getWriter: () => ({
      write: (chunk: Uint8Array): Promise<void> => {
        this.input.push(chunk);
        return Promise.resolve();
      },
      close: (): Promise<void> => {
        const length = this.input.reduce((sum, c) => sum + c.byteLength, 0);
        const data = new Uint8Array(length);
        let offset = 0;
        for (const chunk of this.input) {
          data.set(chunk, offset);
          offset += chunk.byteLength;
        }
        try {
          this.output = unzlibSync(data);
        } catch (error) {
          this.error =
            error instanceof Error ? error : new Error(String(error));
        }
        this.settle();
        return Promise.resolve();
      },
    }),
  };

  readonly readable = {
    getReader: () => ({
      read: async (): Promise<ReadResult> => {
        if (!this.closed) {
          await new Promise<void>((resolve) => this.waiting.push(resolve));
        }
        if (this.error !== null) {
          throw this.error;
        }
        const value = this.output;
        this.output = null;
        return value ? { done: false, value } : { done: true };
      },
    }),
  };
}

export const installDecompressionStream = (): void => {
  if (typeof globalThis.DecompressionStream === 'undefined') {
    Object.defineProperty(globalThis, 'DecompressionStream', {
      value: InflateStream,
      configurable: true,
      writable: true,
    });
  }
};
