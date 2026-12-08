"""Rewrite the README's Catalogue section from shaders/index.js order, each file's
name/family/tagline, and dev/timings.json.  Run from shader-gallery:  python dev/build_catalogue.py
"""
import json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
timings = json.loads((ROOT / 'dev' / 'timings.json').read_text(encoding='utf8'))
order = re.findall(r"from '\./([\w-]+)\.js'", (ROOT / 'shaders' / 'index.js').read_text(encoding='utf8'))

def field(src, key):
    m = re.search(key + r"""\s*:\s*(['"`])(.*?)(?<!\\)\1""", src, re.S)
    return m.group(2).replace("\\'", "'").replace('\\"', '"') if m else '?'

out, family = [], None
for n, sid in enumerate(order, 1):
    src = (ROOT / 'shaders' / f'{sid}.js').read_text(encoding='utf8')
    fam = field(src, 'family')
    if fam != family:
        out.append(f'\n### {fam}\n\n| # | Shader | Look | ms | File |\n|---|---|---|---|---|')
        family = fam
    ms = timings['ms'].get(sid)
    cost = '?' if not ms else f'{ms[0]:.2f}' + (f' ({ms[1]:.2f} with feedback)' if len(ms) > 1 else '')
    out.append(f"| {n} | {field(src, 'name')} | {field(src, 'tagline').replace('|', '/')} | {cost} | `{sid}.js` |")

section = f"""## Catalogue

{len(order)} shaders. Cost is GPU ms per frame at 1920×1080 with 4× MSAA in the gallery scene, from one
check-page run on an RTX 4060 Ti ({timings['date']}) with other GPU work going on, so read them as relative;
quieter runs measured about a third lower. Cube-map shaders also list their cost with the feedback source on.
Raw numbers: `dev/timings.json`. Each file's `concepts` field lists the ideas it mixes.
{chr(10).join(out)}

"""
readme = (ROOT / 'README.md').read_text(encoding='utf8')
a, b = readme.index('## Catalogue'), readme.index('## Too slow, set aside')
(ROOT / 'README.md').write_text(readme[:a] + section + readme[b:], encoding='utf8')
print(f'{len(order)} shaders written to the catalogue')
