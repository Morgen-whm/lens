import fs from "fs";
const m = await import("/tmp/i18n.mjs"); m.setLang("en");
const files = ["sidepanel.js","features.js","video.js","background.js","lib/config.js","lib/backup.js","lib/db.js","lib/image.js","sidepanel.html"];
const out = new Map();
for (const f of files) {
  const lines = fs.readFileSync("/home/claude/lens/"+f, "utf8").split("\n");
  lines.forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, "").replace(/<!--.*?-->/g, "");
    if (/console\.(warn|log|error)/.test(code)) return;
    for (const frag of code.split(/["`$<>{}]|\?\s|\s:\s|\+/)) {
      const s = frag.trim().replace(/^[,;)(]+|[,;(]+$/g, "").trim();
      if (!/[\u4e00-\u9fff]/.test(s)) continue;
      if (m.tr(s) !== s) continue;
      if (!out.has(s)) out.set(s, `${f}:${i+1}`);
    }
  });
}
console.log(out.size);
for (const [s, w] of out) console.log(w.padEnd(22), s);
