// Helpers for tests that build font tables byte by byte.

/** Builds big-endian binary data, so tests can write tables by hand. */
export class Writer {
  private readonly bytes: number[] = [];

  get length(): number {
    return this.bytes.length;
  }
  u8(value: number): this {
    this.bytes.push(value & 0xff);
    return this;
  }
  u16(value: number): this {
    return this.u8(value >> 8).u8(value);
  }
  i16(value: number): this {
    return this.u16(value & 0xffff);
  }
  u32(value: number): this {
    return this.u16(Math.floor(value / 0x10000)).u16(value & 0xffff);
  }
  fixed(value: number): this {
    return this.u32(Math.round(value * 65536) >>> 0);
  }
  f2dot14(value: number): this {
    return this.i16(Math.round(value * 16384));
  }
  tag(value: string): this {
    for (const char of value) {
      this.u8(char.charCodeAt(0));
    }
    return this;
  }
  bytesFrom(other: Writer): this {
    this.bytes.push(...other.bytes);
    return this;
  }
  buffer(): ArrayBuffer {
    return new Uint8Array(this.bytes).buffer;
  }
  view(): DataView {
    return new DataView(this.buffer());
  }
}

export const fromHex = (hex: string): ArrayBuffer =>
  new Uint8Array(hex.match(/../g)?.map((byte) => parseInt(byte, 16)) ?? [])
    .buffer;
