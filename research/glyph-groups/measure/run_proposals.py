import json, sys
from fontmeasure import woff_size
from proposals import PROPOSALS, PAGES
fonts = sys.argv[1:] or ['STIX', 'LM', 'Penn']
res = {}
for pname, groups in PROPOSALS.items():
    seen = {}
    for g, cps in groups:
        for c in cps:
            assert c not in seen or seen[c] == g, (pname, hex(c), seen.get(c), g)
            seen[c] = g
    sizes = {g: {fk: woff_size(fk, sorted(set(cps)))[0] for fk in fonts} for g, cps in groups}
    pages = {}
    for page, chars in PAGES.items():
        need = [groups[0][0]] + [g for g, cps in groups[1:] if set(cps) & set(chars)]
        missing = sorted(set(chars) - set(seen))
        pages[page] = {'groups': need, 'missing': [hex(c) for c in missing],
                       'bytes': {fk: sum(sizes[g][fk] for g in need) for fk in fonts}}
    res[pname] = {'sizes': sizes, 'pages': pages, 'ncp': {g: len(set(c)) for g, c in groups}}
    print(pname, file=sys.stderr)
json.dump(res, open('proposals-%s.json' % '-'.join(fonts), 'w'), indent=1, ensure_ascii=False)
