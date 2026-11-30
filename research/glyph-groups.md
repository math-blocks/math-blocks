# Splitting the font subsets by math topic

Research for the glyph groups in `packages/opentype/src/glyph-groups.json`. It looks at what math-blocks can draw, what each character costs to ship, and four alternative ways to split it. Nothing here changes code.

**Recommendation:** proposal D3 (§8), a revision of D made after adding geometry, statistics, logic, number-systems and functions pages. It has a small always-loaded `core` with no letters, and one `algebra` group with the letters, `{ }`, the number sets ℕ 𝕎 ℤ ℚ ℝ ℂ and the cheap symbols that high-school pages share. Topic groups and the rare alphabets come after that. Phase 2 moves the delimiters' size variants into their own subset.

All sizes are WOFF, in KB (1 KB = 1024 bytes). Each was measured by building the subset with `subset_font()` from #1062's `scripts/subset-fonts.py`, so the options and renaming match the real build. The scripts are in `research/glyph-groups/measure/` (see its README). The measured sizes match the committed `packages/fonts/subsets/` to within ±0.1 KB.

Abbreviations used in the tables:

- **Fonts:** STIX = STIX Two Math, LM = Latin Modern Math, Penn = Pennstander Math. PennVF = Pennstander Math VF and Somer = Somerville Math, the two variable fonts in `assets/`.
- **Levels:** E = elementary, H = high school, U = early university.

## 1. How loading works today, and its constraints

| Assumption | Where | What it means for a new split |
|---|---|---|
| Every code point is in exactly one group | `subset-fonts.py` `load_groups()`, and `groupByCodePoint` in `glyph-groups.ts` | Any partition works. A code point can't be in two groups, which matters for the size-variant companion in §5. |
| Group 0 is always loaded | `loadFontSubsets` adds `glyphGroups[0].name`. `combineFonts` throws without it. | Group 0 is whatever comes first, so renaming `base` to `core` works without code changes. Group 0 also supplies `head`, `hhea`, the `MATH` constants and `familyName` for the combined font. |
| A group's slot is its index in the JSON | `combined-font.ts`: `slot * 0x10000 + local glyph ID` | There is no practical limit on the number of groups, since 20 groups need only about 1.3 M IDs. Reordering or renaming groups changes glyph IDs, which callers never persist. |
| Size variants and assembly parts live in the same subset as their character | `translateConstruction` in `combined-font.ts`. fontTools' `MATH` closure does this when subsetting. | The variants can't be moved into another group without new code (§5). |
| Groups load in parallel, in one batch | `Promise.all` in `loader.ts`. More can be added later with `withGroup`. | Request count costs latency only if it adds a round trip. The number of bytes and the fixed size of each file matter more. |
| The typesetter decides which groups to load from the tree | `glyphGroupsForRow` → `extraChars` | For lowercase a–z it asks for **both** the ASCII letter and the math-italic letter, because it doesn't know which one is drawn. That's harmless only if both are in the same group. |
| Missing glyphs are drawn as a boxed `?` | `layout.ts:152` | `?` U+003F must be in group 0. |

**Fixed cost of a subset.** A subset with no characters, which still has `.notdef`, `name`, CFF headers and the `MATH` constants, is 3.3 KB in STIX, 1.6 KB in LM and 1.8 KB in Penn. In STIX, 1.6 KB of that is the `name` table, mostly the 1.25 KB license text in name ID 13, and another 1.2 KB is CFF. Every group adds this cost again, so fine-grained splits pay for it most in STIX.

## 2. Inventory

Sources:

- **TeX:** `tex/src/macros.ts`, which is also used for the editor's `\name` completion.
- **Keypad:** `react/src/math-keypad.tsx`.
- **Key:** an editor input rule. `-` gives −, `*` gives ·, `<=` gives ≤, and `( [ { |` start a Delimited node.
- **TS:** the typesetter adds the glyph itself.
- **Raw:** reachable only by typing or pasting the Unicode character. The TeX parser and the editor pass any character through.
- **Planned:** milestone 16 (stretchy arrows, braces and bars, #1033–#1038), #818 (dotless letters) and the math alphabets.

| Characters | Topic | Level | Source | Today | D |
|---|---|---|---|---|---|
| space, 0–9 | arithmetic | E | key | base | core |
| `+ = < > . ,` | arithmetic | E | key, TeX (`\lt`, `\gt`) | base | core |
| `( ) [ ] \|` | delimiters | E | key, as Delimited nodes; TS for matrices | base | core |
| `{ }` | sets, piecewise functions | H | key, `\{ \}` | base | core |
| `% $ : ! ' ; ? / *` | punctuation | E–H | key, raw. `?` is also the TS missing-glyph mark. `'` is never turned into ′. | base | core |
| `" # & @ ^ _ \` ~ -` | rare ASCII | – | raw. TeX treats `^ _` as syntax and turns `-` into −. | base | symbols |
| `\` | editor UI | – | TS draws it before every Macro node | base | letters |
| − · × ÷ ± ∓ ⋅ | arithmetic | E–H | key (− ·), TeX, keypad (±) | base | core |
| ≠ ≤ ≥ ≈ | relations | E–H | TeX, key (≤ ≥), keypad | base | core |
| √ | roots | H | keypad, `√` key, TS | base | core |
| ∞ | intervals, limits | H | TeX, keypad | calculus | core |
| ′ ″ ‴ ⁗ | derivatives, primes, geometry | H–U | keypad (′), raw | base (′ ″) | core |
| … ⋯ | sequences | H | TeX | base | core |
| ← → ↔ ⇐ ⇒ ⇔ ↑ ↓ | functions, limits, logic | H–U | TeX (`\to` etc.), raw | base | core |
| a–z → 𝑎–𝑧, ℎ | variables | H | TS (`getMathItalicChar`) | base | letters |
| A–Z (upright) | variables, points, sets | H | key. TS **draws capitals upright**: U+1D434–1D44D are never used. | base | letters |
| a–z (upright) | named operators, macros | H–U | TS, for operator names. The names use only `acdefghijklmnoprstux`. | base | letters |
| α–ω, Α–Ω | trig, calculus, statistics | H | TeX, keypad (θ π Δ). TS draws them upright, not as math-italic Greek. | trig-geometry | greek-geometry |
| ϑ ϕ ϖ ϰ ϱ ϵ | variant Greek | U | raw (no `\var…` macros yet) | – | greek-geometry |
| ° ∠ △ ∥ ⊥ ∼ ≅ ≡ | geometry | H | TeX (`\perp`, `\parallel`), raw | trig-geometry | greek-geometry |
| ∡ ∦ ≃ ≢ ∴ ∵ ⌒ □ | geometry, proof | H | raw | – | greek-geometry |
| ̀ ́ ̂ ̃ ̅ ̇ ̈ ⃗ | accents | H (⃗ ̅), U | TeX `\hat` etc., TS `AccentMap` | base | accents |
| ̊ ̌ ⃖ ⃡ ⃐ ⃑ ̸ | more accents | U | planned | – | accents |
| ı ȷ 𝚤 𝚥 | dotless letters, for accents over i and j | U (î ĵ unit vectors, also H physics) | planned (#818). The `dtls` glyphs can't be reached because GSUB is dropped. | – | accents |
| ∫ ∬ ∭ ∑ ∏ | calculus | U (∑: H) | TeX, keypad, key (Limits) | calculus | calculus |
| ∂ ∇ ∮–∳ ∐ | calculus | U | keypad (∂), raw | calculus (not ∐) | calculus |
| ⋀ ⋁ ⋂ ⋃ ⨀ ⨁ ⨂ ⨄ ⨆ | big operators | U | raw, planned | – | calculus |
| ‖ ∘ ⊕ ⊗ ⊤ ⋮ ⋱ ⟨ ⟩ | linear algebra | U | TeX (`\circ`), raw | linear-algebra | linear-algebra |
| ⊖ ⊙ ⊺ ⋰ | linear algebra | U | raw | – | linear-algebra |
| ℕ ℤ ℚ ℝ ℂ ℍ ℙ | number sets | H–U | TeX (`\R` etc.) | sets-logic | sets-logic |
| ∈ ∉ ∋ ∌ ⊂ ⊃ ⊆ ⊇ ∪ ∩ ∅ | sets | H–U | TeX | sets-logic | sets-logic |
| ⊄ ⊅ ∖ ⊊ ⊋ ∣ ∤ ∁ | sets, number theory | U | raw | partly | sets-logic |
| ¬ ∀ ∃ ∄ ∧ ∨ | logic | U | raw | sets-logic | sets-logic |
| ⊢ ⊨ ⊻ | logic | U | raw | – | sets-logic |
| ⌈ ⌉ ⌊ ⌋ | floor and ceiling | H–U | raw | base | symbols |
| ∝ ∛ ∜ | other operators | H–U | raw | base (∝) | symbols |
| ≪ ≫ ≺ ≻ ≲ ≳ ≐ ≔ ≜ ≟ ⊑ ≇ ≰ … | more relations | U | raw | – | symbols |
| ∗ ⋆ † ‡ ⊎ ⊓ ⊔ ℓ ℏ ℘ ℵ ∎ | more operators and letterlike symbols | U | raw | – | symbols |
| ↦ ⟶ ⟹ ⟺ ⇌ ↪ ⇀ … (U+2195–21FF, 27F5–27FF) | more arrows, stretchy arrows | U (↦ ⇌: H) | raw, planned (milestone 16) | – | arrows |
| ⏞ ⏟ ⎴ ⎵ ⏜ ⏝ ⏠ ⏡ ‾ ̲ | over/under braces and bars | U | planned (milestone 16) | – | arrows |
| 𝐀–𝐳, 𝟎–𝟗 | bold, for vectors and matrices | U (H physics) | planned (`\mathbf`) | – | bold |
| 𝚨–𝛡 | bold Greek | U | planned (`\boldsymbol`) | – | alphabets |
| 𝑨–𝒛, 𝜜–𝝕 | bold italic | U | planned | – | alphabets |
| 𝒜–𝓏, ℬ ℰ …, 𝓐–𝔃 | script and bold script | U (rare) | planned (`\mathcal`) | – | alphabets |
| 𝔄–𝔷, ℭ ℌ …, 𝕬–𝖟 | fraktur and bold fraktur | U (rare) | planned (`\mathfrak`) | – | alphabets |
| 𝔸–𝕫, 𝟘–𝟡 | double-struck letters beyond the number sets | U (rare) | planned (`\mathbb`) | – | alphabets |
| 𝖠–𝙯, 𝝖–𝟉, 𝟢–𝟵 | the four sans-serif styles, sans Greek and sans digits | – (rare) | planned (`\mathsf`) | – | sans-mono |
| 𝙰–𝚣, 𝟶–𝟿 | monospace | – (rare) | planned (`\mathtt`) | – | sans-mono |

Characters that are emitted but not in any group: U+00AF, 02D9, 00A8 and 00B4, plus U+2062. These are only DOM text in the hidden MathML, never font glyphs, so no group needs them.

## 3. What the `MATH` size variants cost

This table compares each current group's size built normally with its size built without the `MATH` table. The difference is the size variants and assembly parts, plus a `MATH` table of about 0.15 KB.

| Group | STIX | LM | Penn |
|---|---|---|---|
| base | 31.3 → 20.0 (**36%**; 186 → 367 glyphs) | 31.9 → 21.3 (**33%**) | 38.3 → 20.3 (**47%**; 186 → 406 glyphs) |
| trig-geometry | 9.9 → 9.5 (4%) | 10.0 → 9.0 (10%) | 9.6 → 8.5 (11%) |
| calculus | 8.0 → 5.5 (31%) | 5.6 → 3.7 (34%) | 7.5 → 3.6 (52%) |
| linear-algebra | 5.2 → 4.0 (24%) | 4.1 → 2.4 (42%) | 5.6 → 2.8 (51%) |
| sets-logic | 5.6 → 5.4 (4%) | 4.0 → 3.8 (5%) | 5.5 → 5.2 (5%) |

The characters that pull in the most, by bytes added (`variants.py` lists them all):

- **STIX:** ⦃ ⦄ 3.5 each, { } 3.2, ⦅ ⦆ 2.9, ( ) 1.7, ⟦ ⟧ 1.4, [ ] 1.3, ⌈ ⌉ ⌊ ⌋ 1.0 each, ⟨ ⟩ 1.0.
- **LM:** { } 1.8, ( ) 1.4, ⟪ ⟫ and ⟮ ⟯ 1.3, ⏞ ⏟ 1.1, ⟦ ⟧ and [ ] 1.0, ⌈ ⌉ ⌊ ⌋ 0.85.
- **Penn:** { } 3.7, ( ) 3.4, ⟦ ⟧ 2.9, ⌈ ⌉ ⌊ ⌋ and [ ] 1.8, ⟨ ⟩ 1.5.

Some characters cost less than you might expect:

- **Big operators and integrals:** about 0.1–0.4 KB each in the static fonts, since they have one display variant.
- **Accents:** 0.2–0.9 KB each.
- **The 8 basic arrows:** 0.1–0.3 KB each.
- **√:** 0.3–0.45 KB.

**Delimiters are the cost.** `( ) [ ] { }` together add 6–10 KB to whichever group they're in. `⌈ ⌉ ⌊ ⌋` add another 3.4–7.5 KB, for characters that no macro or key can produce.

**Variable fonts:** PennVF subsets are about 2× Penn's, because of `gvar`. Somerville is incomplete:

- It has 6 of 55 Greek letters, no double-struck or script letters, and 1 of the 7 number sets.
- Each of its big operators and delimiters pulls in 23 glyphs, for 7–20 KB each. ∫ alone is about 20 KB.

So for Somerville, where the size variants live matters more than anything else in this report.

## 4. The proposals

The character sets behind each group are in `measure/charsets.py` and `measure/proposals.py`. The pages are made of the characters the typesetter actually draws (`PAGES` in `proposals.py`):

- **elementary:** `3 + 4 = 7`, `12 ÷ 3 = ?`, 25 %, $3.50, < and >.
- **high-school algebra:** the quadratic formula, f(x), |x − 3| ≤ 5, (−∞, 3], P(A), log, ln.
- **trigonometry:** sin θ, cos, tan, π, °, ∠ABC, △, ≅.
- **calculus:** lim_{x→0}, ∫, ∑, ∂, Δ, ε, δ, f′, ln.
- **linear algebra:** matrices, ⋯ ⋮ ⋱, 𝐯, x⃗, unit vectors with dotless letters, ‖v‖, ⟨u, v⟩, Aᵀ, ℝⁿ, det, λ.

Every page also loads group 0. "Requests" counts the subset files a page fetches, which all go out in one parallel batch.

### Current split, for comparison

| Group | Code points | STIX | LM | Penn | PennVF | Somer |
|---|---:|---:|---:|---:|---:|---:|
| `base` | 186 | 30.6 | 31.2 | 37.4 | 74.9 | 139.2 |
| `trig-geometry` | 57 | 9.7 | 9.8 | 9.4 | 18.5 | 11.1 |
| `calculus` | 14 | 7.8 | 5.5 | 7.3 | 13.7 | 100.6 |
| `linear-algebra` | 9 | 5.1 | 4.0 | 5.5 | 10.4 | 7.6 |
| `sets-logic` | 27 | 5.5 | 3.9 | 5.4 | 9.7 | 8.1 |

| Page | Requests | Groups | STIX | LM | Penn | PennVF | Somer |
|---|---:|---|---:|---:|---:|---:|---:|
| elementary | 1 | base | 30.6 | 31.2 | 37.4 | 74.9 | 139.2 |
| HS algebra | 2 | base, calculus (for ∞ only) | 38.4 | 36.6 | 44.7 | 88.6 | 239.8 |
| trigonometry | 2 | base, trig-geometry | 40.2 | 40.9 | 46.8 | 93.5 | 150.4 |
| calculus | 3 | base, trig-geometry, calculus | 48.1 | 46.4 | 54.1 | 107.1 | 251.0 |
| linear algebra | 4 | base, trig-geometry, linear-algebra, sets-logic | 50.8\* | 48.9\* | 57.6\* | 113.5\* | 166.0\* |

\* Can't render the page: bold 𝐮 𝐯 𝐱 and dotless 𝚤 𝚥 are in no group.

### A. Conservative: trim `base` and add groups for what's missing

`base` loses ⌈ ⌉ ⌊ ⌋ (to `sets-logic`) and gains the dotless letters, because the accents are already there. The 8 basic arrows stay in `base`. It keeps all of ASCII and math italic. Five groups are added: `arrows`, `over-under`, `symbols`, `bold` and `alphabets`.

| Group | Contents | Code points | STIX | LM | Penn | PennVF | Somer |
|---|---|---:|---:|---:|---:|---:|---:|
| `base` | all ASCII, − · × ÷ ± ∓ ⋅ ≠ ≤ ≥ ≈ … ⋯, √, ′ ″ ‴ ⁗, ∝, math italic, today's 9 accents, ı ȷ 𝚤 𝚥, ← → ↔ ⇐ ⇒ ⇔ ↑ ↓ | 188 | 29.2 | 30.3 | 34.7 | 70.0 | 138.6 |
| `trig-geometry` | Greek and variant Greek, geometry | 71 | 11.1 | 11.3 | 11.2 | 22.0 | 11.2 |
| `calculus` | ∞ ∂ ∇, integrals, ∑ ∏ ∐, big operators | 24 | 9.3 | 6.9 | 9.7 | 18.5 | 139.4 |
| `linear-algebra` | ‖ ∘ ⊕ ⊖ ⊗ ⊙ ⊤ ⊺ ⋮ ⋰ ⋱ ⟨ ⟩ | 13 | 5.2 | 4.1 | 5.7 | 10.8 | 7.6 |
| `sets-logic` | number sets, sets, logic, ⌈ ⌉ ⌊ ⌋ | 39 | 7.8 | 6.3 | 10.2 | 18.9 | 9.4 |
| `arrows` | U+2195–21FF, 27F5–27FF, ⤆ ⤇ | 117 | 12.3 | 16.8 | 14.3 | 31.9 | 42.8 |
| `over-under` | braces and bars, the other accents | 18 | 8.1 | 9.0 | 8.8 | 17.4 | 6.1 |
| `symbols` | more relations and operators, ∛ ∜ | 39 | 7.8 | 6.1 | 6.8 | 12.2 | 6.7 |
| `bold` | bold Latin and digits, bold Greek | 120 | 15.0 | 15.3 | 14.4 | 29.0 | 50.5 |
| `alphabets` | all other alphabets | 802 | 88.2 | 93.3 | 64.6 | 145.9 | 47.8 |

| Page | Requests | Groups | STIX | LM | Penn | PennVF | Somer |
|---|---:|---|---:|---:|---:|---:|---:|
| elementary | 1 | base | 29.2 | 30.3 | 34.7 | 70.0 | 138.6 |
| HS algebra | 2 | base, calculus | 38.5 | 37.2 | 44.4 | 88.5 | 278.0 |
| trigonometry | 2 | base, trig-geometry | 40.3 | 41.6 | 45.9 | 92.0 | 149.9 |
| calculus | 3 | base, trig-geometry, calculus | 49.6 | 48.5 | 55.5 | 110.6 | 289.2 |
| linear algebra | 5 | base, trig-geometry, linear-algebra, sets-logic, bold | 68.3 | 67.4 | 76.3 | 150.8 | 217.4 |

Every page can now render, but the totals barely change. Elementary pages still download about 30 KB. A single 𝒫 pulls in a 65–93 KB `alphabets` file.

### B. Fine-grained, by topic (20 groups)

| Group | Contents | Code points | STIX | LM | Penn | PennVF | Somer |
|---|---|---:|---:|---:|---:|---:|---:|
| `core` | space, digits, `+=<>.,:;!%?$'/*`, `( ) [ ] \|`, − · × ÷ ± ∓ ⋅ ≠ ≤ ≥ ≈ … ⋯, √, ∞, primes | 50 | 10.2 | 9.3 | 13.6 | 25.8 | 38.1 |
| `italic` | math italic A–Z, a–z, ℎ | 53 | 9.8 | 9.3 | 8.2 | 23.6 | 51.1 |
| `upright` | ASCII A–Z, a–z and rare ASCII | 62 | 10.1 | 8.9 | 8.7 | 16.5 | 45.7 |
| `delimiters` | { } ⌈ ⌉ ⌊ ⌋ ⟦ ⟧ | 8 | 9.9 | 6.0 | 12.3 | 24.2 | 12.0 |
| `greek` | | 55 | 9.9 | 9.1 | 8.8 | 17.4 | 11.1 |
| `geometry` | | 16 | 4.6 | 3.9 | 4.3 | 7.3 | 6.2 |
| `calculus` | ∂ ∇, integrals, ∑ ∏ ∐ | 14 | 7.9 | 5.4 | 7.4 | 13.8 | 111.6 |
| `big-operators` | | 9 | 4.8 | 3.0 | 4.0 | 7.0 | 31.8 |
| `linear-algebra` | | 13 | 5.2 | 4.1 | 5.7 | 10.8 | 7.6 |
| `sets` | number sets and sets | 26 | 5.6 | 4.3 | 5.3 | 9.7 | 8.1 |
| `logic` | | 9 | 3.9 | 2.4 | 3.0 | 4.7 | 6.1 |
| `arrows` | the 8 basic arrows | 8 | 4.6 | 3.8 | 3.8 | 7.0 | 13.9 |
| `arrows-extra` | | 117 | 12.3 | 16.8 | 14.3 | 31.9 | 42.8 |
| `accents` | accents, dotless letters | 21 | 6.2 | 6.3 | 6.1 | 11.6 | 8.3 |
| `over-under` | | 10 | 6.9 | 7.0 | 7.0 | 13.5 | 6.1 |
| `symbols` | | 40 | 7.9 | 6.3 | 6.9 | 12.4 | 6.7 |
| `bold` | bold Latin, digits and Greek | 120 | 15.0 | 15.3 | 14.4 | 29.0 | 50.5 |
| `double-struck` | | 62 | 8.8 | 6.4 | 6.7 | 14.3 | 6.1 |
| `script-fraktur` | | 224 | 36.8 | 36.9 | 23.9 | 31.2 | 6.1 |
| `other-alphabets` | bold italic, sans, mono | 516 | 47.9 | 52.7 | 38.6 | 60.5 | 47.8 |

| Page | Requests | Groups | STIX | LM | Penn | PennVF | Somer |
|---|---:|---|---:|---:|---:|---:|---:|
| elementary | 1 | core | 10.2 | 9.3 | 13.6 | 25.8 | 38.1 |
| HS algebra | 3 | core, italic, upright | 30.1 | 27.5 | 30.5 | 65.9 | 134.9 |
| trigonometry | 5 | + greek, geometry | 44.6 | 40.6 | 43.6 | 90.6 | 152.3 |
| calculus | 6 | core, italic, upright, greek, calculus, arrows | 52.5 | 45.8 | 50.5 | 104.2 | 271.5 |
| linear algebra | 8 | core, italic, upright, greek, linear-algebra, sets, accents, bold | 72.0 | 66.6 | 70.8 | 144.5 | 220.5 |

B gives the smallest elementary and HS pages. From trigonometry up, it is no smaller than the current split, because each extra file costs another 1.6–3.3 KB fixed overhead plus its share of the delimiters. Splitting `italic` from `upright` only pays off once `glyphGroupsForRow` is fixed (§6).

### C. Coarse: three groups

| Group | Contents | Code points | STIX | LM | Penn | PennVF | Somer |
|---|---|---:|---:|---:|---:|---:|---:|
| `school` | A's `base`, plus Greek, geometry, ∞, all accents, dotless letters, ⌈ ⌉ ⌊ ⌋ | 272 | 38.3 | 41.7 | 46.9 | 95.2 | 145.9 |
| `university` | calculus, big operators, linear algebra, sets and logic, more arrows, over/under, symbols, bold, double-struck | 419 | 47.5 | 57.0 | 58.6 | 122.1 | 223.8 |
| `alphabets` | bold italic, script, fraktur, sans, mono | 740 | 82.9 | 88.4 | 60.3 | 131.0 | 47.8 |

| Page | Requests | STIX | LM | Penn | PennVF | Somer |
|---|---:|---:|---:|---:|---:|---:|
| elementary, HS algebra, trigonometry | 1 | 38.3 | 41.7 | 46.9 | 95.2 | 145.9 |
| calculus, linear algebra | 2 | 85.7 | 98.7 | 105.5 | 217.3 | 369.7 |

C makes the fewest requests, and the files cache well across a site. But an elementary page pays about 25% more than today, and any `∫` costs about 50 KB.

### D. Preferred: a small core, letters together, topic groups and lazy alphabets (13 groups)

| Group | Contents | Code points | STIX | LM | Penn | PennVF | Somer |
|---|---|---:|---:|---:|---:|---:|---:|
| `core` | space, digits, `+=<>.,:;!%?$'/*`, `( ) [ ] { } \|`, − · × ÷ ± ∓ ⋅ ≠ ≤ ≥ ≈ … ⋯, √, ∞, ′ ″ ‴ ⁗, ← → ↔ ⇐ ⇒ ⇔ ↑ ↓ | 60 | 14.6 | 13.2 | 19.4 | 39.2 | 50.6 |
| `letters` | math italic A–Z, a–z, ℎ; upright A–Z, a–z; `\` | 106 | 15.6 | 15.6 | 13.6 | 26.5 | 91.2 |
| `greek-geometry` | Greek and variant Greek; ° ∠ ∡ △ ∥ ∦ ⊥ ∼ ≅ ≃ ≡ ≢ ∴ ∵ ⌒ □ | 71 | 11.1 | 11.3 | 11.2 | 22.0 | 11.2 |
| `accents` | 15 combining accents; ı ȷ 𝚤 𝚥 | 21 | 6.2 | 6.3 | 6.1 | 11.6 | 8.3 |
| `calculus` | ∂ ∇, ∫–∳, ∑ ∏ ∐, ⋀ ⋁ ⋂ ⋃ ⨀ ⨁ ⨂ ⨄ ⨆ | 23 | 9.2 | 6.7 | 9.5 | 18.2 | 138.6 |
| `linear-algebra` | ‖ ∘ ⊕ ⊖ ⊗ ⊙ ⊤ ⊺ ⋮ ⋰ ⋱ ⟨ ⟩ | 13 | 5.2 | 4.1 | 5.7 | 10.8 | 7.6 |
| `bold` | 𝐀–𝐳, 𝟎–𝟗 | 62 | 10.0 | 8.7 | 8.9 | 16.9 | 46.2 |
| `sets-logic` | ℂ ℍ ℕ ℙ ℚ ℝ ℤ, sets, ¬ ∀ ∃ ∄ ∧ ∨ ⊢ ⊨ ⊻ | 35 | 6.0 | 5.0 | 6.4 | 11.7 | 8.1 |
| `arrows` | the other arrows (U+2195–21FF, 27F5–27FF, ⤆ ⤇), over/under braces and bars | 127 | 15.8 | 22.2 | 19.5 | 42.9 | 42.8 |
| `symbols` | more relations and operators, ∝ ∛ ∜, ⌈ ⌉ ⌊ ⌋, `" # & @ ^ _ \` ~ -` | 53 | 10.5 | 8.5 | 11.8 | 21.5 | 9.0 |
| `alphabets` | bold Greek, bold italic, script and bold script, fraktur and bold fraktur, double-struck | 454 | 60.7 | 64.6 | 47.0 | 95.0 | 52.1 |
| `sans-mono` | the four sans styles, sans Greek and digits, monospace | 406 | 36.5 | 37.5 | 38.4 | 60.0 | 6.1 |

| Page | Requests | Groups | STIX | LM | Penn | PennVF | Somer |
|---|---:|---|---:|---:|---:|---:|---:|
| elementary | 1 | core | 14.6 | 13.2 | 19.4 | 39.2 | 50.6 |
| HS algebra | 2 | core, letters | 30.3 | 28.8 | 33.0 | 65.7 | 141.8 |
| trigonometry | 3 | core, letters, greek-geometry | 41.4 | 40.1 | 44.2 | 87.7 | 153.1 |
| calculus | 4 | core, letters, greek-geometry, calculus | 50.5 | 46.8 | 53.7 | 105.9 | 291.7 |
| linear algebra | 7 | core, letters, greek-geometry, accents, linear-algebra, bold, sets-logic | 68.8 | 64.2 | 71.3 | 138.7 | 223.2 |

**Phase 2 of D: delimiter size variants in their own subset.** `core` is built without the size variants of `( ) [ ] { } | √`, and a companion `big-delimiters` subset carries them, together with those of ⌈ ⌉ ⌊ ⌋ ⟨ ⟩ ‖ ⟦ ⟧ (§6 describes the code this needs).

| | STIX | LM | Penn | PennVF | Somer |
|---|---:|---:|---:|---:|---:|
| `core` without the variants | 7.6 | 6.4 | 7.4 | 14.7 | 26.1 |
| `big-delimiters` | 14.2 | 10.4 | 20.5 | 40.8 | 34.2 |

An elementary page then downloads 6–12 KB in the static fonts (25 KB in Somerville), about a quarter of today's. Pages with tall content inside delimiters or roots pay roughly what they pay now, plus one request.

## 5. The design questions

**ASCII.**

- **Everywhere:** digits, `+ = < > . ,` and `( ) [ ] |`.
- **Upright Latin letters** are drawn for:
  - named operators (sin, log, lim…), which use 20 lowercase letters;
  - macro names while you type them in the editor;
  - **every capital letter**, because `typesetAtom` italicizes only `[a-z]`.

  `\text` and `\mathrm` don't exist yet. So upright Latin is needed on almost every page that uses letters, which is why D puts it in `letters` with math italic. If the typesetter later italicizes capitals, which is the TeX convention and would make U+1D434–1D44D useful, upright A–Z could move to `symbols`.
- **Punctuation:**
  - `?` must be in group 0, since it's the missing-glyph mark.
  - `, . : ! % $ '` all appear in school math: coordinates, decimals, ratios, factorials, word problems and the apostrophe the editor doesn't convert. They are cheap: 13 characters cost about 1 KB.
  - `" # & @ ^ _ \` ~` and the hyphen are almost never drawn, so they go in `symbols`. The TeX parser turns `-` into −.
  - `\` is drawn before Macro nodes, so it goes with `letters`.

**Arrows.**

- **The 8 basic arrows** cost only 1.1–1.7 KB in total, and → appears in limits, functions and implications from high school on. Moving them out of group 0 would add a request to most H and U pages to save about 1 KB, so they stay in `core`.
- **The other ~120 arrows** (12–22 KB) go in `arrows`, together with the over/under braces and bars. Milestone 16 needs both, and stretchy arrows use the horizontal constructions of the same code points.

**Accents and the dotless letters.**

- Accents cost 3–4.5 KB beyond the fixed cost, half of it in their wide variants, and are mostly used at university, apart from x̄ and v⃗ in high-school statistics and physics. They form their own group, `accents`.
- The dotless letters ı ȷ 𝚤 𝚥 (0.4–0.6 KB) only ever appear under an accent, so they go in the same group. Then a page that uses accents makes exactly one extra request.
- **The typesetter must draw 𝚤 or 𝚥 itself** under an accent, because subsets drop GSUB, so `dtls` isn't available. `glyphGroupsForRow` must ask for them too.

**The other math alphabets.** Each alphabet is 6–13 KB and every file adds its fixed overhead, so they are grouped by how often they're used:

- **bold Latin and digits** (vectors and matrices; U, plus H physics): their own group, `bold`.
- **number sets:** they stay in `sets-logic`, which already holds ℝ etc.
- **the rest of double-struck, script, fraktur, bold italic and bold Greek** (rare, U): one `alphabets` group.
- **sans and monospace** (essentially unused in course math): `sans-mono`.

Splitting `alphabets` further, for example script on its own at 6–13 KB for 𝒫 and 𝓛, is cheap to do later. Its cost is only more files.

**Greek.**

- **Upright Greek**, which is what the typesetter draws today, goes in `greek-geometry`. If the typesetter switches to TeX-style math-italic Greek (U+1D6E2–1D71B, 10.5 KB in STIX against 9.9 KB), that block replaces upright Greek in the same group, and upright capitals stay.
- **Bold Greek** (𝛌 𝛍 for vectors and tensors) is rare at these levels, so it goes in `alphabets`, not `bold`. Putting it in `bold` would double that group (8.7–10 KB → 14.4–15.3 KB).

**Size-variant and assembly glyphs.** They are 33–47% of `base` and 31–52% of `calculus` and `linear-algebra`. Most of that is delimiters. Integrals and big operators are cheap in the static fonts and expensive in Somerville. D phase 1 handles them without code changes: the rare, expensive delimiters (⌈ ⌉ ⌊ ⌋, ⟦ ⟧) move out of group 0. Phase 2 moves all delimiter variants into a companion subset.

## 6. Code changes each proposal needs

**For all proposals:**

- Rewrite `glyph-groups.json` and rebuild `packages/fonts/subsets/` with `subset-fonts.py`. The build script doesn't need to change for A–D phase 1, since any partition works.
- Update the tests that name groups or list group contents: `opentype` `subsets.test.ts`, `combined-font.test.ts` and `woff.test.ts`; `typesetter` and `react` `glyph-groups.test.*`; `fonts.test.ts`.
- Changesets:
  - `@math-blocks/opentype`: `minor`, because group names are part of the API (`loadFontSubsets(['calculus'])`) and glyph-to-group membership changes.
  - `@math-blocks/fonts`: `minor`, because subset files are renamed or removed.
  - `@math-blocks/typesetter`: `patch` or `minor`, depending on the `glyphGroupsForRow` change.
- Comments and doc strings that say "base" (`loader.ts`, `combined-font.ts`, `glyph-groups.ts`) need updating when group 0 is renamed, as in B, C and D. The behavior already comes from `glyphGroups[0]`.

**New characters need input paths and typesetter mapping before their groups matter:**

- `\mathbf` and the other alphabet commands in `tex`, plus a style mapping like `getMathItalicChar`.
- `extraChars` must emit the mapped characters.
- Dotless 𝚤 and 𝚥 under accents (#818): `typesetAccent` swaps them in, and `extraChars` for an Accent node adds them.
- New macros for the arrows, relations and Greek variants.

None of this depends on the split, but D's group names give each feature an obvious place.

**Per proposal:**

- **A:** data only.
- **B:** `glyphGroupsForRow` must stop asking for both `x` and 𝑥 for every lowercase letter. Otherwise every page with a variable also loads `upright`, which hides most of B's benefit. To fix it, pass the operator list (`context.operators`) into `glyphGroupsForRow` and run the same `findSequencePositions` matching that `typeset.ts` uses. This also fixes over-fetching for the multi-character `'sin'` char values.
- **C:** data only.
- **D, phase 1:** data only. `letters` keeps math italic and upright Latin together, so the `extraChars` issue doesn't arise.
- **D, phase 2 (companion subset for the variants):**
  - `glyph-groups.json`: a group kind such as `"variantsOf": [code points]`, exempt from the one-group-per-code-point check in both `load_groups()` and `glyph-groups.ts`.
  - `subset-fonts.py`:
    - for the main group, remove those characters' entries from `MathVariants` before subsetting, so no variants are pulled in;
    - for the companion, subset the same code points with the `MATH` closure, keeping the base glyphs so its `cmap` can map code points.
  - `combined-font.ts`: `get{Vert,Horiz}GlyphConstruction(glyph)` maps the glyph back to its code point, which needs a reverse `cmap` on `Font`. If the companion is loaded, it returns the companion's construction, offset by the companion's slot. If not, it throws `GlyphGroupNotLoadedError` rather than returning `null`, so a missing companion can't silently draw small delimiters.
  - `glyphGroupsForRow`: ask for `big-delimiters` when a Delimited, Root or Table node contains tall content (Frac, Limits, Table, Root, or a nested tall Delimited). The simpler alternative is to ask whenever such a node exists.

**Optional, for any proposal with many groups:** cut the fixed cost of each subset. This would save up to 3 KB per extra file in STIX and matters most for B and D.

- Drop the long license text, name ID 13, from every subset but group 0. The license files ship in the npm package. **This is a licensing decision for the maintainer.**
- Check why STIX's empty CFF is 1.2 KB.

## 7. Trade-offs and recommendation

| | Elementary (STIX / Penn) | HS algebra | Trigonometry | Calculus | Linear algebra | Groups | Code |
|---|---|---|---|---|---|---:|---|
| current | 30.6 / 37.4, 1 req | 38.4 / 44.7, 2 | 40.2 / 46.8, 2 | 48.1 / 54.1, 3 | can't render | 5 | – |
| A | 29.2 / 34.7, 1 | 38.5 / 44.4, 2 | 40.3 / 45.9, 2 | 49.6 / 55.5, 3 | 68.3 / 76.3, 5 | 10 | data |
| B | **10.2 / 13.6**, 1 | **30.1 / 30.5**, 3 | 44.6 / 43.6, 5 | 52.5 / 50.5, 6 | 72.0 / 70.8, 8 | 20 | data + `glyphGroupsForRow` |
| C | 38.3 / 46.9, 1 | 38.3 / 46.9, 1 | 38.3 / 46.9, **1** | 85.7 / 105.5, 2 | 85.7 / 105.5, 2 | 3 | data |
| D | 14.6 / 19.4, 1 | 30.3 / 33.0, 2 | 41.4 / 44.2, 3 | 50.5 / 53.7, 4 | 68.8 / 71.3, 7 | 13 | data |
| D, phase 2 | ~7.6 / 7.4, 1 | ~37 / 41, 3 | ~49 / 53, 4 | ~58 / 62, 5 | ~76 / 80, 8 | 14 | + companion support |

The D phase 2 figures are estimates: D's numbers with phase 2's `core` swapped in, plus `big-delimiters` on every page except the elementary one. Pages with no tall content inside delimiters would skip `big-delimiters` and save 10–20 KB.

**Recommendation in this section: D.** §8 revises it to D3, after testing more topics.

- It halves the elementary page, cuts high-school algebra by about 20–25%, and keeps trigonometry and calculus within about 2.5 KB of today. It costs one or two more requests, which load in parallel.
- It's the only data-only proposal under which every page in the inventory can render.
- It needs no code change beyond the data, the rebuild and the tests.
- Group 0 is limited to what every page needs, so later features don't grow it: new alphabets, milestone 16's arrows and braces, and the dotless letters each have a group already.
- When the variable fonts arrive, do phase 2. Somerville's delimiters and big operators cost 7–20 KB each, so lazily loaded variants make the most difference there.

C suits a site that values caching and few requests above first-page size. B is worth it only together with the `glyphGroupsForRow` fix and the smaller per-file overhead, and even then it loses to D from trigonometry up.

Typesetter questions that would change the groups:

1. Should capitals be drawn in math italic? If so, upright A–Z can move out of `letters`.
2. Should lowercase Greek be drawn in math italic? If so, the italic Greek block replaces upright Greek in `greek-geometry`.
3. Should named-operator matching prefer the longest match, so `sinh` isn't drawn as "sin" + ℎ? (The inventory agent read this from the code and didn't run it.) This doesn't affect the split.

## 8. Geometry, statistics, logic and number systems

Six more pages, also in `PAGES` in `measure/proposals.py`:

- **geometry (H):** ∠ABC, △, ≅, ∼, ∥, ⊥, °, π, √, ∴, segment A̅B̅ (overline), ray A⃗B (U+20D7), line A⃡B (U+20E1), arc ⏜ (U+23DC).
- **statistics (H–U):** x̄ (U+0305), p̂ (U+0302), σ, μ, ∑, √, ±, ≈, n!, P(A | B), P(A ∩ B), A′, X ∼ N.
- **logic, truth tables (H):** p ∧ q, ¬p, p → q, p ↔ q, T, F.
- **logic and proof (U):** ∀n ∈ ℤ, ∃, ⇒, ⇔, ≡ (mod), ∴, ⊕ (xor).
- **number systems (H):** ℕ ⊂ 𝕎 ⊂ ℤ ⊂ ℚ ⊂ ℝ ⊂ ℂ, 𝕀 (irrationals), √2 ∉ ℚ, π, a + bi, {…}.
- **functions (H):** f : ℝ → ℝ, x ∈ ℝ, {x | x ≥ 0}, (−∞, ∞), f ∘ g.

### It does change things

Under D, these pages fall between groups:

- **geometry** needs `accents` for the segment and ray, and `arrows` (15–22 KB) for the single arc ⏜: 5 requests, 63–70 KB.
- **statistics** needs `accents` for x̄, `calculus` for ∑ and `sets-logic` for ∩ ∪: 6 requests.
- **logic and proof** needs `greek-geometry` for ∴ ≡ and `linear-algebra` for ⊕.
- **functions** needs `sets-logic` for ∈ ℝ and `linear-algebra` for ∘.

All of these symbols are cheap. Added to an existing group, each set costs:

| Characters | STIX | LM | Penn |
|---|---:|---:|---:|
| ℕ 𝕎 ℤ ℚ ℝ ℂ ℍ ℙ 𝕀 | 0.9 | 0.9 | 1.3 |
| ∈ ∉ | 0.4 | 0.45 | 0.65 |
| ∩ ∪ ⊂ ⊆ ∅ | 0.45 | 0.55 | 0.75 |
| ∑ ∏ | 0.4 | 0.45 | 0.55 |
| ≡ ∴ ∵ ∼ | 0.3 | 0.55 | 0.8 |
| ¬ ∧ ∨ ∀ ∃ | 0.25 | 0.3 | 0.5 |
| ̀ ́ ̂ ̃ ̅ ̇ ̈ ⃗ ⃡ and ı ȷ 𝚤 𝚥 | 1.65 | 2.8 | 2.8 |
| ⏜ ⏝ | 0.9 | 1.5 | 1.3 |

(KB, measured by `measure/moves.py`.) That's far less than the 1.6–3.3 KB fixed cost of loading one more file.

### D3: one high-school `algebra` layer

D3 differs from D in five ways:

- **`algebra` replaces `letters`.** On top of the letters it has:
  - `{ }`;
  - the number sets ℕ 𝕎 ℤ ℚ ℝ ℂ ℍ ℙ 𝕀;
  - ∈ ∉ ∩ ∪ ⊂ ⊆ ∅;
  - ∑ ∏;
  - ≡ ∴ ∵ ∼ ∘;
  - ¬ ∧ ∨ ∀ ∃.
- **`greek-geometry` also takes:**
  - the common accents ̀ ́ ̂ ̃ ̅ ̇ ̈ ⃗ ⃡;
  - the dotless letters;
  - the arcs ⏜ ⏝.

  Accents mostly appear on the same pages as Greek: geometry, statistics, linear algebra and physics.
- **The `accents` group is gone.** The rarer accents move to `symbols`.
- **`sets-logic` keeps only university material:** ∋ ∌ ∖ ⊃ ⊇ ⊄ ⊅ ⊊ ⊋ ∣ ∤ ∁ ∄ ⊢ ⊨ ⊻.
- **`{ }` move from `core` to `algebra`.** Their size variants make them the most expensive characters in `core`: 3.3 KB in STIX, 1.9 KB in LM, 3.9 KB in Penn, 9.0 KB in PennVF and 4.6 KB in Somerville. Elementary pages almost never use them, and the pages that do (set-builder notation, piecewise functions, listing sets) load `algebra` anyway. An elementary page that does type `{` makes one more request.

`measure/proposals.py` also has D2, which puts the common accents in `algebra` instead. That makes high-school algebra 1.6–2.8 KB bigger and everything else about 0.3 KB smaller.

| Group | Code points | STIX | LM | Penn | PennVF | Somer |
|---|---:|---:|---:|---:|---:|---:|
| `core` | 58 | 11.3 | 11.4 | 15.5 | 30.2 | 46.0 |
| `algebra` | 136 | 21.8 | 20.8 | 22.1 | 45.1 | 126.2 |
| `greek-geometry` | 82 | 13.9 | 15.6 | 14.8 | 29.2 | 13.3 |
| `calculus` | 21 | 8.8 | 6.4 | 9.0 | 17.1 | 111.9 |
| `linear-algebra` | 12 | 5.2 | 4.1 | 5.7 | 10.6 | 7.6 |
| `bold` | 62 | 10.0 | 8.7 | 8.9 | 16.9 | 46.2 |
| `sets-logic` | 16 | 4.8 | 3.7 | 4.5 | 7.5 | 6.8 |
| `arrows` | 125 | 15.1 | 20.7 | 18.2 | 40.4 | 42.8 |
| `symbols` | 61 | 11.6 | 10.3 | 13.4 | 24.8 | 9.0 |
| `alphabets` | 452 | 60.6 | 64.5 | 46.7 | 94.4 | 52.1 |
| `sans-mono` | 406 | 36.5 | 37.5 | 38.4 | 60.0 | 6.1 |

### Every page under every proposal

Each cell gives STIX KB / Penn KB, then the number of requests. \* marks a page that can't render, because some of its characters are in no group.

| Page | current | A | B | C | D | D2 | D3 |
|---|---|---|---|---|---|---|---|
| elementary arithmetic | 30.6 / 37.4, 1 | 29.2 / 34.7, 1 | 10.2 / 13.6, 1 | 38.3 / 46.9, 1 | 14.6 / 19.4, 1 | 14.6 / 19.4, 1 | 11.3 / 15.5, 1 |
| high-school algebra | 38.4 / 44.7, 2 | 38.5 / 44.4, 2 | 30.1 / 30.5, 3 | 38.3 / 46.9, 1 | 30.3 / 33.0, 2 | 34.6 / 40.3, 2 | 33.1 / 37.7, 2 |
| trigonometry | 40.2 / 46.8, 2 | 40.3 / 45.9, 2 | 44.6 / 43.6, 5 | 38.3 / 46.9, 1 | 41.4 / 44.2, 3 | 46.5 / 52.1, 3 | 47.0 / 52.5, 3 |
| calculus | 48.1 / 54.1, 3 | 49.6 / 55.5, 3 | 52.5 / 50.5, 6 | 85.7 / 105.5, 2 | 50.5 / 53.7, 4 | 55.3 / 61.1, 4 | 55.8 / 61.5, 4 |
| linear algebra | 50.8 / 57.6, 4\* | 68.3 / 76.3, 5 | 72.0 / 70.8, 8 | 85.7 / 105.5, 2 | 69.1 / 71.8, 7 | 61.6 / 66.7, 5 | 62.2 / 67.1, 5 |
| geometry | 40.2 / 46.8, 2\* | 48.4 / 54.7, 3 | 57.7 / 56.7, 7 | 85.7 / 105.5, 2 | 63.4 / 69.7, 5 | 46.5 / 52.1, 3 | 47.0 / 52.5, 3 |
| statistics | 53.6 / 59.5, 4 | 57.4 / 65.8, 4 | 64.3 / 62.4, 8 | 85.7 / 105.5, 2 | 63.0 / 66.6, 6 | 46.5 / 52.1, 3 | 47.0 / 52.5, 3 |
| logic: truth tables | 36.1 / 42.7, 2 | 36.9 / 45.0, 2 | 38.6 / 37.2, 5 | 85.7 / 105.5, 2 | 36.6 / 39.9, 3 | 34.6 / 40.3, 2 | 33.1 / 37.7, 2 |
| logic and proof | 50.8 / 57.6, 4\* | 53.3 / 61.9, 4 | 54.0 / 52.6, 8 | 85.7 / 105.5, 2 | 52.9 / 56.8, 5 | 39.7 / 46.0, 3 | 38.3 / 43.3, 3 |
| number systems | 45.7 / 52.1, 3\* | 136.2 / 120.7, 4 | 54.2 / 54.9, 6 | 85.7 / 105.5, 2 | 47.7 / 51.0, 4 | 46.5 / 52.1, 3 | 47.0 / 52.5, 3 |
| functions | 49.0 / 55.6, 4 | 51.5 / 60.4, 4 | 45.3 / 49.0, 6 | 85.7 / 105.5, 2 | 41.8 / 45.6, 4 | 34.6 / 40.3, 2 | 33.1 / 37.7, 2 |

The D figures here include a small fix: 𝕎 and 𝕀 moved from `alphabets` to `sets-logic`. That adds 0.3 KB to the D linear-algebra page compared with §4.

**D3 against D:**

- **Better:**
  - elementary arithmetic: −3.3 KB in STIX, −3.9 KB in Penn, because `{ }` moved out of `core`;
  - geometry: −17 KB, 2 fewer requests;
  - statistics: −14 to −16 KB, 3 fewer;
  - logic and proof: −14 KB, 2 fewer;
  - functions: −8 to −9 KB, 2 fewer;
  - linear algebra: −5 to −7 KB, 2 fewer.
- **Worse:**
  - high-school algebra: +2.8 KB in STIX, +4.7 KB in Penn;
  - trigonometry and calculus: +5 to +8 KB.
- **No page needs more than 5 requests**, against 7 under D.

The trig and calculus increase is the price of one shared high-school layer. Those pages now also download the set, logic and accent symbols other high-school pages use. Across a site the files are cached, so a student who has visited any high-school page has `algebra` already.

**Somerville caveat:** its ∑ and ∏ cost 11–15 KB each, so in Somerville `algebra` is 122 KB. For that font, keep ∑ ∏ in `calculus`, or do phase 2 first, which moves their variants into the companion subset.

### Where the number sets go

**ℕ 𝕎 ℤ ℚ ℝ ℂ go in `algebra`, with ∈ ∉ ⊂ ⊆**, along with ℍ ℙ 𝕀.

- **Level:**
  - Classifying numbers into natural, whole, integer, rational, irrational and real is taught around grades 8–9.
  - `x ∈ ℝ`, domains and set-builder notation are standard in high-school functions.
  - ℂ arrives with complex roots in Algebra 2.

  They're high-school material, not university.
- **Pages:** they almost always appear next to variables, so `algebra` already has to be loaded. An elementary page never pays for them.
- **Cost:** all nine together are 0.9–1.3 KB in the static fonts.

They don't belong in `core`, because elementary pages would pay for them. In `sets-logic` they would cost high-school pages an extra request for about 1 KB of glyphs.

**Whole numbers need 𝕎 U+1D54E**, which some curricula use. Like 𝕀 U+1D540, it sits in the Mathematical Alphanumeric Symbols block, not with ℕ ℤ ℚ ℝ ℂ in Letterlike Symbols. So:

- today it's in no group;
- under A it lands in the 65–93 KB `alphabets` group, which is why A's number-systems page is 121–141 KB;
- D3 lists 𝕎 and 𝕀 explicitly with the other number sets.

All static fonts and Pennstander VF have all nine. Somerville has only ℚ.

**Code needed:** none beyond the data for the glyph groups. The TeX macros `\N \Z \Q \R \C` already exist. `\W` (𝕎) and `\I` (𝕀) would be new macros, and `\mathbb{…}` would map to the same code points.
