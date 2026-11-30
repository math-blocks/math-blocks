//! Size proxy: a raw `extern "C"` wasm API over `ttf-parser` that covers
//! roughly what `@math-blocks/opentype` exposes today.
//!
//! Path buffers are `f32` arrays: an opcode (0 = M, 1 = L, 2 = Q, 3 = C,
//! 4 = Z) followed by its points. JS reads them with a `Float32Array` view.
#![no_std]

extern crate alloc;

use alloc::boxed::Box;
use alloc::vec::Vec;
use ttf_parser::{Face, GlyphId, OutlineBuilder};

// ---------------------------------------------------------------------------
// Allocator variants
// ---------------------------------------------------------------------------

#[cfg(feature = "talc")]
#[global_allocator]
static ALLOC: talc::TalckWasm = unsafe { talc::TalckWasm::new_global() };

#[cfg(feature = "bump")]
mod bump {
    use core::alloc::{GlobalAlloc, Layout};
    use core::cell::UnsafeCell;

    /// Never frees. Fine for "parse a few fonts, keep them forever".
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

// Without `talc` or `bump`, wasm32-unknown-unknown uses std's bundled
// dlmalloc. In a `no_std` crate we still have to name an allocator, so pull
// in the same one explicitly.
#[cfg(not(any(feature = "talc", feature = "bump")))]
#[global_allocator]
static ALLOC: dlmalloc::GlobalDlmalloc = dlmalloc::GlobalDlmalloc;

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

// ---------------------------------------------------------------------------
// Memory helpers for JS
// ---------------------------------------------------------------------------

#[no_mangle]
pub extern "C" fn mb_alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len);
    let p = v.as_mut_ptr();
    core::mem::forget(v);
    p
}

// ---------------------------------------------------------------------------
// Font handle
// ---------------------------------------------------------------------------

pub struct Font {
    face: Face<'static>,
    path: Vec<f32>,
}

/// Takes ownership of `len` bytes at `ptr` (allocated with `mb_alloc`).
/// Returns a handle, or 0 if the font didn't parse.
#[no_mangle]
pub unsafe extern "C" fn font_parse(ptr: *mut u8, len: usize) -> *mut Font {
    let data: &'static [u8] = Box::leak(Vec::from_raw_parts(ptr, len, len).into_boxed_slice());
    match Face::parse(data, 0) {
        Ok(face) => Box::into_raw(Box::new(Font {
            face,
            path: Vec::new(),
        })),
        Err(_) => core::ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "C" fn font_units_per_em(f: &Font) -> u32 {
    f.face.units_per_em() as u32
}

#[no_mangle]
pub extern "C" fn font_num_glyphs(f: &Font) -> u32 {
    f.face.number_of_glyphs() as u32
}

#[no_mangle]
pub extern "C" fn font_ascender(f: &Font) -> i32 {
    f.face.ascender() as i32
}

#[no_mangle]
pub extern "C" fn font_descender(f: &Font) -> i32 {
    f.face.descender() as i32
}

#[no_mangle]
pub extern "C" fn font_glyph_index(f: &Font, cp: u32) -> u32 {
    char::from_u32(cp)
        .and_then(|c| f.face.glyph_index(c))
        .map_or(0, |g| g.0 as u32)
}

#[no_mangle]
pub extern "C" fn font_advance(f: &Font, gid: u32) -> u32 {
    f.face.glyph_hor_advance(GlyphId(gid as u16)).unwrap_or(0) as u32
}

/// Writes [xMin, yMin, xMax, yMax] into `out`; returns 0 for empty glyphs.
#[no_mangle]
pub extern "C" fn font_bbox(f: &Font, gid: u32, out: &mut [i32; 4]) -> u32 {
    match f.face.glyph_bounding_box(GlyphId(gid as u16)) {
        Some(r) => {
            *out = [
                r.x_min as i32,
                r.y_min as i32,
                r.x_max as i32,
                r.y_max as i32,
            ];
            1
        }
        None => 0,
    }
}

struct PathSink<'a>(&'a mut Vec<f32>);
impl OutlineBuilder for PathSink<'_> {
    fn move_to(&mut self, x: f32, y: f32) {
        self.0.extend_from_slice(&[0.0, x, y]);
    }
    fn line_to(&mut self, x: f32, y: f32) {
        self.0.extend_from_slice(&[1.0, x, y]);
    }
    fn quad_to(&mut self, x1: f32, y1: f32, x: f32, y: f32) {
        self.0.extend_from_slice(&[2.0, x1, y1, x, y]);
    }
    fn curve_to(&mut self, x1: f32, y1: f32, x2: f32, y2: f32, x: f32, y: f32) {
        self.0.extend_from_slice(&[3.0, x1, y1, x2, y2, x, y]);
    }
    fn close(&mut self) {
        self.0.push(4.0);
    }
}

/// Outlines a glyph into the font's path buffer. Returns the number of f32s;
/// read them from `font_path_ptr`.
#[no_mangle]
pub extern "C" fn font_outline(f: &mut Font, gid: u32) -> u32 {
    f.path.clear();
    let Font { face, path } = f;
    face.outline_glyph(GlyphId(gid as u16), &mut PathSink(path));
    path.len() as u32
}

#[no_mangle]
pub extern "C" fn font_path_ptr(f: &Font) -> *const f32 {
    f.path.as_ptr()
}

#[cfg(feature = "vars")]
#[no_mangle]
pub extern "C" fn font_set_variation(f: &mut Font, tag: u32, value: f32) -> u32 {
    f.face.set_variation(ttf_parser::Tag(tag), value).is_some() as u32
}

// ---------------------------------------------------------------------------
// MATH
// ---------------------------------------------------------------------------

macro_rules! constants {
    ($c:ident, $out:ident; pct: $($p:ident),*; u: $($u:ident),*; mv: $($m:ident),*) => {{
        let mut i = 0;
        $( $out[i] = $c.$p() as i32; i += 1; )*
        $( $out[i] = $c.$u() as i32; i += 1; )*
        $( $out[i] = $c.$m().value as i32; i += 1; )*
        i
    }};
}

/// Writes the 56 MathConstants (in spec order, device tables dropped) into
/// `out`. Returns how many were written (0 if there's no MATH table).
#[no_mangle]
pub extern "C" fn math_constants(f: &Font, out: &mut [i32; 56]) -> u32 {
    let Some(c) = f.face.tables().math.and_then(|m| m.constants) else {
        return 0;
    };
    let n = constants!(c, out;
        pct: script_percent_scale_down, script_script_percent_scale_down;
        u: delimited_sub_formula_min_height, display_operator_min_height;
        mv: math_leading, axis_height, accent_base_height, flattened_accent_base_height,
        subscript_shift_down, subscript_top_max, subscript_baseline_drop_min,
        superscript_shift_up, superscript_shift_up_cramped, superscript_bottom_min,
        superscript_baseline_drop_max, sub_superscript_gap_min,
        superscript_bottom_max_with_subscript, space_after_script, upper_limit_gap_min,
        upper_limit_baseline_rise_min, lower_limit_gap_min, lower_limit_baseline_drop_min,
        stack_top_shift_up, stack_top_display_style_shift_up, stack_bottom_shift_down,
        stack_bottom_display_style_shift_down, stack_gap_min, stack_display_style_gap_min,
        stretch_stack_top_shift_up, stretch_stack_bottom_shift_down,
        stretch_stack_gap_above_min, stretch_stack_gap_below_min,
        fraction_numerator_shift_up, fraction_numerator_display_style_shift_up,
        fraction_denominator_shift_down, fraction_denominator_display_style_shift_down,
        fraction_numerator_gap_min, fraction_num_display_style_gap_min,
        fraction_rule_thickness, fraction_denominator_gap_min,
        fraction_denom_display_style_gap_min, skewed_fraction_horizontal_gap,
        skewed_fraction_vertical_gap, overbar_vertical_gap, overbar_rule_thickness,
        overbar_extra_ascender, underbar_vertical_gap, underbar_rule_thickness,
        underbar_extra_descender, radical_vertical_gap, radical_display_style_vertical_gap,
        radical_rule_thickness, radical_extra_ascender, radical_kern_before_degree,
        radical_kern_after_degree
    );
    out[n] = c.radical_degree_bottom_raise_percent() as i32;
    (n + 1) as u32
}

/// [italicCorrection, topAccentAttachment, isExtendedShape]; i32::MIN = none.
#[no_mangle]
pub extern "C" fn math_glyph_info(f: &Font, gid: u32, out: &mut [i32; 3]) {
    let g = GlyphId(gid as u16);
    *out = [i32::MIN, i32::MIN, 0];
    let Some(info) = f.face.tables().math.and_then(|m| m.glyph_info) else {
        return;
    };
    if let Some(v) = info.italic_corrections.and_then(|v| v.get(g)) {
        out[0] = v.value as i32;
    }
    if let Some(v) = info.top_accent_attachments.and_then(|v| v.get(g)) {
        out[1] = v.value as i32;
    }
    out[2] = info.extended_shapes.map_or(false, |c| c.contains(g)) as i32;
}

/// Kerning at `height` for one corner (0 = TR, 1 = TL, 2 = BR, 3 = BL).
#[no_mangle]
pub extern "C" fn math_kern(f: &Font, gid: u32, corner: u32, height: i32) -> i32 {
    let Some(ki) = f
        .face
        .tables()
        .math
        .and_then(|m| m.glyph_info)
        .and_then(|i| i.kern_infos)
        .and_then(|k| k.get(GlyphId(gid as u16)))
    else {
        return 0;
    };
    let kern = match corner {
        0 => ki.top_right,
        1 => ki.top_left,
        2 => ki.bottom_right,
        _ => ki.bottom_left,
    };
    let Some(kern) = kern else { return 0 };
    let mut i = 0;
    while i < kern.count() {
        if height < kern.height(i).map_or(0, |v| v.value as i32) {
            break;
        }
        i += 1;
    }
    kern.kern(i).map_or(0, |v| v.value as i32)
}

/// Writes a glyph's size variants as pairs [glyph, advance] and then its
/// assembly parts as [glyph, start, end, full, flags] into the font's
/// buffer (as f32 so JS can share one view). Returns
/// (variant count << 16) | part count.
#[no_mangle]
pub extern "C" fn math_variants(f: &mut Font, gid: u32, vertical: u32) -> u32 {
    f.path.clear();
    let Some(v) = f.face.tables().math.and_then(|m| m.variants) else {
        return 0;
    };
    let cons = if vertical != 0 {
        v.vertical_constructions
    } else {
        v.horizontal_constructions
    };
    let Some(c) = cons.get(GlyphId(gid as u16)) else {
        return 0;
    };
    for gv in c.variants {
        f.path
            .extend_from_slice(&[gv.variant_glyph.0 as f32, gv.advance_measurement as f32]);
    }
    let mut parts = 0;
    if let Some(a) = c.assembly {
        for p in a.parts {
            f.path.extend_from_slice(&[
                p.glyph_id.0 as f32,
                p.start_connector_length as f32,
                p.end_connector_length as f32,
                p.full_advance as f32,
                p.part_flags.0 as f32,
            ]);
            parts += 1;
        }
    }
    ((c.variants.len() as u32) << 16) | parts
}

#[no_mangle]
pub extern "C" fn math_min_connector_overlap(f: &Font) -> u32 {
    f.face
        .tables()
        .math
        .and_then(|m| m.variants)
        .map_or(0, |v| v.min_connector_overlap as u32)
}

// ---------------------------------------------------------------------------
// GSUB (feature "gsub"): look up a single substitution for a glyph in any
// lookup of the given feature tag. Enough to pull the GSUB parser in.
// ---------------------------------------------------------------------------

#[cfg(feature = "gsub")]
#[no_mangle]
pub extern "C" fn gsub_single(f: &Font, feature_tag: u32, gid: u32) -> u32 {
    use ttf_parser::gsub::SubstitutionSubtable;
    let Some(gsub) = f.face.tables().gsub else {
        return gid;
    };
    let g = GlyphId(gid as u16);
    for feat in gsub.features {
        if feat.tag.0 != feature_tag {
            continue;
        }
        for li in feat.lookup_indices {
            let Some(lookup) = gsub.lookups.get(li) else {
                continue;
            };
            for st in lookup.subtables.into_iter::<SubstitutionSubtable>() {
                use ttf_parser::gsub::SingleSubstitution as S;
                if let SubstitutionSubtable::Single(s) = st {
                    let r = match s {
                        S::Format1 { coverage, delta } => {
                            coverage.get(g).map(|_| (g.0 as i32 + delta as i32) as u16)
                        }
                        S::Format2 {
                            coverage,
                            substitutes,
                        } => coverage
                            .get(g)
                            .and_then(|i| substitutes.get(i))
                            .map(|g| g.0),
                    };
                    if let Some(r) = r {
                        return r as u32;
                    }
                }
            }
        }
    }
    gid
}
