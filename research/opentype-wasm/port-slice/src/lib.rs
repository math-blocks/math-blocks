//! A hand port of one slice of `@math-blocks/opentype` to `no_std` Rust:
//! the sfnt table directory, `cmap` (formats 4, 12 and 13), `hhea`/`hmtx`
//! advances, and CFF (INDEXes, top and private DICTs, charset/glyph names
//! and the Type 2 charstring interpreter with subroutines and flex).
//!
//! It follows `packages/opentype/src/tables/{cmap,cff}.ts` closely enough to
//! compare sizes, not to replace them. Exports use the same raw C ABI as the
//! `ttf-parser` proxy, so the two can share the JS wrapper in `js/`.
#![no_std]

extern crate alloc;

mod std_strings;

use alloc::boxed::Box;
use alloc::vec::Vec;

// ---------------------------------------------------------------------------
// Allocator variants and panic handler (same as the proxy crate)
// ---------------------------------------------------------------------------

#[cfg(feature = "talc")]
#[global_allocator]
static ALLOC: talc::TalckWasm = unsafe { talc::TalckWasm::new_global() };

#[cfg(feature = "bump")]
mod bump {
    use core::alloc::{GlobalAlloc, Layout};
    use core::cell::UnsafeCell;

    pub struct Bump(UnsafeCell<usize>);
    unsafe impl Sync for Bump {}

    unsafe impl GlobalAlloc for Bump {
        unsafe fn alloc(&self, l: Layout) -> *mut u8 {
            let next = &mut *self.0.get();
            if *next == 0 {
                *next = core::arch::wasm32::memory_size(0) * 65536;
            }
            let start = (*next + l.align() - 1) & !(l.align() - 1);
            let end = start + l.size();
            let have = core::arch::wasm32::memory_size(0) * 65536;
            if end > have {
                let pages = (end - have + 65535) / 65536;
                if core::arch::wasm32::memory_grow(0, pages) == usize::MAX {
                    return core::ptr::null_mut();
                }
            }
            *next = end;
            start as *mut u8
        }
        unsafe fn dealloc(&self, _: *mut u8, _: Layout) {}
    }

    #[global_allocator]
    static ALLOC: Bump = Bump(UnsafeCell::new(0));
}

#[cfg(not(any(feature = "talc", feature = "bump")))]
#[global_allocator]
static ALLOC: dlmalloc::GlobalDlmalloc = dlmalloc::GlobalDlmalloc;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub extern "C" fn mb_alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len);
    let p = v.as_mut_ptr();
    core::mem::forget(v);
    p
}

// ---------------------------------------------------------------------------
// Big-endian reads. Out-of-range reads return None, which callers turn into
// "no glyph" or a failed parse, like the JS code's thrown errors.
// ---------------------------------------------------------------------------

#[inline]
fn u8_at(d: &[u8], o: usize) -> Option<u8> {
    d.get(o).copied()
}
#[inline]
fn u16_at(d: &[u8], o: usize) -> Option<u16> {
    Some(u16::from_be_bytes(d.get(o..o + 2)?.try_into().ok()?))
}
#[inline]
fn i16_at(d: &[u8], o: usize) -> Option<i16> {
    u16_at(d, o).map(|v| v as i16)
}
#[inline]
fn u32_at(d: &[u8], o: usize) -> Option<u32> {
    Some(u32::from_be_bytes(d.get(o..o + 4)?.try_into().ok()?))
}
fn uoff(d: &[u8], o: usize, size: u8) -> Option<u32> {
    let mut v = 0u32;
    for k in 0..size as usize {
        v = (v << 8) | u8_at(d, o + k)? as u32;
    }
    Some(v)
}

// ---------------------------------------------------------------------------
// sfnt table directory
// ---------------------------------------------------------------------------

fn find_table<'a>(font: &'a [u8], tag: &[u8; 4]) -> Option<&'a [u8]> {
    let num_tables = u16_at(font, 4)? as usize;
    for i in 0..num_tables {
        let rec = 12 + i * 16;
        if font.get(rec..rec + 4)? == tag {
            let off = u32_at(font, rec + 8)? as usize;
            let len = u32_at(font, rec + 12)? as usize;
            return font.get(off..off + len);
        }
    }
    None
}

// ---------------------------------------------------------------------------
// cmap: formats 4, 12 and 13, preferring the same encoding records as
// cmap.ts (Unicode full repertoire before BMP).
// ---------------------------------------------------------------------------

const PREFERRED_RECORDS: [(u16, u16); 6] = [(3, 10), (0, 6), (0, 4), (3, 1), (0, 3), (0, 2)];

fn pick_subtable(cmap: &[u8]) -> Option<usize> {
    let n = u16_at(cmap, 2)? as usize;
    for (pid, eid) in PREFERRED_RECORDS {
        for i in 0..n {
            let r = 4 + i * 8;
            if u16_at(cmap, r)? == pid && u16_at(cmap, r + 2)? == eid {
                let off = u32_at(cmap, r + 4)? as usize;
                if matches!(u16_at(cmap, off)?, 4 | 12 | 13) {
                    return Some(off);
                }
            }
        }
    }
    None
}

fn cmap_lookup(cmap: &[u8], sub: usize, cp: u32) -> Option<u16> {
    let s = cmap.get(sub..)?;
    match u16_at(s, 0)? {
        4 => {
            if cp > 0xffff {
                return None;
            }
            let seg_x2 = u16_at(s, 6)? as usize;
            let ends = 14;
            let starts = ends + seg_x2 + 2;
            let deltas = starts + seg_x2;
            let ranges = deltas + seg_x2;
            // Binary search on endCode.
            let (mut lo, mut hi) = (0usize, seg_x2 / 2);
            while lo < hi {
                let mid = (lo + hi) / 2;
                if (u16_at(s, ends + mid * 2)? as u32) < cp {
                    lo = mid + 1;
                } else {
                    hi = mid;
                }
            }
            let seg = lo;
            let start = u16_at(s, starts + seg * 2)? as u32;
            if seg >= seg_x2 / 2 || cp < start {
                return None;
            }
            let delta = u16_at(s, deltas + seg * 2)?;
            let ro = u16_at(s, ranges + seg * 2)? as usize;
            if ro == 0 {
                return Some((cp as u16).wrapping_add(delta));
            }
            let at = ranges + seg * 2 + ro + (cp - start) as usize * 2;
            let g = u16_at(s, at)?;
            if g == 0 {
                None
            } else {
                Some(g.wrapping_add(delta))
            }
        }
        fmt @ (12 | 13) => {
            let n = u32_at(s, 12)? as usize;
            let (mut lo, mut hi) = (0usize, n);
            while lo < hi {
                let mid = (lo + hi) / 2;
                let g = 16 + mid * 12;
                let (first, last) = (u32_at(s, g)?, u32_at(s, g + 4)?);
                if cp < first {
                    hi = mid;
                } else if cp > last {
                    lo = mid + 1;
                } else {
                    let base = u32_at(s, g + 8)?;
                    let gid = if fmt == 12 { base + (cp - first) } else { base };
                    return u16::try_from(gid).ok();
                }
            }
            None
        }
        _ => None,
    }
}

// ---------------------------------------------------------------------------
// CFF
// ---------------------------------------------------------------------------

/// A CFF INDEX: `count` objects whose bytes are `data[offsets[i]-1 .. offsets[i+1]-1]`.
#[derive(Clone, Copy, Default)]
struct Index<'a> {
    count: usize,
    off_size: u8,
    offsets: &'a [u8],
    data: &'a [u8],
}

impl<'a> Index<'a> {
    /// Parses the INDEX at `o` and returns it with its total size.
    fn parse(cff: &'a [u8], o: usize) -> Option<(Self, usize)> {
        let count = u16_at(cff, o)? as usize;
        if count == 0 {
            return Some((Self::default(), 2));
        }
        let off_size = u8_at(cff, o + 2)?;
        let offs_start = o + 3;
        let offs_len = (count + 1) * off_size as usize;
        let offsets = cff.get(offs_start..offs_start + offs_len)?;
        let last = uoff(offsets, count * off_size as usize, off_size)? as usize;
        let data_start = offs_start + offs_len;
        let data = cff.get(data_start..data_start + last - 1)?;
        Some((
            Self {
                count,
                off_size,
                offsets,
                data,
            },
            3 + offs_len + last - 1,
        ))
    }

    fn get(&self, i: usize) -> Option<&'a [u8]> {
        if i >= self.count {
            return None;
        }
        let os = self.off_size;
        let a = uoff(self.offsets, i * os as usize, os)? as usize;
        let b = uoff(self.offsets, (i + 1) * os as usize, os)? as usize;
        self.data.get(a.checked_sub(1)?..b.checked_sub(1)?)
    }

    fn bias(&self) -> i32 {
        if self.count < 1240 {
            107
        } else if self.count < 33900 {
            1131
        } else {
            32768
        }
    }

    fn subr(&self, n: i32) -> Option<&'a [u8]> {
        let i = n + self.bias();
        if i < 0 {
            None
        } else {
            self.get(i as usize)
        }
    }
}

/// The top/private DICT values the outline code needs. cff.ts keeps the
/// whole TopDict; the extra string fields only cost a few bytes each here.
#[derive(Default)]
struct Dict {
    charset: usize,
    charstrings: usize,
    private: (usize, usize),
    subrs: usize,
    default_width_x: f64,
    nominal_width_x: f64,
    italic_angle: f64,
    font_bbox: [f64; 4],
    font_matrix: [f64; 6],
    full_name_sid: u16,
    family_name_sid: u16,
}

/// Parses a CFF real-number operand (nibble-encoded, CFF spec table 5).
///
/// cff.ts builds a string and calls `parseFloat`, which costs nothing in
/// JS. In Rust, `str::parse::<f64>` pulls in ~14 KB (dec2flt and its
/// power-of-five tables), so by default we accumulate the digits ourselves.
fn parse_real(d: &[u8], i: &mut usize) -> Option<f64> {
    #[cfg(feature = "corefloat")]
    {
        let mut buf = [0u8; 64];
        let mut n = 0;
        let lookup = b"0123456789.EE?-";
        'outer: loop {
            let b = u8_at(d, *i)?;
            *i += 1;
            for nib in [b >> 4, b & 15] {
                match nib {
                    15 => break 'outer,
                    13 => return None,
                    12 => {
                        buf.get_mut(n..n + 2)?.copy_from_slice(b"E-");
                        n += 2;
                    }
                    _ => {
                        *buf.get_mut(n)? = lookup[nib as usize];
                        n += 1;
                    }
                }
            }
        }
        core::str::from_utf8(&buf[..n]).ok()?.parse().ok()
    }
    #[cfg(not(feature = "corefloat"))]
    {
        let (mut mant, mut scale, mut exp, mut neg, mut eneg) = (0f64, 0i32, 0i32, false, false);
        let (mut frac, mut in_exp) = (false, false);
        'outer: loop {
            let b = u8_at(d, *i)?;
            *i += 1;
            for nib in [b >> 4, b & 15] {
                match nib {
                    0..=9 if in_exp => exp = exp * 10 + nib as i32,
                    0..=9 => {
                        mant = mant * 10.0 + nib as f64;
                        if frac {
                            scale -= 1;
                        }
                    }
                    10 => frac = true,
                    11 => in_exp = true,
                    12 => {
                        in_exp = true;
                        eneg = true
                    }
                    14 => neg = true,
                    15 => break 'outer,
                    _ => return None,
                }
            }
        }
        let e = scale + if eneg { -exp } else { exp };
        let mut v = mant;
        // powi needs libm in no_std; repeated multiply is exact enough for
        // the handful of digits DICT reals carry.
        let (mut k, f) = (e.unsigned_abs(), if e < 0 { 0.1 } else { 10.0 });
        while k > 0 {
            v *= f;
            k -= 1;
        }
        Some(if neg { -v } else { v })
    }
}

fn parse_dict(d: &[u8], dict: &mut Dict) -> Option<()> {
    let mut stack: [f64; 48] = [0.0; 48];
    let mut sp = 0usize;
    let mut i = 0usize;
    while i < d.len() {
        let b0 = d[i];
        i += 1;
        let op: u16 = match b0 {
            0..=21 => {
                if b0 == 12 {
                    i += 1;
                    0x0c00 | u8_at(d, i - 1)? as u16
                } else {
                    b0 as u16
                }
            }
            28 => {
                let v = i16_at(d, i)? as f64;
                i += 2;
                *stack.get_mut(sp)? = v;
                sp += 1;
                continue;
            }
            29 => {
                let v = u32_at(d, i)? as i32 as f64;
                i += 4;
                *stack.get_mut(sp)? = v;
                sp += 1;
                continue;
            }
            30 => {
                let v = parse_real(d, &mut i)?;
                *stack.get_mut(sp)? = v;
                sp += 1;
                continue;
            }
            32..=246 => {
                *stack.get_mut(sp)? = b0 as f64 - 139.0;
                sp += 1;
                continue;
            }
            247..=250 => {
                let b1 = u8_at(d, i)? as f64;
                i += 1;
                *stack.get_mut(sp)? = (b0 as f64 - 247.0) * 256.0 + b1 + 108.0;
                sp += 1;
                continue;
            }
            251..=254 => {
                let b1 = u8_at(d, i)? as f64;
                i += 1;
                *stack.get_mut(sp)? = -(b0 as f64 - 251.0) * 256.0 - b1 - 108.0;
                sp += 1;
                continue;
            }
            _ => return None,
        };
        let top = |k: usize| stack.get(sp.wrapping_sub(k)).copied().unwrap_or(0.0);
        match op {
            2 => dict.full_name_sid = top(1) as u16,
            3 => dict.family_name_sid = top(1) as u16,
            5 => {
                for k in 0..4 {
                    dict.font_bbox[k] = stack[k];
                }
            }
            15 => dict.charset = top(1) as usize,
            17 => dict.charstrings = top(1) as usize,
            18 => dict.private = (top(2) as usize, top(1) as usize),
            19 => dict.subrs = top(1) as usize,
            20 => dict.default_width_x = top(1),
            21 => dict.nominal_width_x = top(1),
            0x0c02 => dict.italic_angle = top(1),
            0x0c07 => {
                for k in 0..6 {
                    dict.font_matrix[k] = stack[k];
                }
            }
            _ => {}
        }
        sp = 0;
    }
    Some(())
}

struct Cff<'a> {
    strings: Index<'a>,
    gsubrs: Index<'a>,
    subrs: Index<'a>,
    charstrings: Index<'a>,
    charset: &'a [u8],
    dict: Dict,
}

impl<'a> Cff<'a> {
    fn parse(cff: &'a [u8]) -> Option<Self> {
        let mut o = u8_at(cff, 2)? as usize;
        let (_names, n) = Index::parse(cff, o)?;
        o += n;
        let (top, n) = Index::parse(cff, o)?;
        o += n;
        let (strings, n) = Index::parse(cff, o)?;
        o += n;
        let (gsubrs, _) = Index::parse(cff, o)?;

        let mut dict = Dict {
            font_matrix: [0.001, 0.0, 0.0, 0.001, 0.0, 0.0],
            ..Dict::default()
        };
        parse_dict(top.get(0)?, &mut dict)?;
        let mut subrs = Index::default();
        if dict.private.1 != 0 {
            let (size, off) = dict.private;
            parse_dict(cff.get(off..off + size)?, &mut dict)?;
            if dict.subrs != 0 {
                subrs = Index::parse(cff, off + dict.subrs)?.0;
            }
        }
        if dict.charstrings == 0 {
            return None;
        }
        let (charstrings, _) = Index::parse(cff, dict.charstrings)?;
        let charset = cff.get(dict.charset..)?;
        Some(Self {
            strings,
            gsubrs,
            subrs,
            charstrings,
            charset,
            dict,
        })
    }

    /// GID → SID via the charset (formats 0, 1 and 2).
    fn sid(&self, gid: usize) -> Option<u16> {
        if gid == 0 {
            return Some(0);
        }
        let cs = self.charset;
        match u8_at(cs, 0)? {
            0 => u16_at(cs, 1 + (gid - 1) * 2),
            f @ (1 | 2) => {
                let (mut g, mut i) = (1usize, 1usize);
                while g < self.charstrings.count {
                    let first = u16_at(cs, i)? as usize;
                    let n_left = if f == 1 {
                        u8_at(cs, i + 2)? as usize
                    } else {
                        u16_at(cs, i + 2)? as usize
                    };
                    i += if f == 1 { 3 } else { 4 };
                    if gid <= g + n_left {
                        return Some((first + gid - g) as u16);
                    }
                    g += n_left + 1;
                }
                None
            }
            _ => None,
        }
    }

    fn string(&self, sid: u16) -> Option<&'a [u8]> {
        let sid = sid as usize;
        if sid < 391 {
            let ends = &std_strings::STANDARD_STRING_ENDS;
            let start = if sid == 0 { 0 } else { ends[sid - 1] as usize };
            Some(&std_strings::STANDARD_STRINGS.as_bytes()[start..ends[sid] as usize])
        } else {
            self.strings.get(sid - 391)
        }
    }
}

// ---------------------------------------------------------------------------
// Type 2 charstring interpreter (port of parseCharstring in cff.ts)
// ---------------------------------------------------------------------------

struct Interp<'a, 'b> {
    cff: &'b Cff<'a>,
    path: &'b mut Vec<f32>,
    stack: [f32; 48],
    sp: usize,
    x: f32,
    y: f32,
    width: f32,
    has_width: bool,
    n_stems: usize,
    open: bool,
    depth: u8,
    done: bool,
}

impl Interp<'_, '_> {
    fn push(&mut self, v: f32) -> Option<()> {
        *self.stack.get_mut(self.sp)? = v;
        self.sp += 1;
        Some(())
    }
    fn arg(&self, k: usize) -> f32 {
        self.stack[k]
    }
    /// The first stack-clearing operator may carry the advance width as an
    /// extra first operand. `odd` says whether an odd operand count means
    /// it's there (true for rmoveto, stems and endchar; false for
    /// hmoveto/vmoveto, which take one argument).
    fn take_width(&mut self, odd: bool) {
        if !self.has_width && (self.sp % 2 == 1) == odd {
            self.width = self.stack[0] + self.cff.dict.nominal_width_x as f32;
            self.stack.copy_within(1..self.sp, 0);
            self.sp -= 1;
        }
        self.has_width = true;
    }
    fn move_to(&mut self, dx: f32, dy: f32) {
        if self.open {
            self.path.push(4.0);
        }
        self.x += dx;
        self.y += dy;
        self.path.extend_from_slice(&[0.0, self.x, self.y]);
        self.open = true;
    }
    fn line_to(&mut self, dx: f32, dy: f32) {
        self.x += dx;
        self.y += dy;
        self.path.extend_from_slice(&[1.0, self.x, self.y]);
    }
    fn curve_to(&mut self, d: [f32; 6]) {
        let (x1, y1) = (self.x + d[0], self.y + d[1]);
        let (x2, y2) = (x1 + d[2], y1 + d[3]);
        self.x = x2 + d[4];
        self.y = y2 + d[5];
        self.path
            .extend_from_slice(&[3.0, x1, y1, x2, y2, self.x, self.y]);
    }
    fn stems(&mut self) {
        self.take_width(true);
        self.n_stems += self.sp / 2;
        self.sp = 0;
    }

    /// Alternating h/v curves (hvcurveto / vhcurveto).
    fn alt_curves(&mut self, mut horizontal: bool) {
        let mut k = 0;
        while k + 4 <= self.sp {
            let last = self.sp - k == 5;
            let a = |s: &Self, j| s.arg(k + j);
            let d = if horizontal {
                [
                    a(self, 0),
                    0.0,
                    a(self, 1),
                    a(self, 2),
                    if last { a(self, 4) } else { 0.0 },
                    a(self, 3),
                ]
            } else {
                [
                    0.0,
                    a(self, 0),
                    a(self, 1),
                    a(self, 2),
                    a(self, 3),
                    if last { a(self, 4) } else { 0.0 },
                ]
            };
            self.curve_to(d);
            k += if last { 5 } else { 4 };
            horizontal = !horizontal;
        }
        self.sp = 0;
    }

    fn run(&mut self, data: &[u8]) -> Option<()> {
        self.depth += 1;
        if self.depth > 10 {
            return None;
        }
        let mut i = 0usize;
        while i < data.len() && !self.done {
            let b0 = data[i];
            i += 1;
            match b0 {
                // rmoveto, hmoveto, vmoveto
                21 => {
                    self.take_width(true);
                    let (dx, dy) = (self.arg(0), self.arg(1));
                    self.move_to(dx, dy);
                    self.sp = 0;
                }
                22 | 4 => {
                    self.take_width(false);
                    let v = self.arg(0);
                    if b0 == 22 {
                        self.move_to(v, 0.0)
                    } else {
                        self.move_to(0.0, v)
                    }
                    self.sp = 0;
                }
                // rlineto
                5 => {
                    let mut k = 0;
                    while k + 2 <= self.sp {
                        let (dx, dy) = (self.arg(k), self.arg(k + 1));
                        self.line_to(dx, dy);
                        k += 2;
                    }
                    self.sp = 0;
                }
                // hlineto, vlineto
                6 | 7 => {
                    let mut h = b0 == 6;
                    for k in 0..self.sp {
                        let v = self.arg(k);
                        if h {
                            self.line_to(v, 0.0)
                        } else {
                            self.line_to(0.0, v)
                        }
                        h = !h;
                    }
                    self.sp = 0;
                }
                // rrcurveto
                8 => {
                    let mut k = 0;
                    while k + 6 <= self.sp {
                        let d = [0, 1, 2, 3, 4, 5].map(|j| self.arg(k + j));
                        self.curve_to(d);
                        k += 6;
                    }
                    self.sp = 0;
                }
                // hhcurveto, vvcurveto
                27 | 26 => {
                    let mut k = 0;
                    let mut first = 0.0;
                    if self.sp % 2 == 1 {
                        first = self.arg(0);
                        k = 1;
                    }
                    while k + 4 <= self.sp {
                        let a = [0, 1, 2, 3].map(|j| self.arg(k + j));
                        let d = if b0 == 27 {
                            [a[0], first, a[1], a[2], a[3], 0.0]
                        } else {
                            [first, a[0], a[1], a[2], 0.0, a[3]]
                        };
                        self.curve_to(d);
                        first = 0.0;
                        k += 4;
                    }
                    self.sp = 0;
                }
                31 => self.alt_curves(true),
                30 => self.alt_curves(false),
                // rcurveline
                24 => {
                    let mut k = 0;
                    while k + 8 <= self.sp {
                        let d = [0, 1, 2, 3, 4, 5].map(|j| self.arg(k + j));
                        self.curve_to(d);
                        k += 6;
                    }
                    let (dx, dy) = (self.arg(k), self.arg(k + 1));
                    self.line_to(dx, dy);
                    self.sp = 0;
                }
                // rlinecurve
                25 => {
                    let mut k = 0;
                    while k + 8 <= self.sp {
                        let (dx, dy) = (self.arg(k), self.arg(k + 1));
                        self.line_to(dx, dy);
                        k += 2;
                    }
                    let d = [0, 1, 2, 3, 4, 5].map(|j| self.arg(k + j));
                    self.curve_to(d);
                    self.sp = 0;
                }
                12 => {
                    let b1 = u8_at(data, i)?;
                    i += 1;
                    let s = |j: usize| self.stack[j];
                    match b1 {
                        // flex
                        35 => {
                            let a: [f32; 12] = core::array::from_fn(s);
                            self.curve_to([a[0], a[1], a[2], a[3], a[4], a[5]]);
                            self.curve_to([a[6], a[7], a[8], a[9], a[10], a[11]]);
                        }
                        // hflex
                        34 => {
                            let a: [f32; 7] = core::array::from_fn(s);
                            self.curve_to([a[0], 0.0, a[1], a[2], a[3], 0.0]);
                            self.curve_to([a[4], 0.0, a[5], -a[2], a[6], 0.0]);
                        }
                        // hflex1
                        36 => {
                            let a: [f32; 9] = core::array::from_fn(s);
                            self.curve_to([a[0], a[1], a[2], a[3], a[4], 0.0]);
                            self.curve_to([a[5], 0.0, a[6], a[7], a[8], -(a[1] + a[3] + a[7])]);
                        }
                        // flex1
                        37 => {
                            let a: [f32; 11] = core::array::from_fn(s);
                            let dx = a[0] + a[2] + a[4] + a[6] + a[8];
                            let dy = a[1] + a[3] + a[5] + a[7] + a[9];
                            self.curve_to([a[0], a[1], a[2], a[3], a[4], a[5]]);
                            let (l6, l6y) = if dx.abs() > dy.abs() {
                                (a[10], -dy)
                            } else {
                                (-dx, a[10])
                            };
                            self.curve_to([a[6], a[7], a[8], a[9], l6, l6y]);
                        }
                        _ => {}
                    }
                    self.sp = 0;
                }
                // endchar
                14 => {
                    self.take_width(true);
                    if self.open {
                        self.path.push(4.0);
                        self.open = false;
                    }
                    self.done = true;
                }
                // hstem, vstem, hstemhm, vstemhm
                1 | 3 | 18 | 23 => self.stems(),
                // hintmask, cntrmask
                19 | 20 => {
                    self.stems();
                    i += (self.n_stems + 7) / 8;
                }
                // callsubr, callgsubr
                10 | 29 => {
                    self.sp = self.sp.checked_sub(1)?;
                    let n = self.stack[self.sp] as i32;
                    let idx = if b0 == 10 {
                        self.cff.subrs
                    } else {
                        self.cff.gsubrs
                    };
                    self.run(idx.subr(n)?)?;
                }
                // return
                11 => break,
                28 => {
                    self.push(i16_at(data, i)? as f32)?;
                    i += 2;
                }
                32..=246 => self.push(b0 as f32 - 139.0)?,
                247..=250 => {
                    self.push((b0 as f32 - 247.0) * 256.0 + u8_at(data, i)? as f32 + 108.0)?;
                    i += 1;
                }
                251..=254 => {
                    self.push(-(b0 as f32 - 251.0) * 256.0 - u8_at(data, i)? as f32 - 108.0)?;
                    i += 1;
                }
                255 => {
                    self.push(u32_at(data, i)? as i32 as f32 / 65536.0)?;
                    i += 4;
                }
                _ => return None,
            }
        }
        self.depth -= 1;
        Some(())
    }
}

// ---------------------------------------------------------------------------
// Font handle and exports
// ---------------------------------------------------------------------------

pub struct Font {
    data: &'static [u8],
    cmap: &'static [u8],
    cmap_sub: usize,
    hmtx: &'static [u8],
    num_h_metrics: usize,
    units_per_em: u16,
    cff: Cff<'static>,
    buf: Vec<f32>,
}

fn parse_font(data: &'static [u8]) -> Option<Font> {
    let head = find_table(data, b"head")?;
    let hhea = find_table(data, b"hhea")?;
    let cmap = find_table(data, b"cmap")?;
    let cff = Cff::parse(find_table(data, b"CFF ")?)?;
    Some(Font {
        data,
        cmap,
        cmap_sub: pick_subtable(cmap)?,
        hmtx: find_table(data, b"hmtx")?,
        num_h_metrics: u16_at(hhea, 34)? as usize,
        units_per_em: u16_at(head, 18)?,
        cff,
        buf: Vec::new(),
    })
}

#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub unsafe extern "C" fn font_parse(ptr: *mut u8, len: usize) -> *mut Font {
    let data: &'static [u8] = Box::leak(Vec::from_raw_parts(ptr, len, len).into_boxed_slice());
    match parse_font(data) {
        Some(f) => Box::into_raw(Box::new(f)),
        None => core::ptr::null_mut(),
    }
}

#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub extern "C" fn font_units_per_em(f: &Font) -> u32 {
    f.units_per_em as u32
}

#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub extern "C" fn font_num_glyphs(f: &Font) -> u32 {
    f.cff.charstrings.count as u32
}

#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub extern "C" fn font_byte_len(f: &Font) -> u32 {
    f.data.len() as u32
}

#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub extern "C" fn font_glyph_index(f: &Font, cp: u32) -> u32 {
    cmap_lookup(f.cmap, f.cmap_sub, cp).unwrap_or(0) as u32
}

#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub extern "C" fn font_advance(f: &Font, gid: u32) -> u32 {
    let i = (gid as usize).min(f.num_h_metrics.saturating_sub(1));
    u16_at(f.hmtx, i * 4).unwrap_or(0) as u32
}

/// Outlines a glyph into the font's buffer and returns the number of f32s.
/// The charstring's own advance width is written to `*width`.
#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub extern "C" fn font_outline(f: &mut Font, gid: u32, width: &mut f32) -> u32 {
    f.buf.clear();
    let Some(cs) = f.cff.charstrings.get(gid as usize) else {
        return 0;
    };
    let mut it = Interp {
        cff: &f.cff,
        path: &mut f.buf,
        stack: [0.0; 48],
        sp: 0,
        x: 0.0,
        y: 0.0,
        width: f.cff.dict.default_width_x as f32,
        has_width: false,
        n_stems: 0,
        open: false,
        depth: 0,
        done: false,
    };
    if it.run(cs).is_none() {
        f.buf.clear();
        return 0;
    }
    *width = it.width;
    f.buf.len() as u32
}

#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub extern "C" fn font_path_ptr(f: &Font) -> *const f32 {
    f.buf.as_ptr()
}

/// Returns a pointer to the glyph's name (UTF-8) and writes its length to
/// `*len`. The bytes live in the font data or the static string table.
#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub extern "C" fn font_glyph_name(f: &Font, gid: u32, len: &mut u32) -> *const u8 {
    match f.cff.sid(gid as usize).and_then(|s| f.cff.string(s)) {
        Some(name) => {
            *len = name.len() as u32;
            name.as_ptr()
        }
        None => {
            *len = 0;
            core::ptr::null()
        }
    }
}

/// [italicAngle, bbox xMin, yMin, xMax, yMax, fontMatrix a..f] as f64.
#[cfg(not(feature = "bindgen"))]
#[no_mangle]
pub extern "C" fn font_top_dict(f: &Font, out: &mut [f64; 11]) {
    let d = &f.cff.dict;
    out[0] = d.italic_angle;
    out[1..5].copy_from_slice(&d.font_bbox);
    out[5..11].copy_from_slice(&d.font_matrix);
}

// ---------------------------------------------------------------------------
// wasm-bindgen variant of the same API (feature "bindgen")
// ---------------------------------------------------------------------------

#[cfg(feature = "bindgen")]
mod bindgen_api {
    use super::*;
    use wasm_bindgen::prelude::*;

    #[wasm_bindgen]
    pub struct WasmFont(Box<Font>);

    #[wasm_bindgen]
    impl WasmFont {
        /// wasm-bindgen copies `bytes` into wasm memory for us.
        pub fn parse(bytes: Vec<u8>) -> Option<WasmFont> {
            let data: &'static [u8] = Box::leak(bytes.into_boxed_slice());
            parse_font(data).map(|f| WasmFont(Box::new(f)))
        }
        #[wasm_bindgen(js_name = unitsPerEm)]
        pub fn units_per_em(&self) -> u32 {
            self.0.units_per_em as u32
        }
        #[wasm_bindgen(js_name = numGlyphs)]
        pub fn num_glyphs(&self) -> u32 {
            self.0.cff.charstrings.count as u32
        }
        #[wasm_bindgen(js_name = glyphIndex)]
        pub fn glyph_index(&self, cp: u32) -> u32 {
            cmap_lookup(self.0.cmap, self.0.cmap_sub, cp).unwrap_or(0) as u32
        }
        pub fn advance(&self, gid: u32) -> u32 {
            let f = &self.0;
            let i = (gid as usize).min(f.num_h_metrics.saturating_sub(1));
            u16_at(f.hmtx, i * 4).unwrap_or(0) as u32
        }
        /// Returns a fresh Float32Array (copied out of wasm memory).
        pub fn outline(&mut self, gid: u32) -> Vec<f32> {
            let f = &mut *self.0;
            f.buf.clear();
            let Some(cs) = f.cff.charstrings.get(gid as usize) else {
                return Vec::new();
            };
            let mut it = Interp {
                cff: &f.cff,
                path: &mut f.buf,
                stack: [0.0; 48],
                sp: 0,
                x: 0.0,
                y: 0.0,
                width: 0.0,
                has_width: false,
                n_stems: 0,
                open: false,
                depth: 0,
                done: false,
            };
            if it.run(cs).is_none() {
                return Vec::new();
            }
            f.buf.clone()
        }
        #[wasm_bindgen(js_name = glyphName)]
        pub fn glyph_name(&self, gid: u32) -> Option<alloc::string::String> {
            let f = &self.0;
            let n = f.cff.sid(gid as usize).and_then(|s| f.cff.string(s))?;
            core::str::from_utf8(n)
                .ok()
                .map(alloc::string::String::from)
        }
        #[wasm_bindgen(js_name = topDict)]
        pub fn top_dict(&self) -> Vec<f64> {
            let d = &self.0.cff.dict;
            let mut v = Vec::with_capacity(11);
            v.push(d.italic_angle);
            v.extend_from_slice(&d.font_bbox);
            v.extend_from_slice(&d.font_matrix);
            v
        }
    }
}
