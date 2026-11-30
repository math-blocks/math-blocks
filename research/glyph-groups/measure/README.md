# Glyph-group measurement scripts

These scripts produced the numbers in `../../glyph-groups.md`. They build each candidate subset with `subset_font()` from `scripts/subset-fonts.py`, so the options and renaming match the real build, and they record the WOFF size.

`subset_font()` and variable-font support come from PR #1062. Until it merges, save that branch's script next to these files:

    git fetch origin feature/1040-subset-variable-fonts
    git show origin/feature/1040-subset-variable-fonts:scripts/subset-fonts.py \
      > research/glyph-groups/measure/subset_fonts_pr.py
    pip install -r scripts/requirements.txt

Then run these from this folder:

- `python3 sanity.py`: the current groups, built with and without the `MATH` table.
- `python3 variants.py STIX LM Penn`: each character that has size variants or assembly parts, the glyphs it pulls in, and the bytes they add. Writes `variants.json`.
- `python3 blocks.py STIX LM Penn`: building blocks such as alphabets and arrow ranges, measured on their own.
- `python3 run_proposals.py STIX LM Penn PennVF Somer`, then `python3 tables.py`: the proposals' group sizes and per-page downloads. The groups are in `proposals.py`, built from `charsets.py`.
- `python3 moves.py STIX LM Penn`: the cost of adding small sets of characters, such as the number sets or ∑ ∏, to each D group.
- `python3 variants_split.py STIX LM Penn PennVF Somer`: proposal D phase 2, `core` without the delimiters' size variants plus the `big-delimiters` companion.

Font keys: STIX, LM (Latin Modern), Penn, PennVF and Somer (Somerville), from `assets/`.
