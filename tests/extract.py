import re, json, sys
from html.parser import HTMLParser
CJK = re.compile(r'[一-鿿]')
out = {}
def add(s, where):
    s = s.strip()
    if s and CJK.search(s): out.setdefault(s, set()).add(where)
# HTML text nodes + attributes
class P(HTMLParser):
    def handle_data(self, d):
        if CJK.search(d): add(re.sub(r'\s+', ' ', d), 'html')
    def handle_starttag(self, tag, attrs):
        for k, v in attrs:
            if k in ('placeholder', 'title') and v and CJK.search(v): add(v, 'html-attr')
P().feed(open('sidepanel.html').read())
# JS string literals (skip model-prompt sections in api.js)
for f in ['sidepanel.js','features.js','video.js','background.js','content.js','lib/api.js','lib/config.js','lib/backup.js','lib/image.js','lib/seeds.js']:
    src = open(f).read()
    if f == 'lib/api.js':
        # drop the long model-instruction templates
        for fn in ['function reversePrompt', 'const POSE_PROMPT', 'function videoPrompt']:
            i = src.find(fn)
            if i >= 0:
                j = src.find('`;', i)
                src = src[:i] + src[j+2:]
        for marker in ['const prompt = `你是资深的 AI 生图提示词工程师和电商视觉策划', 'const prompt = `下面是从网页上收集的', 'const prompt = `你是资深的 AI 生图提示词工程师。下面每一组']:
            i = src.find(marker)
            if i >= 0:
                j = src.find('`;', i); src = src[:i] + src[j+2:]
    src = re.sub(r'//[^\n]*', '', src)
    for m in re.finditer(r'"((?:[^"\\\n]|\\.)*)"|\'((?:[^\'\\\n]|\\.)*)\'|`((?:[^`\\]|\\.)*)`', src, re.S):
        s = m.group(1) or m.group(2) or m.group(3) or ''
        if CJK.search(s): add(s, f)
print(len(out))
json.dump({k: sorted(v) for k, v in out.items()}, open('/home/claude/test/strings.json','w'), ensure_ascii=False, indent=0)
by = {}
for k, v in out.items():
    for w in v: by[w] = by.get(w, 0) + 1
print(by)
print(sum(len(k) for k in out))
