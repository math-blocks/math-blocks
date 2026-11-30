// Hand-written glue for the raw `extern "C"` exports of either crate.
// This is the whole JS cost of the raw-ABI variant (see the report).
const OPS = ['M', 'L', 'Q', 'C', 'Z'];
const ARITY = [2, 2, 4, 6, 0];

export const instantiate = async (source) => {
  const { instance } =
    source instanceof WebAssembly.Module
      ? { instance: await WebAssembly.instantiate(source, {}) }
      : await WebAssembly.instantiate(source, {});
  return instance.exports;
};

export class WasmFont {
  constructor(ex, bytes) {
    this.ex = ex;
    const src = new Uint8Array(bytes);
    const ptr = ex.mb_alloc(src.length);
    new Uint8Array(ex.memory.buffer, ptr, src.length).set(src);
    this.h = ex.font_parse(ptr, src.length);
    if (!this.h) throw new Error('font failed to parse');
    // Scratch space for out-params (8-byte aligned).
    this.tmp = ex.mb_alloc(96);
  }
  glyphIndex(cp) {
    return this.ex.font_glyph_index(this.h, cp);
  }
  advance(gid) {
    return this.ex.font_advance(this.h, gid);
  }
  // Returns the path as Command objects, the shape @math-blocks/opentype uses.
  path(gid) {
    const { ex } = this;
    const n = ex.font_outline.length === 3 ? ex.font_outline(this.h, gid, this.tmp) : ex.font_outline(this.h, gid);
    const f = new Float32Array(ex.memory.buffer, ex.font_path_ptr(this.h), n);
    const out = [];
    for (let i = 0; i < n; ) {
      const op = f[i++];
      const t = OPS[op];
      const a = ARITY[op];
      if (a === 0) out.push({ type: t });
      else if (a === 2) out.push({ type: t, x: f[i], y: f[i + 1] });
      else if (a === 4) out.push({ type: t, x1: f[i], y1: f[i + 1], x: f[i + 2], y: f[i + 3] });
      else out.push({ type: t, x1: f[i], y1: f[i + 1], x2: f[i + 2], y2: f[i + 3], x: f[i + 4], y: f[i + 5] });
      i += a;
    }
    return out;
  }
  // Path as an SVG `d` string, skipping the object allocation entirely.
  svg(gid) {
    const { ex } = this;
    const n = ex.font_outline.length === 3 ? ex.font_outline(this.h, gid, this.tmp) : ex.font_outline(this.h, gid);
    const f = new Float32Array(ex.memory.buffer, ex.font_path_ptr(this.h), n);
    let d = '';
    for (let i = 0; i < n; ) {
      const op = f[i++];
      d += OPS[op];
      for (let k = 0; k < ARITY[op]; k++) d += (k ? ' ' : '') + f[i++];
    }
    return d;
  }
  mathConstants() {
    const { ex } = this;
    const n = ex.math_constants(this.h, this.tmp);
    return Array.from(new Int32Array(ex.memory.buffer, this.tmp, n));
  }
}
