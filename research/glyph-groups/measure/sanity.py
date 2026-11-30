import json, sys
from fontmeasure import *
g = json.load(open(REPO+'/packages/opentype/src/glyph-groups.json'))['groups']
for fk in ['STIX','LM','Penn','PennVF','Somer']:
    row=[]
    for grp in g:
        cps = parse_cps(grp['codePoints'].keys())
        s,n = woff_size(fk,cps); s2,n2 = woff_size(fk,cps,True)
        row.append(f"{grp['name']}={s} ({n}g) noMATH={s2} ({n2}g)")
    print(fk, ' | '.join(row)); sys.stdout.flush()
