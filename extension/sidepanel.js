import { DEFAULT_SETTINGS, DEFAULT_GEN_MODELS, DEFAULT_REVERSE_MODELS, getSettings, saveSettings, getTasks, uid, guessGenModelConfig } from "./lib/config.js";
import { getLang } from "./lib/i18n.js";
const LOCALE = () => (getLang() === "en" ? "en-US" : "zh-CN");
import { normalizeImage, toLineArt } from "./lib/image.js";
import { dimsList, findModel, providerOf, hasKey, PROVIDERS } from "./lib/api.js";
import { initFeatures } from "./features.js";
import { initVideo } from "./video.js";
import { setLang, startAutoTranslate, t } from "./lib/i18n.js";
import { exportBackup, readBackup, importBackup, summarize } from "./lib/backup.js";
import { listReverses, getReverseImage, deleteReverses, clearReverses, getBlob } from "./lib/db.js";

const $ = sel => document.querySelector(sel);
const $$ = sel => [...document.querySelectorAll(sel)];

function dimRows(result) {
  return dimsList(result).map(d =>
    `<div class="dim"><b>${esc(d.name)}</b><p>${esc(d.value)}</p><span class="dim-btns"><button class="copy" data-copy="${esc(d.value)}">复制</button><button class="copy" data-kw="${esc(d.value)}" data-kwdim="${esc(d.name)}" title="收藏到关键词库">＋词</button></span></div>`
  ).join("");
}

// 新功能模块（批量、变体、抽卡、素材库）注册的回调
let hooks = {};
let videoHooks = {};
const STATUS_TEXT = {
  submitting: "提交中", submitted: "排队中", pending: "排队中", processing: "生成中",
  completed: "已完成", failed: "失败", cancelled: "已取消"
};

let settings = { ...DEFAULT_SETTINGS };
let capture = null;
let tasks = [];
let products = [];
let palettes = [];   // 色卡册
let pose = null;     // 当前姿势参考图

const ui = {
  mode: "remake",
  promptDirty: false,
  lastFilledKey: null,
  editingProductId: null,
  pImages: [] // 产品表单里待保存的图片 [{dataUrl, thumb}]
};

// ---------------- 工具 ----------------

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.add("hidden"), 2200);
}

async function copy(text, label = "已复制") {
  try { await navigator.clipboard.writeText(text); toast(label); }
  catch { toast("复制失败"); }
}

function showError(sel, msg) {
  const el = $(sel);
  if (!msg) { el.classList.add("hidden"); el.textContent = ""; return; }
  el.textContent = msg;
  el.classList.remove("hidden");
}

function send(msg) {
  return new Promise(resolve => chrome.runtime.sendMessage(msg, res => {
    if (chrome.runtime.lastError) resolve({ error: chrome.runtime.lastError.message });
    else resolve(res || {});
  }));
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function lightbox(src) {
  const box = document.createElement("div");
  box.className = "lightbox";
  box.innerHTML = `<img src="${esc(src)}">`;
  box.onclick = () => box.remove();
  document.body.appendChild(box);
}

function genModelCfg() {
  const id = $("#genModel")?.value || settings.genModel;
  return settings.genModels.find(m => m.id === id) || settings.genModels[0];
}

function currentProduct() {
  return products.find(p => p.id === $("#productSelect").value) || null;
}

// ---------------- 标签页切换 ----------------

function gotoTab(name) {
  $$(".tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  $$(".tab").forEach(t => t.classList.toggle("active", t.id === "tab-" + name));
  window.scrollTo(0, 0);
}

// ---------------- 下拉框 ----------------

// items: [{ value, label, group?, disabled? }]；有 group 时按分组显示
function fillSelect(sel, items, value) {
  const el = $(sel);
  const opt = i => `<option value="${esc(i.value)}"${i.disabled ? " disabled" : ""}>${esc(i.label)}</option>`;
  if (items.some(i => i.group)) {
    const groups = [];
    for (const i of items) {
      let g = groups.find(x => x.name === i.group);
      if (!g) groups.push(g = { name: i.group, items: [] });
      g.items.push(i);
    }
    el.innerHTML = groups.map(g => `<optgroup label="${esc(g.name)}">${g.items.map(opt).join("")}</optgroup>`).join("");
  } else {
    el.innerHTML = items.map(opt).join("");
  }
  const usable = items.filter(i => !i.disabled);
  if (usable.some(i => i.value === value)) el.value = value;
  else if (usable.length) el.value = usable[0].value;
}

// 模型下拉框选项：按渠道分组，没填对应 Key 的渠道显示为不可选
function modelOptions(list) {
  const order = ["apimart", "google", "openai"];
  return [...list]
    .sort((a, b) => order.indexOf(providerOf(a)) - order.indexOf(providerOf(b)))
    .map(m => {
      const p = providerOf(m);
      const ok = hasKey(settings, p);
      return { value: m.id, label: (m.label || m.id) + (ok ? "" : "（未填 Key）"), group: PROVIDERS[p].label + (p === "apimart" ? "" : " 官方"), disabled: !ok };
    });
}

function keyOkFor(list, id) {
  return hasKey(settings, providerOf(findModel(list, id)));
}

function anyKey() {
  return Object.keys(PROVIDERS).some(p => hasKey(settings, p));
}

function renderSelects() {
  fillSelect("#reverseModel", modelOptions(settings.reverseModels), settings.reverseModel);
  $("#detail").value = settings.detail;
  fillSelect("#genModel", modelOptions(settings.genModels), settings.genModel);
  // 原来选的模型没有可用的 Key 时，下拉框会自动换成第一个能用的，这里同步保存
  const fixes = {};
  if ($("#reverseModel").value && $("#reverseModel").value !== settings.reverseModel) fixes.reverseModel = $("#reverseModel").value;
  if ($("#genModel").value && $("#genModel").value !== settings.genModel) fixes.genModel = $("#genModel").value;
  if (Object.keys(fixes).length) saveSettings(fixes).then(x => { settings = x; });
  renderModelOptions();
  $("#count").value = String(settings.count || 1);
}

const QUALITY_LABELS = { auto: "自动", low: "低", medium: "中", high: "高", xhigh: "很高", max: "最高" };

// 「自动」比例：从当前模型支持的比例里，选和参考图最接近的一个
function autoRatio(cfg) {
  const ratios = (cfg?.ratios || ["1:1"]).filter(r => /^\d+:\d+$/.test(r));
  const w = capture?.width, h = capture?.height;
  if (!w || !h || !ratios.length) return ratios.includes("1:1") ? "1:1" : ratios[0];
  const target = Math.log(w / h);
  let best = ratios[0], bestDiff = Infinity;
  for (const r of ratios) {
    const [a, b] = r.split(":").map(Number);
    const diff = Math.abs(Math.log(a / b) - target);
    if (diff < bestDiff) { best = r; bestDiff = diff; }
  }
  return best;
}

function currentRatio() {
  const v = $("#ratio").value;
  return v === "auto" ? autoRatio(genModelCfg()) : v;
}

function renderRatioOptions() {
  const cfg = genModelCfg();
  const ratios = cfg?.ratios || ["1:1"];
  const auto = autoRatio(cfg);
  const items = [{ value: "auto", label: `自动 ${auto}` }, ...ratios.map(r => ({ value: r, label: r }))];
  const want = settings.ratio === "auto" || ratios.includes(settings.ratio) ? settings.ratio : "auto";
  fillSelect("#ratio", items, want);
  $("#ratio").title = capture?.width ? `原图 ${capture.width}×${capture.height}，自动选择 ${auto}` : "没有参考图时默认 " + auto;
}

function renderModelOptions() {
  const cfg = genModelCfg();
  if (!cfg) return;
  const ress = cfg.resolutions || [];
  renderRatioOptions();

  const qSel = $("#quality");
  const qs = cfg.qualities || [];
  if (!qs.length) {
    fillSelect("#quality", [{ value: "", label: "—" }], "");
    qSel.disabled = true;
  } else {
    qSel.disabled = false;
    fillSelect("#quality", qs.map(q => ({ value: q, label: QUALITY_LABELS[q] || q })),
      qs.includes(settings.quality) ? settings.quality : (cfg.defaultQuality || qs[0]));
  }
  // 不同模型的清晰度写法不一样（2k / 2K），按大小写不敏感匹配
  const resSel = $("#resolution");
  if (!ress.length) {
    fillSelect("#resolution", [{ value: "", label: "默认" }], "");
    resSel.disabled = true;
  } else {
    resSel.disabled = false;
    const match = ress.find(r => r.toLowerCase() === String(settings.resolution).toLowerCase());
    fillSelect("#resolution", ress.map(r => ({ value: r, label: r.toUpperCase() })), match || cfg.defaultRes || ress[0]);
  }
  renderRefInfo();
}

// ---------------- 参考图 ----------------

function renderCapture() {
  const has = !!capture;
  $("#refEmpty").classList.toggle("hidden", has);
  $("#refBox").classList.toggle("hidden", !has);
  if (!has) return;

  const img = $("#refImg");
  const src = capture.dataUrl || capture.thumb || (capture.srcUrl && !capture.srcUrl.startsWith("data:") ? capture.srcUrl : "");
  if (img.dataset.src !== src) { img.src = src || ""; img.dataset.src = src; }
  img.onclick = () => src && lightbox(src);

  $("#refLoading").classList.toggle("hidden", capture.status !== "loading");
  showError("#refError", capture.status === "error" ? capture.error : null);

  const source = $("#refSource");
  if (capture.pageUrl) {
    source.href = capture.pageUrl;
    source.textContent = "来源：" + (capture.pageTitle || capture.pageUrl);
    source.classList.remove("hidden");
  } else {
    source.classList.add("hidden");
  }

  const cols = captureColors();
  const hasRoles = cols.some(c => c.role);
  $("#palette").classList.toggle("has-roles", hasRoles);
  $("#palette").innerHTML = cols.map(c =>
    `<div class="swatch" style="background:${esc(c.hex)}" data-hex="${esc(c.hex)}" title="点击复制 ${esc(c.hex)}${c.usage ? "\n" + esc(c.usage) : ""}"><span>${esc(c.hex)}</span>${c.role ? `<span class="role">${esc(c.role)}</span>` : ""}</div>`
  ).join("");
  $("#btnSavePalette").classList.toggle("hidden", !cols.length);
}

// ---------------- 色卡 ----------------

// 当前参考图的色卡：反推后有颜色用途，就用带用途的版本
function captureColors() {
  const rp = capture?.reverse?.palette;
  if (Array.isArray(rp) && rp.length && rp[0].hex) return rp;
  return capture?.palette || [];
}

function stripHtml(colors) {
  const total = colors.reduce((s, c) => s + (c.share || 1), 0) || 1;
  return colors.map(c => `<i style="background:${esc(c.hex)};width:${((c.share || 1) / total * 100).toFixed(1)}%" title="${esc(c.hex)}${c.role ? " " + esc(c.role) : ""}"></i>`).join("");
}

function hostOfUrl(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

async function savePalette() {
  const colors = captureColors();
  if (!colors.length) return;
  const def = `${capture?.reverse?.type || "色卡"} · ${hostOfUrl(capture?.pageUrl || "") || new Date().toLocaleDateString(LOCALE())}`;
  const name = prompt("给这组色卡起个名字", def);
  if (name === null) return;
  const item = { id: uid("pal"), name: name.trim() || def, colors, thumb: capture?.thumb || null, pageUrl: capture?.pageUrl || null, created: Date.now() };
  await chrome.storage.local.set({ palettes: [item, ...palettes] });
  toast("已收藏到色卡册");
}

function selectedPalette() {
  const v = $("#paletteSelect").value;
  if (v === "current") {
    const colors = captureColors();
    return colors.length ? { name: "当前参考图的色卡", colors } : null;
  }
  return palettes.find(p => p.id === v) || null;
}

function renderPaletteSelect() {
  const prev = $("#paletteSelect").value || settings.paletteChoice || "current";
  const items = [];
  if (captureColors().length) items.push({ value: "current", label: "当前参考图的色卡" });
  items.push(...palettes.map(p => ({ value: p.id, label: "色卡册：" + p.name })));
  if (!items.length) items.push({ value: "", label: "还没有色卡（先反推或收藏一组）" });
  fillSelect("#paletteSelect", items, prev);
  const p = selectedPalette();
  $("#palettePreview").innerHTML = p ? stripHtml(p.colors) : "";
}

function paletteBlock(p, zh) {
  const line = c => {
    const extra = [c.role, c.usage, c.share ? c.share + "%" : ""].filter(Boolean).join(zh ? "，" : ", ");
    return `- ${c.hex}${extra ? (zh ? `（${extra}）` : ` (${extra})`) : ""}`;
  };
  return zh
    ? `\n\n色卡参考：整体色彩秩序和光色氛围按下面这组颜色来，主体、内容和构图仍然按上面的描述：\n${p.colors.map(line).join("\n")}`
    : `\n\nColor palette reference: follow this overall color order and light-and-color mood. The subject, content and composition still follow the description above.\n${p.colors.map(line).join("\n")}`;
}

function renderPaletteLibrary() {
  $("#palCount").textContent = `（共 ${palettes.length} 组）`;
  $("#paletteList").innerHTML = palettes.length ? palettes.map(p => `
    <div class="pal" data-id="${esc(p.id)}">
      <div class="strip">${stripHtml(p.colors)}</div>
      <div class="pal-top">
        ${p.thumb ? `<img src="${esc(p.thumb)}">` : ""}
        <div class="info"><b>${esc(p.name)}</b><span>${p.colors.map(c => esc(c.hex)).join(" ")}</span></div>
      </div>
      <div class="task-actions">
        <button class="link-btn" data-pal="use">用于生成</button>
        <button class="link-btn" data-pal="copy">复制色值</button>
        <button class="link-btn" data-pal="rename">重命名</button>
        <button class="link-btn" data-pal="delete" style="color:var(--danger)">删除</button>
      </div>
    </div>`).join("") : `<div class="empty">还没有收藏的色卡</div>`;
}

async function onPaletteAction(e) {
  const btn = e.target.closest("[data-pal]");
  if (!btn) return;
  const id = btn.closest(".pal").dataset.id;
  const p = palettes.find(x => x.id === id);
  if (!p) return;
  switch (btn.dataset.pal) {
    case "use":
      $("#usePalette").checked = true;
      settings = await saveSettings({ usePalette: true, paletteChoice: id });
      renderEnhance();
      $("#paletteSelect").value = id;
      renderPaletteSelect();
      gotoTab("create");
      toast(`生成时会参考「${p.name}」`);
      break;
    case "copy": copy(p.colors.map(c => c.hex).join(", "), "色值已复制"); break;
    case "rename": {
      const name = prompt("新名字", p.name);
      if (name && name.trim()) await chrome.storage.local.set({ palettes: palettes.map(x => x.id === id ? { ...x, name: name.trim() } : x) });
      break;
    }
    case "delete":
      if (confirm(`删除色卡「${p.name}」？`)) await chrome.storage.local.set({ palettes: palettes.filter(x => x.id !== id) });
      break;
  }
}

// ---------------- 姿势参考 ----------------

function renderPose() {
  const has = !!pose;
  $("#poseEmpty").classList.toggle("hidden", has);
  $("#poseBox").classList.toggle("hidden", !has);
  if (!has) return;
  const img = $("#poseImg");
  const src = pose.thumb || pose.dataUrl || "";
  if (img.dataset.src !== src) { img.src = src; img.dataset.src = src; }
  let status = "";
  if (pose.status === "loading") status = `<span class="spinner dark"></span> 读取图片中…`;
  else if (pose.status === "error") status = `<span class="status-bad">${esc(pose.error)}</span>`;
  else if (pose.parseStatus === "loading") status = `<span class="spinner dark"></span> 正在解析动作…`;
  else if (pose.parseStatus === "error") status = `<span class="status-bad">解析失败：${esc(pose.parseError)}</span>`;
  else if (pose.parseStatus === "done") status = `<span class="status-ok">已解析${pose.parse?.subjects ? `（${pose.parse.subjects} 人）` : ""}</span>`;
  $("#poseStatus").innerHTML = status;
  const zh = settings.promptLang === "zh";
  $("#poseDesc").textContent = pose.parse ? (zh ? pose.parse.pose_zh : pose.parse.pose_en) : "";
  $("#btnPoseParse").disabled = pose.status !== "ready" || pose.parseStatus === "loading";
}

function poseReady() {
  return $("#usePose").checked && pose?.status === "ready" && pose.parseStatus === "done";
}

function poseSendsImage() {
  const cfg = genModelCfg();
  return poseReady() && $("#poseSendMode").value !== "none" && (cfg?.maxRefs ?? 1) > 0;
}

function poseBlock(zh, withImage) {
  const d = zh ? pose.parse.pose_zh : pose.parse.pose_en;
  return zh
    ? `\n\n姿势参考：人物的动作姿态、在画面中的位置、接触点和重心严格按下面的描述${withImage ? "，并参照最后一张参考图（姿势参考图）" : ""}。不要照搬姿势参考图里人物的长相、发型、服装、颜色、画风和背景，这些仍然按上面的描述来。\n${d}`
    : `\n\nPose reference: match exactly the body pose, position in the frame, contact points and weight distribution described below${withImage ? ", using the LAST reference image as the pose reference" : ""}. Do NOT copy the identity, face, hair, clothing, colors, art style or background from the pose reference; those still follow the description above.\n${d}`;
}

async function setPoseFromFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  await send({ type: "setPose", dataUrl: await fileToDataUrl(file), name: file.name });
}

async function setPoseFromCapture() {
  if (capture?.status !== "ready") { toast("当前没有参考图"); return; }
  await send({
    type: "setPose", normalized: true, dataUrl: capture.dataUrl, thumb: capture.thumb, palette: capture.palette,
    width: capture.width, height: capture.height, srcUrl: capture.srcUrl, pageUrl: capture.pageUrl, pageTitle: capture.pageTitle
  });
}

function renderEnhance() {
  $("#paletteOpts").classList.toggle("hidden", !$("#usePalette").checked);
  $("#poseOpts").classList.toggle("hidden", !$("#usePose").checked);
  renderPaletteSelect();
  renderPose();
  renderRefInfo();
}

// ---------------- 反推结果 ----------------

function renderReverse() {
  const status = capture?.reverseStatus || "idle";
  const ready = capture?.status === "ready";
  const btn = $("#btnReverse");
  btn.disabled = !ready || status === "loading";
  btn.innerHTML = status === "loading" ? `<span class="spinner"></span>` : (capture?.reverse ? "重新反推" : "反推");
  showError("#reverseError", status === "error" ? capture.reverseError : null);

  const r = capture?.reverse;
  $("#reverseResult").classList.toggle("hidden", !r);
  if (!r) return;

  $("#dims").innerHTML = (r.type ? `<div class="dim-type">识别为：<b>${esc(r.type)}</b></div>` : "") + dimRows(r);

  const lang = settings.promptLang;
  $$("#promptLangSeg button").forEach(b => b.classList.toggle("active", b.dataset.lang === lang));
  $("#fullPrompt").textContent = lang === "zh" ? (r.prompt_zh || r.prompt_en) : (r.prompt_en || r.prompt_zh);
}

// ---------------- 组合提示词 ----------------

function composePrompt() {
  const r = capture?.reverse;
  const zh = settings.promptLang === "zh";
  if (ui.mode === "remake") {
    if (!r) return "";
    return zh ? (r.prompt_zh || r.prompt_en || "") : (r.prompt_en || r.prompt_zh || "");
  }

  const useStyle = $("#productUseStyleRef").checked && capture?.status === "ready";
  const style = r
    ? (zh ? (r.style_prompt_zh || r.style_prompt_en) : (r.style_prompt_en || r.style_prompt_zh))
    : zh
      ? (useStyle ? "参照风格参考图的场景、构图、光线和色彩。" : "干净简约的电商棚拍场景，柔和自然光，高级质感。")
      : (useStyle ? "Follow the scene, composition, lighting and colors of the style reference image." : "Clean, minimal e-commerce studio scene, soft natural light, premium feel.");
  return productPrompt(style);
}

// 把一段场景/风格描述套到「我的产品」上。scene=true 表示描述里可能写了别的主体，要求模型替换成产品
function productPrompt(style, { scene = false } = {}) {
  const p = currentProduct();
  if (!p) return "";
  const useStyle = $("#productUseStyleRef").checked && capture?.status === "ready";
  const n = p.images.length;
  if (settings.promptLang !== "zh") {
    const range = n > 1 ? `Reference images 1–${n} show` : "Reference image 1 shows";
    const lines = [
      "Create a high-quality e-commerce product image with the product from the reference images as the subject.",
      `${range} my product "${p.name}"${p.desc ? ` (${p.desc})` : ""}. Keep the product's shape, proportions, colors, materials, patterns, logo and text exactly the same. Do not redesign or alter the product.`
    ];
    if (useStyle) lines.push(`Reference image ${n + 1} is a style reference only: borrow its scene, composition, lighting, colors and mood, but do not include any of its original products.`);
    lines.push(scene
      ? `Style and scene (replace any subject or product mentioned here with my product): ${style || ""}`
      : `Style and scene: ${style || ""}`);
    return lines.join("\n");
  }
  const range = n > 1 ? `第 1–${n} 张` : "第 1 张";
  const lines = [
    "以参考图中的产品为主体，生成一张高质量电商产品详情图。",
    `${range}参考图是我的产品「${p.name}」${p.desc ? `（${p.desc}）` : ""}，必须严格保持产品的外形、比例、颜色、材质、图案、logo 和文字完全一致，不要重新设计或改变产品。`
  ];
  if (useStyle) lines.push(`第 ${n + 1} 张参考图只用作风格参考：借鉴它的场景、构图、光线、色彩和氛围，不要出现其中原有的商品。`);
  lines.push(scene
    ? `画面风格与场景（描述里出现的主体或商品，一律换成我的产品）：${style || ""}`
    : `画面风格与场景：${style || ""}`);
  return lines.join("\n");
}

function fillPrompt({ force = false } = {}) {
  if (ui.promptDirty && !force) {
    $("#btnRefill").textContent = "提示词已手动修改 · 点此按反推结果重新填写";
    return;
  }
  $("#genPrompt").value = composePrompt();
  ui.promptDirty = false;
  $("#btnRefill").textContent = "按反推结果重新填写";
  renderRefInfo();
}

// ---------------- 生成 ----------------

function collectRefs() {
  const refs = [];
  const ready = capture?.status === "ready";
  if (ui.mode === "remake") {
    if ($("#remakeUseRef").checked && ready) refs.push(capture.dataUrl);
  } else {
    const p = currentProduct();
    if (p) refs.push(...p.images.map(i => i.dataUrl));
    if ($("#productUseStyleRef").checked && ready) refs.push(capture.dataUrl);
  }
  return refs;
}

function renderRefInfo() {
  const refs = collectRefs();
  if (poseSendsImage()) refs.push("pose");
  const cfg = genModelCfg();
  const max = cfg?.maxRefs ?? 10;
  const el = $("#refInfo");
  el.style.color = "";
  if (!refs.length) {
    el.textContent = ui.mode === "remake" ? "只用提示词生成（不发送参考图）" : "";
  } else if (max === 0) {
    el.textContent = "这个模型只支持文字生图，参考图不会生效，请换模型或取消参考图";
    el.style.color = "var(--danger)";
  } else {
    const over = refs.length > max;
    el.textContent = `将发送 ${refs.length} 张参考图${over ? `，超过该模型上限 ${max} 张` : ""}`
      + (cfg?.refsAsUrl && !over ? "（这个模型需要先把参考图上传到 APIMart，保留 3 天）" : "");
    if (over) el.style.color = "var(--danger)";
  }
  const extras = [];
  if ($("#usePalette").checked) {
    const p = selectedPalette();
    extras.push(p ? `＋ 色卡：${p.name}` : "＋ 色卡：还没有可用的色卡");
  }
  if ($("#usePose").checked) {
    extras.push(!pose ? "＋ 姿势参考：还没有姿势图"
      : pose.parseStatus === "done" ? `＋ 姿势参考（${{ line: "线稿", raw: "原图", none: "仅文字" }[$("#poseSendMode").value]}）`
      : "＋ 姿势参考：等待解析完成");
  }
  if (extras.length) el.textContent = [el.textContent, ...extras].filter(Boolean).join("\n");
  el.style.whiteSpace = "pre-line";
}

// 线稿转换比较慢，同一张姿势图只转一次
const lineArtCache = { id: null, dataUrl: null };

// 根据「生成」区域的当前设置，把一条提示词变成提交给后台的任务。出错时抛出带中文说明的 Error。
// wrap=true：在「套用到我的产品」模式下，把这条场景提示词套到产品上（批量清单里来自变体和抽卡的条目）
async function prepareJob(basePrompt, { wrap = false } = {}) {
  const gp = providerOf(findModel(settings.genModels, $("#genModel").value));
  if (!hasKey(settings, gp)) throw new Error(`这个模型走 ${PROVIDERS[gp].label}，请先到「设置」里填写对应的 API Key`);
  let prompt = String(basePrompt || "").trim();
  if (!prompt) throw new Error("提示词是空的，先反推或手动输入");

  let productName = null;
  if (ui.mode === "product") {
    const p = currentProduct();
    if (!p) throw new Error("请先在「素材 → 产品」里添加产品并选中");
    if (!p.images.length) throw new Error("这个产品还没有参考图");
    productName = p.name;
    if (wrap) prompt = productPrompt(prompt, { scene: true });
  }
  const refs = collectRefs();
  const zh = settings.promptLang === "zh";
  let finalPrompt = prompt;
  let paletteName = null;
  if ($("#usePalette").checked) {
    const p = selectedPalette();
    if (!p) throw new Error("勾选了参考色卡，但还没有可用的色卡");
    finalPrompt += paletteBlock(p, zh);
    paletteName = p.name;
  }
  if ($("#usePose").checked) {
    if (!pose || pose.status !== "ready") throw new Error("勾选了姿势参考，但还没有设置姿势图");
    if (pose.parseStatus !== "done") throw new Error(pose.parseStatus === "loading" ? "姿势还在解析中，稍等几秒" : "姿势还没有解析成功，点「重新解析」");
    const withImage = poseSendsImage();
    finalPrompt += poseBlock(zh, withImage);
    if (withImage) {
      if ($("#poseSendMode").value === "line") {
        if (lineArtCache.id !== pose.id) { lineArtCache.dataUrl = await toLineArt(pose.dataUrl); lineArtCache.id = pose.id; }
        refs.push(lineArtCache.dataUrl);
      } else {
        refs.push(pose.dataUrl);
      }
    }
  }
  const max = genModelCfg()?.maxRefs ?? 10;
  if (refs.length > max) throw new Error(`参考图 ${refs.length} 张，超过该模型上限 ${max} 张`);

  return {
    type: "generate",
    model: $("#genModel").value,
    prompt: finalPrompt,
    basePrompt: prompt,
    paletteName,
    poseThumb: poseReady() ? pose.thumb : null,
    ratio: currentRatio(),
    resolution: $("#resolution").value,
    quality: $("#quality").value || null,
    count: $("#count").value,
    imageUrls: refs,
    mode: ui.mode,
    productName,
    sourceThumb: capture?.thumb || null,
    sourcePage: capture?.pageUrl || null
  };
}

async function submitJob(job) {
  const res = await send(job);
  if (res.error) throw new Error(res.error);
  return res;
}

async function generate() {
  showError("#genError", null);
  const btn = $("#btnGenerate");
  btn.disabled = true;
  btn.textContent = "提交中…";
  try {
    await submitJob(await prepareJob($("#genPrompt").value));
    toast("已提交，生成完成后自动保存");
  } catch (e) {
    showError("#genError", e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "生成";
  }
}

// ---------------- 任务列表 ----------------

function taskCard(t) {
  const product = t.mode === "product" ? products.find(p => p.name === t.productName) : null;
  const leftThumb = product?.images?.[0]?.thumb || t.sourceThumb;
  const leftTag = product ? "产品" : "参考";
  const pct = t.progress ? Math.round(t.progress) : 0;

  let right;
  if (t.status === "completed" && t.urls?.length) {
    right = `<div class="cell">${imgTag(t.urls[0])}<span class="tag">结果</span></div>`;
  } else if (t.status === "failed" || t.status === "cancelled") {
    right = `<div class="cell"><div class="state status-bad">生成失败</div></div>`;
  } else {
    right = `<div class="cell"><div class="state"><span class="spinner dark"></span><br>${STATUS_TEXT[t.status] || "处理中"}${pct ? " " + pct + "%" : ""}
      <div class="bar" style="margin:6px auto 0"><i style="width:${Math.max(pct, 5)}%"></i></div></div></div>`;
  }
  const left = leftThumb ? `<div class="cell"><img src="${esc(leftThumb)}" data-zoom="${esc(leftThumb)}"><span class="tag">${leftTag}</span></div>` : "";

  const time = new Date(t.created).toLocaleString(LOCALE(), { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const modelLabel = settings.genModels.find(m => m.id === t.model)?.label || t.model;
  const statusCls = t.status === "completed" ? "status-ok" : (t.status === "failed" ? "status-bad" : "");
  const saved = t.files?.length ? ` · 已保存 ${t.files.length} 张` : "";

  return `<div class="task" data-id="${esc(t.id)}">
    <div class="task-imgs ${left ? "" : "single"}">${left}${right}</div>
    <div class="task-meta">
      <div class="line"><span>${esc(modelLabel)} · ${esc(t.ratio)}${t.resolution ? " · " + esc(t.resolution.toUpperCase()) : ""}${t.quality ? " · 质量" + esc(QUALITY_LABELS[t.quality] || t.quality) : ""}${t.paletteName ? " · 色卡" : ""}${t.poseThumb ? " · 姿势" : ""}${t.productName ? " · " + esc(t.productName) : ""}</span><span class="${statusCls}">${STATUS_TEXT[t.status] || t.status}</span></div>
      ${t.batchLabel ? `<div class="small"><b>${esc(t.batchLabel)}</b></div>` : ""}<div class="prompt" title="${esc(t.prompt)}">${esc(t.prompt)}</div>
      ${t.error ? `<div class="error">${esc(t.error)}</div>` : ""}
      <div class="line"><span>${time}${saved}</span></div>
      <div class="task-actions">
        ${t.status === "completed" ? `<button class="link-btn" data-act="work">☆ 收藏作品</button>` : ""}
        <button class="link-btn" data-act="savePrompt">☆ 收藏提示词</button>
        <button class="link-btn" data-act="copy">复制提示词</button>
        <button class="link-btn" data-act="reuse">放进编辑框</button>
        ${t.status === "completed" ? `<button class="link-btn" data-act="save">再次保存</button>` : ""}
        <button class="link-btn" data-act="delete" style="color:var(--danger)">删除</button>
      </div>
    </div>
  </div>`;
}

// 生成结果的图片：官方渠道的图存在本地（idb:），渲染后再异步加载
function imgTag(url) {
  if (url.startsWith("idb:")) return `<img data-idb="${esc(url.slice(4))}" alt="">`;
  return `<img src="${esc(url)}" data-zoom="${esc(url)}" data-expired="1">`;
}

async function hydrateIdbImages() {
  for (const img of $$("img[data-idb]:not([src])")) {
    const dataUrl = await getBlob(img.dataset.idb).catch(() => null);
    if (dataUrl) { img.src = dataUrl; img.dataset.zoom = dataUrl; }
    else img.parentElement.innerHTML = `<div class="state">图片已被删除</div>`;
  }
}

// 创作页的「最近结果」：紧凑的两列网格，批量出图时一眼看全
function miniCard(t) {
  const pct = t.progress ? Math.round(t.progress) : 0;
  let body;
  if (t.status === "completed" && t.urls?.length) {
    body = imgTag(t.urls[0]);
  } else if (t.status === "failed" || t.status === "cancelled") {
    body = `<div class="state status-bad" title="${esc(t.error || "")}">生成失败<br><span class="small">${esc((t.error || "").slice(0, 40))}</span></div>`;
  } else {
    body = `<div class="state"><span class="spinner dark"></span><br>${STATUS_TEXT[t.status] || "处理中"}${pct ? " " + pct + "%" : ""}</div>`;
  }
  return `<div class="mini task" data-id="${esc(t.id)}">
    <div class="mini-img">${body}</div>
    <div class="mini-meta" title="${esc(t.basePrompt || t.prompt)}">${esc(t.batchLabel || (t.basePrompt || t.prompt).slice(0, 40))}</div>
    <div class="mini-acts">
      ${t.status === "completed" ? `<button class="link-btn" data-act="work" title="收藏作品">☆ 收藏</button>` : ""}
      <button class="link-btn" data-act="reuse" title="把提示词放进编辑框">复用</button>
      <button class="link-btn" data-act="delete" title="删除" style="color:var(--danger)">删除</button>
    </div>
  </div>`;
}

function renderTasks() {
  const recent = tasks.slice(0, 12);
  $("#recent").innerHTML = recent.length ? recent.map(miniCard).join("") : `<div class="empty">还没有生成记录</div>`;
  $("#history").innerHTML = tasks.length ? tasks.map(taskCard).join("") : `<div class="empty">还没有生成记录</div>`;
  hydrateIdbImages();
  // 线上链接过期时给出提示
  $$(".task img[data-expired]").forEach(img => {
    img.onerror = () => {
      img.parentElement.innerHTML = `<div class="state">线上链接已过期<br>本地文件不受影响</div>`;
    };
  });
}

async function onTaskAction(e) {
  const btn = e.target.closest("[data-act]");
  const zoom = e.target.closest("[data-zoom]");
  if (zoom && !btn) { lightbox(zoom.dataset.zoom); return; }
  if (!btn) return;
  const id = btn.closest(".task").dataset.id;
  const t = tasks.find(x => x.id === id);
  if (!t) return;
  switch (btn.dataset.act) {
    case "copy": copy(t.basePrompt || t.prompt, "提示词已复制"); break;
    case "work": hooks.saveWorkFromTask?.(t); break;
    case "savePrompt": hooks.savePrompt?.({ prompt: t.basePrompt || t.prompt, title: t.batchLabel || "", source: "生图记录", thumb: t.sourceThumb }); break;
    case "reuse":
      $("#genPrompt").value = t.basePrompt || t.prompt;
      ui.promptDirty = true;
      gotoTab("create");
      $("#genPrompt").focus();
      break;
    case "save": {
      const r = await send({ type: "redownload", id });
      toast(r.error || "已重新保存到本地");
      break;
    }
    case "delete": await send({ type: "deleteTasks", ids: [id] }); break;
  }
}

// ---------------- 反推记录 ----------------

const rev = { list: [], shown: 30, open: new Set() };

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function revText(r) {
  const x = r.result || {};
  return [r.pageTitle, r.pageUrl, r.modelLabel, x.type, x.prompt_en, x.prompt_zh, x.style_prompt_en, x.style_prompt_zh,
    ...dimsList(x).map(d => d.name + " " + d.value)].filter(Boolean).join(" ").toLowerCase();
}

function revPrompt(r) {
  const x = r.result || {};
  return settings.promptLang === "zh" ? (x.prompt_zh || x.prompt_en || "") : (x.prompt_en || x.prompt_zh || "");
}

function revDetail(r) {
  const x = r.result || {};
  const block = (title, text) => text
    ? `<div class="rev-block"><h4>${title}</h4><p>${esc(text)}</p><button class="copy" data-copy="${esc(text)}">复制</button></div>` : "";
  return `<div class="rev-detail">
    <div class="dims">${dimRows(x)}</div>
    ${block("英文提示词", x.prompt_en)}
    ${settings.uiLang === "en" ? "" : block("中文提示词", x.prompt_zh)}
    ${block("风格提示词（套用到产品用，英文）", x.style_prompt_en)}
    ${settings.uiLang === "en" ? "" : block("风格提示词（中文）", x.style_prompt_zh)}
    ${r.palette?.length ? `<div class="rev-block"><h4>配色</h4><p>${r.palette.map(c => esc(c.hex)).join("  ")}</p><button class="copy" data-copy="${esc(r.palette.map(c => c.hex).join(", "))}">复制</button></div>` : ""}
  </div>`;
}

function revCard(r) {
  const time = new Date(r.created).toLocaleString(LOCALE(), { year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const host = hostOf(r.pageUrl || r.srcUrl || "");
  const src = r.pageUrl
    ? `<a class="rev-src" href="${esc(r.pageUrl)}" target="_blank" title="${esc(r.pageTitle || r.pageUrl)}">${esc(host)}${r.pageTitle ? " · " + esc(r.pageTitle) : ""}</a>`
    : `<span class="rev-src">${esc(r.pageTitle || "本地图片")}</span>`;
  const isOpen = rev.open.has(r.id);
  return `<div class="rev" data-id="${esc(r.id)}">
    <div class="rev-main">
      <img class="rev-thumb" src="${esc(r.thumb || "")}" data-ract="zoom" title="查看原图">
      <div class="rev-info">
        <div class="rev-top"><b>${esc(r.result?.type || "图片")}</b><span>${time}</span></div>
        ${src}
        <div class="mini-palette">${(r.palette || []).map(c => `<i style="background:${esc(c.hex)}"></i>`).join("")}</div>
        <div class="rev-prompt">${esc(revPrompt(r))}</div>
        <div class="task-actions">
          <button class="link-btn" data-ract="load">载入到创作</button>
          <button class="link-btn" data-ract="detail">${isOpen ? "收起" : "详情"}</button>
          <button class="link-btn" data-ract="copy">复制提示词</button>
          <button class="link-btn" data-ract="delete" style="color:var(--danger)">删除</button>
        </div>
      </div>
    </div>
    ${isOpen ? revDetail(r) : ""}
  </div>`;
}

function renderReverses() {
  const q = $("#revSearch").value.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const list = words.length ? rev.list.filter(r => { const t = revText(r); return words.every(w => t.includes(w)); }) : rev.list;
  $("#revCount").textContent = words.length ? `（找到 ${list.length} 条 / 共 ${rev.list.length} 条）` : `（共 ${rev.list.length} 条）`;
  const shown = list.slice(0, rev.shown);
  $("#revList").innerHTML = shown.length ? shown.map(revCard).join("")
    : `<div class="empty">${rev.list.length ? "没有找到匹配的记录" : "还没有反推记录。每次反推完成后会自动保存在这里。"}</div>`;
  $("#btnRevMore").classList.toggle("hidden", list.length <= rev.shown);
}

async function loadReverses() {
  try { rev.list = await listReverses(); }
  catch (e) { rev.list = []; console.warn(e); }
  renderReverses();
}

async function loadReverseIntoCreate(r) {
  const dataUrl = (await getReverseImage(r.captureId)) || r.thumb;
  await chrome.storage.local.set({
    capture: {
      id: r.captureId,
      srcUrl: r.srcUrl, pageUrl: r.pageUrl, pageTitle: r.pageTitle,
      status: "ready", dataUrl, thumb: r.thumb, palette: r.palette || [],
      width: r.width, height: r.height,
      reverse: r.result, reverseModel: r.model, reverseStatus: "done",
      reverseAt: Date.now(), created: r.created, fromHistory: true
    }
  });
  gotoTab("create");
  toast("已载入，可以直接生成");
}

async function onReverseAction(e) {
  const btn = e.target.closest("[data-ract]");
  if (!btn) return;
  const id = btn.closest(".rev").dataset.id;
  const r = rev.list.find(x => x.id === id);
  if (!r) return;
  switch (btn.dataset.ract) {
    case "zoom": lightbox((await getReverseImage(r.captureId)) || r.thumb); break;
    case "detail":
      rev.open.has(id) ? rev.open.delete(id) : rev.open.add(id);
      renderReverses();
      break;
    case "copy": copy(revPrompt(r), "提示词已复制"); break;
    case "load": loadReverseIntoCreate(r); break;
    case "delete":
      await deleteReverses([id]);
      rev.open.delete(id);
      break;
  }
}

function setHistSeg(which) {
  $$("#histSeg button").forEach(b => b.classList.toggle("active", b.dataset.h === which));
  $("#histReverse").classList.toggle("hidden", which !== "reverse");
  $("#histGen").classList.toggle("hidden", which !== "gen");
  $("#histVideo").classList.toggle("hidden", which !== "video");
}

// ---------------- 产品库 ----------------

async function loadProducts() {
  const r = await chrome.storage.local.get("products");
  products = r.products || [];
}

function renderProducts() {
  const prev = $("#productSelect").value;
  $("#productSelect").innerHTML = products.length
    ? products.map(p => `<option value="${esc(p.id)}">${esc(p.name)}（${p.images.length} 张图）</option>`).join("")
    : `<option value="">还没有产品，先去产品库添加</option>`;
  if (products.some(p => p.id === prev)) $("#productSelect").value = prev;

  $("#productList").innerHTML = products.length ? products.map(p => `
    <div class="product" data-id="${esc(p.id)}">
      <img src="${esc(p.images[0]?.thumb || "")}">
      <div class="info"><b>${esc(p.name)}</b><span>${esc(t("{n} 张参考图", { n: p.images.length }))}${p.desc ? " · " + esc(p.desc) : ""}</span></div>
      <div class="acts">
        <button class="link-btn" data-pact="use">去生成</button>
        <button class="link-btn" data-pact="edit">编辑</button>
        <button class="link-btn" data-pact="delete" style="color:var(--danger)">删除</button>
      </div>
    </div>`).join("") : `<div class="empty">还没有产品。添加后可以把网上看到的风格一键套用到你的产品上。</div>`;
}

function renderProductForm() {
  $("#pImages").innerHTML = ui.pImages.map((img, i) =>
    `<div class="thumb"><img src="${esc(img.thumb)}"><button data-rm="${i}" title="移除">×</button></div>`
  ).join("");
  $("#productFormTitle").textContent = ui.editingProductId ? "编辑产品" : "添加产品";
  $("#btnCancelProduct").classList.toggle("hidden", !ui.editingProductId);
}

function resetProductForm() {
  ui.editingProductId = null;
  ui.pImages = [];
  $("#pName").value = "";
  $("#pDesc").value = "";
  showError("#productError", null);
  renderProductForm();
}

async function addProductFiles(files) {
  for (const f of files) {
    if (!f.type.startsWith("image/")) continue;
    try {
      const { dataUrl, thumb } = await normalizeImage(f);
      ui.pImages.push({ dataUrl, thumb });
    } catch (e) {
      showError("#productError", `读取 ${f.name} 失败：${e.message}`);
    }
  }
  renderProductForm();
}

async function saveProduct() {
  const name = $("#pName").value.trim();
  if (!name) { showError("#productError", "请填写产品名称"); return; }
  if (!ui.pImages.length) { showError("#productError", "请至少添加 1 张产品图"); return; }
  const item = { id: ui.editingProductId || uid("prod"), name, desc: $("#pDesc").value.trim(), images: ui.pImages, updated: Date.now() };
  const list = products.filter(p => p.id !== item.id);
  list.unshift(item);
  await chrome.storage.local.set({ products: list });
  toast("产品已保存");
  resetProductForm();
}

async function onProductAction(e) {
  const btn = e.target.closest("[data-pact]");
  if (!btn) return;
  const id = btn.closest(".product").dataset.id;
  const p = products.find(x => x.id === id);
  if (!p) return;
  if (btn.dataset.pact === "delete") {
    if (!confirm(`删除产品「${p.name}」？`)) return;
    await chrome.storage.local.set({ products: products.filter(x => x.id !== id) });
  } else if (btn.dataset.pact === "edit") {
    ui.editingProductId = p.id;
    ui.pImages = [...p.images];
    $("#pName").value = p.name;
    $("#pDesc").value = p.desc || "";
    renderProductForm();
    window.scrollTo(0, 0);
  } else if (btn.dataset.pact === "use") {
    setMode("product");
    $("#productSelect").value = id;
    fillPrompt();
    gotoTab("create");
  }
}

// ---------------- 模式 ----------------

function setMode(mode) {
  ui.mode = mode;
  $$("#modeSeg button").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
  $("#remakeOpts").classList.toggle("hidden", mode !== "remake");
  $("#productOpts").classList.toggle("hidden", mode !== "product");
  fillPrompt();
}

// ---------------- 设置 ----------------

function renderSettingsForm() {
  $("#sKey").value = settings.apiKey || "";
  $("#sBase").value = settings.baseUrl || "";
  $("#sFolder").value = settings.saveFolder || "";
  $("#sAutoSave").checked = !!settings.autoSave;
  $("#sTxt").checked = !!settings.savePromptTxt;
  $("#sLang").value = settings.promptLang;
  $("#sReverseModels").value = JSON.stringify(settings.reverseModels, null, 2);
  $("#sGenModels").value = JSON.stringify(settings.genModels, null, 2);
  fillSelect("#sTextModel", modelOptions(settings.reverseModels), settings.textModel);
  if ($("#sTextModel").value && $("#sTextModel").value !== settings.textModel) saveSettings({ textModel: $("#sTextModel").value }).then(x => { settings = x; });
  $("#sGoogleKey").value = settings.googleKey || "";
  $("#sOpenaiKey").value = settings.openaiKey || "";
  $("#sSelCapture").checked = settings.selectionCapture !== false;
  $("#keyWarning").classList.toggle("hidden", anyKey());
}

async function saveSettingsForm() {
  let reverseModels, genModels;
  try {
    reverseModels = JSON.parse($("#sReverseModels").value);
    genModels = JSON.parse($("#sGenModels").value);
    if (!Array.isArray(reverseModels) || !reverseModels.length || !Array.isArray(genModels) || !genModels.length) throw new Error();
    if ([...reverseModels, ...genModels].some(m => !m.id)) throw new Error();
  } catch {
    $("#settingsMsg").textContent = "模型列表格式不对：需要是 JSON 数组，每项至少有 id。";
    $("#settingsMsg").style.color = "var(--danger)";
    return;
  }
  settings = await saveSettings({
    apiKey: $("#sKey").value.trim(),
    googleKey: $("#sGoogleKey").value.trim(),
    openaiKey: $("#sOpenaiKey").value.trim(),
    baseUrl: $("#sBase").value.trim() || DEFAULT_SETTINGS.baseUrl,
    saveFolder: $("#sFolder").value.trim() || DEFAULT_SETTINGS.saveFolder,
    autoSave: $("#sAutoSave").checked,
    savePromptTxt: $("#sTxt").checked,
    promptLang: $("#sLang").value,
    reverseModels, genModels
  });
  $("#settingsMsg").textContent = "已保存";
  $("#settingsMsg").style.color = "var(--ok)";
  renderSettingsForm();
  renderSelects();
  renderReverse();
}

// ---------------- 同步最新模型 ----------------

const sync = { vision: [], image: [] };

function renderSyncLists() {
  const fv = $("#syncFilterV").value.trim().toLowerCase();
  const fi = $("#syncFilterI").value.trim().toLowerCase();
  const haveR = new Set(settings.reverseModels.map(m => m.id));
  const haveG = new Set(settings.genModels.map(m => m.id));
  const row = (m, kind, have) => `<div class="sync-item"><span><code>${esc(m.id)}</code><span class="owner">${esc(m.owner || "")}</span></span>${
    have.has(m.id) ? `<span class="added">已在列表</span>` : `<button class="link-btn" data-add="${kind}" data-id="${esc(m.id)}">添加</button>`}</div>`;
  const v = sync.vision.filter(m => !fv || m.id.toLowerCase().includes(fv));
  const i = sync.image.filter(m => !fi || m.id.toLowerCase().includes(fi));
  $("#syncVision").innerHTML = v.map(m => row(m, "reverse", haveR)).join("") || `<div class="empty">没有匹配的模型</div>`;
  $("#syncImage").innerHTML = i.map(m => row(m, "gen", haveG)).join("") || `<div class="empty">没有匹配的模型</div>`;
}

async function syncModels() {
  showError("#syncError", null);
  if (!settings.apiKey) { showError("#syncError", "请先填写并保存 API Key"); return; }
  const btn = $("#btnSyncModels");
  btn.disabled = true;
  btn.textContent = "正在读取…";
  const res = await send({ type: "listModels" });
  btn.disabled = false;
  btn.textContent = "从 APIMart 同步最新模型";
  if (res.error) { showError("#syncError", res.error); return; }
  sync.vision = res.vision || [];
  sync.image = res.image || [];
  $("#syncResult").classList.remove("hidden");
  renderSyncLists();
}

async function addSyncedModel(kind, id) {
  if (kind === "reverse") {
    // Gemini 系列走原生接口（文档明确支持传图），其余走 OpenAI 兼容接口
    const format = /^gemini/i.test(id) ? "gemini" : "openai";
    settings = await saveSettings({ reverseModels: [...settings.reverseModels, { id, label: id, format }] });
  } else {
    settings = await saveSettings({ genModels: [...settings.genModels, guessGenModelConfig(id)] });
  }
  renderSettingsForm();
  renderSelects();
  renderSyncLists();
  toast(`已添加 ${id}`);
}

// ---------------- 备份与迁移 ----------------

async function doExport() {
  const btn = $("#btnExport");
  btn.disabled = true;
  btn.textContent = "导出中…";
  try {
    const { data, counts } = await exportBackup();
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
    const folder = (settings.saveFolder || "Lens").replace(/[\\/:*?"<>|]+/g, "_").trim() || "Lens";
    const url = URL.createObjectURL(blob);
    await chrome.downloads.download({ url, filename: `${folder}/备份/Lens-备份-${stamp}.json`, saveAs: false });
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    $("#backupMsg").textContent = `已导出（${(blob.size / 1048576).toFixed(1)}MB）：${summarize(counts)}。文件在「下载 / ${folder} / 备份」里。`;
    $("#backupMsg").style.color = "var(--ok)";
  } catch (e) {
    $("#backupMsg").textContent = "导出失败：" + e.message;
    $("#backupMsg").style.color = "var(--danger)";
  } finally {
    btn.disabled = false;
    btn.textContent = "导出全部数据";
  }
}

async function doImport(file) {
  if (!file) return;
  try {
    const { data, counts } = readBackup(await file.text());
    if (!confirm(`用这个备份（${data.exported?.slice(0, 10) || ""}）替换当前全部数据吗？\n\n备份里有：${summarize(counts)}\n\n当前插件里的数据会被覆盖。`)) return;
    $("#backupMsg").textContent = "正在导入…";
    await importBackup(data);
    $("#backupMsg").textContent = "导入完成，正在刷新…";
    setTimeout(() => location.reload(), 600);
  } catch (e) {
    $("#backupMsg").textContent = "导入失败：" + e.message;
    $("#backupMsg").style.color = "var(--danger)";
  }
}

// ---------------- 接收图片（上传 / 拖拽 / 粘贴） ----------------

async function acceptFile(file) {
  if (!file || !file.type.startsWith("image/")) { toast("不是图片文件"); return; }
  const dataUrl = await fileToDataUrl(file);
  await send({ type: "captureData", dataUrl, name: file.name || "粘贴的图片" });
  gotoTab("create");
}

function bindDropAndPaste() {
  let depth = 0;
  document.addEventListener("dragenter", e => { e.preventDefault(); depth++; document.body.classList.add("dragging"); });
  document.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; document.body.classList.remove("dragging"); } });
  document.addEventListener("dragover", e => e.preventDefault());
  document.addEventListener("drop", async e => {
    e.preventDefault();
    depth = 0;
    document.body.classList.remove("dragging");
    // 产品库页面里拖进来的图片当作产品图
    if ($("#tab-assets").classList.contains("active") && !$("#aProducts").classList.contains("hidden")) {
      if (e.dataTransfer.files.length) addProductFiles([...e.dataTransfer.files]);
      return;
    }
    const vfile = [...e.dataTransfer.files].find(f => f.type.startsWith("video/"));
    if (vfile) { gotoTab("video"); return videoHooks.handleVideoBlob?.(vfile, vfile.name); }
    const file = [...e.dataTransfer.files].find(f => f.type.startsWith("image/"));
    if (file) return acceptFile(file);
    // 从网页里直接拖图片过来时，拿到的是图片地址
    const html = e.dataTransfer.getData("text/html");
    const fromHtml = html && (html.match(/<img[^>]+src=["']([^"']+)["']/i) || [])[1];
    const url = fromHtml || e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    if (url && /^(https?:|data:image)/.test(url.trim())) {
      send({ type: "capture", srcUrl: url.trim(), pageTitle: "拖入的图片" });
      gotoTab("create");
    }
  });
  document.addEventListener("paste", e => {
    if (e.target.matches("input, textarea")) return;
    const item = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith("image/"));
    if (item) { e.preventDefault(); acceptFile(item.getAsFile()); }
  });
}

// ---------------- 初始化 ----------------

function bindEvents() {
  $$(".tabs button").forEach(b => b.onclick = () => gotoTab(b.dataset.tab));
  document.addEventListener("click", e => {
    const g = e.target.closest("[data-goto]");
    if (g) {
      e.preventDefault();
      gotoTab(g.dataset.goto);
      if (g.dataset.hist) setHistSeg(g.dataset.hist);
      if (g.dataset.aseg) hooks.setAssetSeg?.(g.dataset.aseg);
    }
    const c = e.target.closest("[data-copy]");
    if (c) copy(c.dataset.copy);
    const kw = e.target.closest("[data-kw]");
    if (kw) hooks.saveKeywordFromDim?.(kw.dataset.kw, kw.dataset.kwdim);
    const sw = e.target.closest(".swatch");
    if (sw) copy(sw.dataset.hex, `已复制 ${sw.dataset.hex}`);
  });

  $("#uploadRef").onchange = e => { acceptFile(e.target.files[0]); e.target.value = ""; };

  $("#btnReverse").onclick = async () => {
    showError("#reverseError", null);
    if (!keyOkFor(settings.reverseModels, $("#reverseModel").value)) { showError("#reverseError", "这个反推模型对应的 API Key 还没填，请到「设置」里填写"); return; }
    const res = await send({ type: "reverse", model: $("#reverseModel").value, detail: $("#detail").value });
    if (res.error) showError("#reverseError", res.error);
  };
  $("#reverseModel").onchange = e => saveSettings({ reverseModel: e.target.value }).then(s => settings = s);
  $("#detail").onchange = e => saveSettings({ detail: e.target.value }).then(s => settings = s);

  $$("#promptLangSeg button").forEach(b => b.onclick = async () => {
    settings = await saveSettings({ promptLang: b.dataset.lang });
    renderReverse();
    renderReverses();
    renderPose();
    fillPrompt();
  });
  $("#copyFull").onclick = () => copy($("#fullPrompt").textContent, "提示词已复制");

  $$("#modeSeg button").forEach(b => b.onclick = () => setMode(b.dataset.mode));
  $("#productSelect").onchange = () => fillPrompt();
  $("#productUseStyleRef").onchange = () => fillPrompt();
  $("#remakeUseRef").onchange = renderRefInfo;
  $("#genPrompt").oninput = () => { ui.promptDirty = true; };
  $("#btnRefill").onclick = () => fillPrompt({ force: true });

  $("#genModel").onchange = async e => {
    settings = await saveSettings({ genModel: e.target.value });
    renderModelOptions();
  };
  $("#ratio").onchange = e => saveSettings({ ratio: e.target.value }).then(s => settings = s);
  $("#quality").onchange = e => saveSettings({ quality: e.target.value }).then(s => settings = s);
  $("#resolution").onchange = e => saveSettings({ resolution: e.target.value }).then(s => settings = s);
  $("#count").onchange = e => saveSettings({ count: parseInt(e.target.value, 10) }).then(s => settings = s);
  $("#btnGenerate").onclick = generate;

  $$("#histSeg button").forEach(b => b.onclick = () => setHistSeg(b.dataset.h));
  $("#btnSavePalette").onclick = savePalette;
  $("#paletteList").onclick = onPaletteAction;
  $("#usePalette").onchange = e => { saveSettings({ usePalette: e.target.checked }).then(s => settings = s); renderEnhance(); };
  $("#usePose").onchange = e => { saveSettings({ usePose: e.target.checked }).then(s => settings = s); renderEnhance(); };
  $("#paletteSelect").onchange = e => { saveSettings({ paletteChoice: e.target.value }).then(s => settings = s); renderPaletteSelect(); renderRefInfo(); };
  $("#poseSendMode").onchange = e => { saveSettings({ poseSendMode: e.target.value }).then(s => settings = s); renderRefInfo(); };
  $("#poseUpload").onchange = e => { setPoseFromFile(e.target.files[0]); e.target.value = ""; };
  $("#poseUpload2").onchange = e => { setPoseFromFile(e.target.files[0]); e.target.value = ""; };
  $("#btnPoseFromRef").onclick = setPoseFromCapture;
  $("#btnPoseFromRef2").onclick = setPoseFromCapture;
  $("#btnPoseParse").onclick = async () => {
    const r = await send({ type: "parsePose", model: $("#reverseModel").value });
    if (r.error) toast("解析失败：" + r.error);
  };
  $("#poseImg").onclick = () => pose?.dataUrl && lightbox(pose.dataUrl);
  $("#revList").onclick = onReverseAction;
  $("#revSearch").oninput = () => { rev.shown = 30; renderReverses(); };
  $("#btnRevMore").onclick = () => { rev.shown += 30; renderReverses(); };
  $("#btnClearRev").onclick = async () => {
    if (!rev.list.length) return;
    if (!confirm(`清空全部 ${rev.list.length} 条反推记录？清空后无法恢复。`)) return;
    await clearReverses();
  };
  $("#recent").onclick = onTaskAction;
  $("#history").onclick = onTaskAction;
  $("#btnClearFailed").onclick = () => {
    const ids = tasks.filter(t => t.status === "failed" || t.status === "cancelled").map(t => t.id);
    if (ids.length) send({ type: "deleteTasks", ids });
  };

  $("#pFiles").onchange = e => { addProductFiles([...e.target.files]); e.target.value = ""; };
  $("#pImages").onclick = e => {
    const rm = e.target.closest("[data-rm]");
    if (rm) { ui.pImages.splice(+rm.dataset.rm, 1); renderProductForm(); }
  };
  $("#btnSaveProduct").onclick = saveProduct;
  $("#btnCancelProduct").onclick = resetProductForm;
  $("#productList").onclick = onProductAction;

  $("#btnShowKey").onclick = () => {
    const show = $("#sKey").type === "password";
    ["#sKey", "#sGoogleKey", "#sOpenaiKey"].forEach(sel => { $(sel).type = show ? "text" : "password"; });
    $("#btnShowKey").textContent = show ? "隐藏" : "显示";
  };
  $("#btnSaveSettings").onclick = saveSettingsForm;
  $("#btnExport").onclick = doExport;
  $("#importFile").onchange = e => { doImport(e.target.files[0]); e.target.value = ""; };
  $("#sTextModel").onchange = e => saveSettings({ textModel: e.target.value }).then(x => settings = x);
  $("#sSelCapture").onchange = e => saveSettings({ selectionCapture: e.target.checked }).then(x => settings = x);
  $("#btnResetModels").onclick = async () => {
    if (!confirm("恢复成内置的模型列表？你手动添加的模型会被移除。")) return;
    settings = await saveSettings({ reverseModels: DEFAULT_REVERSE_MODELS, genModels: DEFAULT_GEN_MODELS });
    renderSettingsForm();
    renderSelects();
    if (sync.vision.length || sync.image.length) renderSyncLists();
    toast("已恢复内置模型列表");
  };
  $("#btnSyncModels").onclick = syncModels;
  $("#syncFilterV").oninput = renderSyncLists;
  $("#syncFilterI").oninput = renderSyncLists;
  $("#syncResult").onclick = e => {
    const b = e.target.closest("[data-add]");
    if (b) addSyncedModel(b.dataset.add, b.dataset.id);
  };

  bindDropAndPaste();
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.capture) {
    const prevId = capture?.id;
    capture = changes.capture.newValue || null;
    renderCapture();
    renderRatioOptions();
    renderPaletteSelect();
    renderReverse();
    // 新的反推结果出来时自动填入提示词
    const key = capture?.reverse ? `${capture.id}:${capture.reverseAt || ""}` : null;
    if (key && key !== ui.lastFilledKey) {
      ui.lastFilledKey = key;
      fillPrompt({ force: true });
    } else if (capture?.id !== prevId) {
      renderRefInfo();
    }
  }
  if (changes.reverseHistoryRev) loadReverses();
  if (changes.palettes) {
    palettes = changes.palettes.newValue || [];
    renderPaletteLibrary();
    renderPaletteSelect();
    renderRefInfo();
  }
  if (changes.pose) {
    pose = changes.pose.newValue || null;
    // 右键设了姿势图时，自动打开姿势参考
    if (pose && !$("#usePose").checked) {
      $("#usePose").checked = true;
      saveSettings({ usePose: true }).then(s => settings = s);
    }
    renderEnhance();
  }
  if (changes.tasks) {
    tasks = changes.tasks.newValue || [];
    renderTasks();
  }
  if (changes.products) {
    products = changes.products.newValue || [];
    renderProducts();
    if (ui.mode === "product") fillPrompt();
  }
  if (changes.settings) {
    const before = Object.keys(PROVIDERS).map(p => hasKey(settings, p)).join();
    settings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
    if (Object.keys(PROVIDERS).map(p => hasKey(settings, p)).join() !== before) renderSelects();
    $("#keyWarning").classList.toggle("hidden", anyKey());
  }
});

async function init() {
  settings = await getSettings();
  setLang(settings.uiLang);
  document.body.classList.toggle("ui-en", settings.uiLang === "en");
  startAutoTranslate(document.body);
  $$("#uiLangSeg button").forEach(b => {
    b.classList.toggle("active", b.dataset.ui === settings.uiLang);
    b.onclick = async () => {
      if (b.dataset.ui === settings.uiLang) return;
      await saveSettings({ uiLang: b.dataset.ui });
      chrome.runtime.sendMessage({ type: "langChanged" }).catch(() => {});
      location.reload();
    };
  });
  const r = await chrome.storage.local.get("capture");
  capture = r.capture || null;
  if (capture?.reverse) ui.lastFilledKey = `${capture.id}:${capture.reverseAt || ""}`;
  tasks = await getTasks();
  await loadProducts();
  const extra = await chrome.storage.local.get(["palettes", "pose"]);
  palettes = extra.palettes || [];
  pose = extra.pose || null;

  renderSettingsForm();
  renderSelects();
  renderCapture();
  renderReverse();
  renderProducts();
  renderProductForm();
  renderTasks();
  $("#usePalette").checked = !!settings.usePalette;
  $("#usePose").checked = !!settings.usePose;
  $("#poseSendMode").value = settings.poseSendMode || "line";
  renderPaletteLibrary();
  renderEnhance();
  bindEvents();
  loadReverses();
  const ctx = {
    modelOptions,
    $, $$, esc, toast, copy, send, showError, lightbox, gotoTab, fillSelect, uid,
    getSettings: () => settings,
    setSettings: async patch => (settings = await saveSettings(patch)),
    getCapture: () => capture,
    getTasks: () => tasks,
    getMode: () => ui.mode,
    getReverse: () => capture?.reverse || null,
    langZh: () => settings.promptLang === "zh",
    setEditorPrompt: text => {
      $("#genPrompt").value = text;
      ui.promptDirty = true;
      gotoTab("create");
      renderRefInfo();
    },
    prepareJob, submitJob,
    // 「套用到我的产品」模式下，把场景提示词套到产品上；复刻模式原样返回
    wrapForMode: text => (ui.mode === "product" ? productPrompt(text, { scene: true }) || text : text),
    loadImageAsCapture: (dataUrl, name) => send({ type: "captureData", dataUrl, name })
  };
  hooks = initFeatures(ctx) || {};
  videoHooks = initVideo(ctx, hooks) || {};
  if (capture?.reverse) fillPrompt({ force: true });
  if (!anyKey()) gotoTab("settings");
}

init();
