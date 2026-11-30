"""Print the Markdown size and per-page tables for research/glyph-groups.md."""
import json, sys
fonts = ['STIX', 'LM', 'Penn', 'PennVF', 'Somer']
r = json.load(open('proposals-%s.json' % '-'.join(fonts)))
K = lambda b: f'{b/1024:.1f}'
for p, v in r.items():
    print(f'\n#### {p}\n')
    print('| Group | Code points | ' + ' | '.join(fonts) + ' |')
    print('|---|---:|' + '---:|' * len(fonts))
    for g, s in v['sizes'].items():
        print(f'| `{g}` | {v["ncp"][g]} | ' + ' | '.join(K(s[f]) for f in fonts) + ' |')
    tot = {f: sum(s[f] for s in v['sizes'].values()) for f in fonts}
    print('| **all** | | ' + ' | '.join(K(tot[f]) for f in fonts) + ' |')
    print('\n| Page | Requests | Groups | ' + ' | '.join(fonts) + ' |')
    print('|---|---:|---|' + '---:|' * len(fonts))
    for pg, d in v['pages'].items():
        miss = ' (missing: ' + ', '.join(d['missing']) + ')' if d['missing'] else ''
        print(f'| {pg} | {len(d["groups"])} | ' + ', '.join(f'`{g}`' for g in d['groups']) + miss + ' | '
              + ' | '.join(K(d['bytes'][f]) for f in fonts) + ' |')
