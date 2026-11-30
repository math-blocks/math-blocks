"""The candidate splits. Each is an ordered list of (group, code points);
the first group is the one the loader always loads."""
from charsets import *

CURRENT_BASE = (R(0x20, 0x7E) + C("±·×÷") + R(0x300, 0x305) + [0x307, 0x308, 0x20D7, 0x210E]
                + C("…′″←↑→↓↔⇐⇒⇔−∓√∝≈≠≤≥⋅⋯⌈⌉⌊⌋") + R(0x1D434, 0x1D467))
CURRENT = [
    ('base', CURRENT_BASE),
    ('trig-geometry', C("°") + R(0x391, 0x3A1) + R(0x3A3, 0x3A9) + R(0x3B1, 0x3C9) + C("∠∥∼≅≡⊥△")),
    ('calculus', C("∂∇∏∑∞") + R(0x222B, 0x2233)),
    ('linear-algebra', C("‖∘⊕⊗⊤⋮⋱⟨⟩")),
    ('sets-logic', C("¬ℂℍℕℙℚℝℤ∀∃∄∅∈∉∋∌∖∧∨∩∪") + R(0x2282, 0x2287)),
]

ALL_ASCII = SPACE + DIGITS + ARITH_ASCII + DELIMS_ASCII + BRACES + ASCII_REST + LATIN_UP + LATIN_LO

A = [  # Conservative
    ('base', ALL_ASCII + ARITH_UNI + ROOT + PRIMES + PROP + MATH_IT_LO + MATH_IT_UP
     + R(0x300, 0x305) + [0x307, 0x308, 0x20D7] + DOTLESS + ARROWS_BASIC),
    ('trig-geometry', GREEK_UP + GEOM),
    ('calculus', INFTY + CALC + SUMPROD + BIGOPS),
    ('linear-algebra', LINALG),
    ('sets-logic', NUMSETS + SETS + LOGIC + FLOORCEIL),
    ('arrows', ARROWS_MORE),
    ('over-under', OVER_UNDER + [c for c in ACCENTS if c not in R(0x300, 0x305) + [0x307, 0x308, 0x20D7]]),
    ('symbols', REL_MORE + OPS_MORE + ROOTS_MORE),
    ('bold', BOLD + BOLD_GREEK),
    ('alphabets', BOLD_IT + SCRIPT + FRAKTUR + DOUBLE_STRUCK + SANS + MONO),
]

B = [  # Fine-grained by topic
    ('core', SPACE + DIGITS + ARITH_ASCII + DELIMS_ASCII + ARITH_UNI + ROOT + INFTY + PRIMES),
    ('italic', MATH_IT_LO + MATH_IT_UP),
    ('upright', LATIN_UP + LATIN_LO + ASCII_REST),
    ('delimiters', BRACES + FLOORCEIL + C("⟦⟧")),
    ('greek', GREEK_UP),
    ('geometry', GEOM),
    ('calculus', CALC + SUMPROD),
    ('big-operators', BIGOPS),
    ('linear-algebra', LINALG),
    ('sets', NUMSETS + SETS),
    ('logic', LOGIC),
    ('arrows', ARROWS_BASIC),
    ('arrows-extra', ARROWS_MORE),
    ('accents', ACCENTS + DOTLESS),
    ('over-under', OVER_UNDER),
    ('symbols', REL_MORE + OPS_MORE + PROP + ROOTS_MORE),
    ('bold', BOLD + BOLD_GREEK),
    ('double-struck', DOUBLE_STRUCK),
    ('script-fraktur', SCRIPT + FRAKTUR),
    ('other-alphabets', BOLD_IT + SANS + MONO),
]

C_ = [  # Coarse
    ('school', ALL_ASCII + ARITH_UNI + ROOT + PRIMES + PROP + INFTY + MATH_IT_LO + MATH_IT_UP
     + GREEK_UP + GEOM + ARROWS_BASIC + ACCENTS + DOTLESS + FLOORCEIL),
    ('university', CALC + SUMPROD + BIGOPS + LINALG + NUMSETS + SETS + LOGIC + ARROWS_MORE
     + OVER_UNDER + REL_MORE + OPS_MORE + ROOTS_MORE + BOLD + BOLD_GREEK + DOUBLE_STRUCK),
    ('alphabets', BOLD_IT + SCRIPT + FRAKTUR + SANS + MONO),
]

D = [  # Preferred
    ('core', SPACE + DIGITS + ARITH_ASCII + DELIMS_ASCII + BRACES + ARITH_UNI + ROOT + INFTY + PRIMES
     + ARROWS_BASIC),
    ('letters', MATH_IT_LO + MATH_IT_UP + LATIN_UP + LATIN_LO + C("\\")),
    ('greek-geometry', GREEK_UP + GEOM),
    ('accents', ACCENTS + DOTLESS),
    ('calculus', CALC + SUMPROD + BIGOPS),
    ('linear-algebra', LINALG),
    ('bold', BOLD),
    ('sets-logic', NUMSETS + [0x1D54E, 0x1D540] + SETS + LOGIC),
    ('arrows', ARROWS_MORE + OVER_UNDER),
    ('symbols', REL_MORE + OPS_MORE + PROP + ROOTS_MORE + FLOORCEIL + [c for c in ASCII_REST if c != 0x5C]),
    ('alphabets', BOLD_GREEK + BOLD_IT + SCRIPT + FRAKTUR + [c for c in DOUBLE_STRUCK if c not in (0x1D54E, 0x1D540)]),
    ('sans-mono', SANS + MONO),
]

NUMSETS_EXT = NUMSETS + [0x1D54E, 0x1D540]  # + 𝕎 whole numbers, 𝕀 irrationals
COMMON_ACCENTS = R(0x300, 0x303) + [0x305, 0x307, 0x308, 0x20D7, 0x20E1]
SCHOOL_SETS = C("∈∉∩∪⊂⊆∅")
SCHOOL_LOGIC = C("¬∧∨∀∃")
SHARED_REL = C("≡∴∵∼∘")
ARCS = [0x23DC, 0x23DD]
_minus = lambda a, *bs: [c for c in a if not any(c in b for b in bs)]
D2 = [  # D revised: one school "algebra" layer on top of core
    ('core', SPACE + DIGITS + ARITH_ASCII + DELIMS_ASCII + BRACES + ARITH_UNI + ROOT + INFTY + PRIMES
     + ARROWS_BASIC),
    ('algebra', MATH_IT_LO + MATH_IT_UP + LATIN_UP + LATIN_LO + C("\\") + NUMSETS_EXT + SCHOOL_SETS
     + C("∑∏") + SHARED_REL + SCHOOL_LOGIC + COMMON_ACCENTS + DOTLESS),
    ('greek-geometry', GREEK_UP + _minus(GEOM, SHARED_REL) + ARCS),
    ('calculus', CALC + BIGOPS + C("∐")),
    ('linear-algebra', _minus(LINALG, SHARED_REL)),
    ('bold', BOLD),
    ('sets-logic', _minus(SETS + LOGIC, SCHOOL_SETS, SCHOOL_LOGIC)),
    ('arrows', ARROWS_MORE + _minus(OVER_UNDER, ARCS)),
    ('symbols', REL_MORE + OPS_MORE + PROP + ROOTS_MORE + FLOORCEIL + [c for c in ASCII_REST if c != 0x5C]
     + _minus(ACCENTS, COMMON_ACCENTS)),
    ('alphabets', BOLD_GREEK + BOLD_IT + SCRIPT + FRAKTUR + _minus(DOUBLE_STRUCK, NUMSETS_EXT)),
    ('sans-mono', SANS + MONO),
]

D3 = [  # D2, with the common accents in greek-geometry and { } in algebra
    ('core', SPACE + DIGITS + ARITH_ASCII + DELIMS_ASCII + ARITH_UNI + ROOT + INFTY + PRIMES
     + ARROWS_BASIC),
    ('algebra', BRACES + MATH_IT_LO + MATH_IT_UP + LATIN_UP + LATIN_LO + C("\\") + NUMSETS_EXT + SCHOOL_SETS
     + C("∑∏") + SHARED_REL + SCHOOL_LOGIC),
    ('greek-geometry', GREEK_UP + _minus(GEOM, SHARED_REL) + ARCS + COMMON_ACCENTS + DOTLESS),
    ('calculus', CALC + BIGOPS + C("∐")),
    ('linear-algebra', _minus(LINALG, SHARED_REL)),
    ('bold', BOLD),
    ('sets-logic', _minus(SETS + LOGIC, SCHOOL_SETS, SCHOOL_LOGIC)),
    ('arrows', ARROWS_MORE + _minus(OVER_UNDER, ARCS)),
    ('symbols', REL_MORE + OPS_MORE + PROP + ROOTS_MORE + FLOORCEIL + [c for c in ASCII_REST if c != 0x5C]
     + _minus(ACCENTS, COMMON_ACCENTS)),
    ('alphabets', BOLD_GREEK + BOLD_IT + SCRIPT + FRAKTUR + _minus(DOUBLE_STRUCK, NUMSETS_EXT)),
    ('sans-mono', SANS + MONO),
]

PROPOSALS = {'current': CURRENT, 'A conservative': A, 'B fine-grained': B,
             'C coarse': C_, 'D preferred': D, 'D2 revised': D2, 'D3 revised': D3}

# Typical pages: the characters the typesetter actually draws (after the
# math-italic mapping, with named-operator letters upright).
it = lambda s: [0x210E if c == 'h' else (0x1D44E + ord(c) - 97 if 'a' <= c <= 'z' else ord(c)) for c in s]
PAGES = {
    'elementary arithmetic': C("0123456789 +−×÷=<>.%$?()"),
    'high-school algebra': (C("0123456789 +−=()[]|,±√≤≥≠∞·/") + it("abcxyfmnk") + C("PA")
                            + C("logn")),
    'trigonometry': (C("0123456789 +−=(),/√°") + C("θαβπφ") + C("ABC") + C("sincotae")
                     + it("xy") + C("∠△≅")),
    'calculus': (C("0123456789 +−=()[],/′∞→") + C("∫∑∂") + C("Δεδ") + it("xyfdtnke")
                 + C("limn")),
    'linear algebra': (C("0123456789 +−=()[],⋯⋮⋱‖⟨⟩⊤∈ℝ") + it("xyvuij") + C("ABI") + C("det")
                       + C("λ") + [0x1D42F, 0x1D42E, 0x1D431] + [0x302, 0x20D7, 0x1D6A4, 0x1D6A5]),
    'geometry': (C("0123456789 +−=(),.°√≈∠△≅∼∥⊥∴π") + C("ABCDEFMPQ") + it("mxy")
                 + [0x305, 0x20D7, 0x20E1, 0x23DC]),
    'statistics': (C("0123456789 +−=()[]|,.!√±≈≤≥/") + C("σμ") + C("∑∩∪′∼") + C("PENXA")
                   + it("xnpzi") + [0x305, 0x302]),
    'logic: truth tables': C("() ,") + it("pqr") + C("¬∧∨→↔TF"),
    'logic and proof': (C("0123456789 ()+=,.:") + it("pqnkx") + C("¬∧∨→↔⇒⇔∀∃∈≡∴⊕ℤ") + C("mod")),
    'number systems': (C("0123456789 −./√{},…π") + C("ℕℤℚℝℂ") + [0x1D54E, 0x1D540] + C("⊂⊆∈∉")
                       + it("iabx")),
    'functions': (C("0123456789 +−=()[]{}|,≥≤∞→:/∈∘ℝ") + it("fxyg")),
}
