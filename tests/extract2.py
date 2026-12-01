import re, json
CJK = re.compile(r'[一-鿿]')
data = json.load(open('/home/claude/test/strings.json'))
static, dyn = set(), set()
for lit, where in data.items():
    if where == ['lib/seeds.js']: continue
    s = re.sub(r'\$\{(?:[^{}]|\{[^{}]*\})*\}', '{x}', lit)       # template vars
    s = s.replace('\\n', '\n')
    for seg in re.split(r'<[^>]+>', s):                           # split by tags
        for line in seg.split('\n'):
            line = re.sub(r'\s+', ' ', line).strip()
            if not CJK.search(line): continue
            (dyn if '{x}' in line else static).add(line)
print(len(static), len(dyn))
json.dump({"static": sorted(static), "dyn": sorted(dyn)}, open('/home/claude/test/segs.json','w'), ensure_ascii=False, indent=0)
