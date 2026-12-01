import fs from "fs";
const m = await import("/tmp/i18n.mjs"); m.setLang("en");
const d = JSON.parse(fs.readFileSync("/home/claude/test/segs.json"));
const skip = /^(\d\.|"|await |const |if |try |frameMethod|id: |importCurrent|task\.|updateTask|\}\)|: ""|console|throw|JSON 格式|你是|只输出|分镜尽量|分镜最多|要求：|画面主体是|姿势参考：人物|色卡参考：|第 \{x\} 张参考图只用作|\{x\}参考图是|画面风格与场景|以参考图中|干净简约|参照风格|\{x\}\/备份|3\. 分镜)/;
const miss = [];
for (const s of [...d.static, ...d.dyn]) {
  if (skip.test(s)) continue;
  const probe = s.replace(/\{x\}/g, "7");
  if (m.tr(probe) === probe) miss.push(s);
}
console.log(miss.length); console.log(miss.join("\n"));
