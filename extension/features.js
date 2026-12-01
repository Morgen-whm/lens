// v2.0 新功能：批量清单、提示词变体、灵感抽卡台、关键词库、提示词库、作品收藏。
// 和 sidepanel.js 通过 ctx（它提供的工具和状态）以及返回的 hooks 交互。

import { generateVariants, composeKeywords, templateCompose, VARIANT_DIRECTIONS, KEYWORD_AXES, findModel, providerOf, hasKey, PROVIDERS } from "./lib/api.js";
import { getLang } from "./lib/i18n.js";
const LOCALE = () => (getLang() === "en" ? "en-US" : "zh-CN");
import { SEED_KEYWORDS } from "./lib/seeds.js";
import { addWork, listWorks, deleteWork, resolveImageUrl } from "./lib/db.js";
import { normalizeImage, fetchImageBlob } from "./lib/image.js";

const MAX_BATCH = 30;
const DEFAULT_DIRS = ["same_style_new_subject", "same_composition_new_scene", "ecommerce"];
const CAT_LABELS = { style: "风格", subject: "主体", composition: "构图", color: "色彩", motion: "动态", other: "其他" };

export function initFeatures(ctx) {
  const { $, $$, esc, toast, copy, send, showError, lightbox, uid } = ctx;
  const st = {
    batch: [],
    variants: null,        // { captureId, list }
    deck: {},              // { axis: { zh, en, locked } }
    deckResult: null,      // { title, prompt_en, prompt_zh } | { template: true, ... }
    keywords: [],
    kwFilter: "all",
    prompts: [],
    works: []
  };
  const zh = () => ctx.langZh();
  const pick = v => (zh() ? v.prompt_zh || v.prompt_en : v.prompt_en || v.prompt_zh);
  const textModel = () => { const s = ctx.getSettings(); return s.textModel || s.reverseModel; };
  const needKey = () => {
    const s = ctx.getSettings();
    const provider = providerOf(findModel(s.reverseModels, textModel()));
    if (!hasKey(s, provider)) throw new Error(`文本模型走 ${PROVIDERS[provider].label}，请先在「设置」里填写对应的 API Key（或在设置里换一个文本模型）`);
  };

  // =============== 批量清单 ===============

  async function saveBatch(list) {
    st.batch = list;
    await chrome.storage.local.set({ batchItems: list });
    renderBatch();
  }

  // items: [{ prompt, title, wrap, source }]
  async function addToBatch(items) {
    const clean = items.filter(i => i.prompt && i.prompt.trim()).map(i => ({
      id: uid("bi"), prompt: i.prompt.trim(), title: i.title || "", wrap: !!i.wrap, source: i.source || ""
    }));
    if (!clean.length) return;
    const room = MAX_BATCH - st.batch.length;
    if (room <= 0) { toast(`批量清单最多 ${MAX_BATCH} 条，先生成或清掉一些`); return; }
    await saveBatch([...st.batch, ...clean.slice(0, room)]);
    toast(clean.length > room ? `只加入了 ${room} 条（上限 ${MAX_BATCH} 条）` : `已加入批量清单（共 ${st.batch.length} 条）`);
  }

  function renderBatch() {
    const productMode = ctx.getMode() === "product";
    const per = parseInt($("#count").value, 10) || 1;
    $("#batchCount").textContent = st.batch.length ? `（${st.batch.length} 条）` : "";
    $("#batchList").innerHTML = st.batch.length ? st.batch.map((b, i) => `
      <div class="bitem" data-id="${esc(b.id)}">
        <div class="bitem-head">
          <span class="bnum">${i + 1}</span>
          <b>${esc(b.title || b.prompt.slice(0, 24))}</b>
          ${b.source ? `<span class="tagx">${esc(b.source)}</span>` : ""}
          ${productMode && b.wrap ? `<span class="tagx accent">套用产品</span>` : ""}
          <span class="bitem-acts">
            <button class="link-btn" data-bi="edit">编辑</button>
            <button class="link-btn" data-bi="remove" style="color:var(--danger)">移除</button>
          </span>
        </div>
        <div class="bprompt">${esc(b.prompt)}</div>
        <textarea class="bedit hidden" rows="4">${esc(b.prompt)}</textarea>
      </div>`).join("")
      : `<div class="empty">还没有内容。可以从提示词变体、灵感抽卡、提示词库、或编辑框下面的「＋ 加入批量清单」添加。</div>`;
    const total = st.batch.length * per;
    $("#batchInfo").textContent = st.batch.length ? `共 ${st.batch.length} 条 × 每条 ${per} 张 = ${total} 张` : "";
    $("#btnBatchGo").disabled = !st.batch.length;
    $("#btnBatchGo").textContent = st.batch.length ? `全部生成（${total} 张）` : "全部生成";
  }

  async function runBatch() {
    showError("#batchError", null);
    if (!st.batch.length) return;
    const per = parseInt($("#count").value, 10) || 1;
    const total = st.batch.length * per;
    if (total > 12 && !confirm(`将一次生成 ${total} 张图，会按 APIMart 的价格扣费。确定继续吗？`)) return;
    const btn = $("#btnBatchGo");
    btn.disabled = true;
    const errors = [];
    let ok = 0;
    for (let i = 0; i < st.batch.length; i++) {
      const b = st.batch[i];
      btn.textContent = `提交中 ${i + 1}/${st.batch.length}…`;
      try {
        const job = await ctx.prepareJob(b.prompt, { wrap: b.wrap });
        job.batchLabel = b.title || null;
        await ctx.submitJob(job);
        ok++;
      } catch (e) {
        errors.push(`第 ${i + 1} 条：${e.message}`);
        // 设置类错误（没填 Key、没选产品等）每条都会一样，没必要继续
        if (/API Key|产品|色卡|姿势|参考图/.test(e.message)) break;
      }
      await new Promise(r => setTimeout(r, 250));
    }
    btn.disabled = false;
    renderBatch();
    if (errors.length) showError("#batchError", errors.join("\n"));
    if (ok) {
      toast(`已提交 ${ok} 条，结果会陆续出现在「最近结果」里`);
      // 提交成功的条目从清单里移除，失败的留下方便重试
      if (!errors.length) await saveBatch([]);
    }
  }

  async function onBatchClick(e) {
    const btn = e.target.closest("[data-bi]");
    if (!btn) return;
    const item = btn.closest(".bitem");
    const id = item.dataset.id;
    if (btn.dataset.bi === "remove") {
      await saveBatch(st.batch.filter(b => b.id !== id));
    } else if (btn.dataset.bi === "edit") {
      const ta = item.querySelector(".bedit");
      if (ta.classList.contains("hidden")) {
        ta.classList.remove("hidden");
        item.querySelector(".bprompt").classList.add("hidden");
        btn.textContent = "保存";
        ta.focus();
      } else {
        await saveBatch(st.batch.map(b => (b.id === id ? { ...b, prompt: ta.value.trim() || b.prompt } : b)));
      }
    }
  }

  // =============== 提示词变体 ===============

  function renderVarDirs() {
    const chosen = ctx.getSettings().varDirs || DEFAULT_DIRS;
    $("#varDirs").innerHTML = VARIANT_DIRECTIONS.map(d => `
      <label class="chip ${chosen.includes(d.id) ? "on" : ""}" title="${esc(d.desc)}">
        <input type="checkbox" value="${esc(d.id)}" ${chosen.includes(d.id) ? "checked" : ""} hidden>${esc(d.label)}
      </label>`).join("");
  }

  function renderVariants() {
    const cap = ctx.getCapture();
    const list = st.variants && cap && st.variants.captureId === cap.id ? st.variants.list : [];
    const dirLabel = id => VARIANT_DIRECTIONS.find(d => d.id === id)?.label || "";
    $("#varList").innerHTML = list.map((v, i) => `
      <div class="var" data-i="${i}">
        <div class="var-head"><span class="tagx">${esc(dirLabel(v.direction))}</span><b>${esc(v.title)}</b></div>
        ${v.change ? `<div class="muted small">改动：${esc(v.change)}</div>` : ""}
        <p class="var-prompt">${esc(pick(v))}</p>
        <div class="task-actions">
          <button class="link-btn" data-var="editor">放进编辑框</button>
          <button class="link-btn" data-var="batch">＋ 加入批量</button>
          <button class="link-btn" data-var="save">☆ 收藏</button>
          <button class="link-btn" data-var="copy">复制</button>
        </div>
      </div>`).join("");
    $("#btnVarAll").classList.toggle("hidden", !list.length);
  }

  async function runVariants() {
    showError("#varError", null);
    const rev = ctx.getReverse();
    if (!rev) { showError("#varError", "先反推一张图"); return; }
    const directions = $$("#varDirs input:checked").map(i => i.value);
    if (!directions.length) { showError("#varError", "至少选一个方向"); return; }
    const btn = $("#btnVariants");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span>`;
    try {
      needKey();
      const list = await generateVariants(ctx.getSettings(), textModel(), {
        reverse: rev, directions, perDirection: parseInt($("#varPer").value, 10) || 1, extra: $("#varExtra").value.trim()
      });
      st.variants = { captureId: ctx.getCapture()?.id, list };
      await chrome.storage.local.set({ variants: st.variants });
      renderVariants();
    } catch (e) {
      showError("#varError", e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "生成变体";
    }
  }

  async function onVariantClick(e) {
    const btn = e.target.closest("[data-var]");
    if (!btn) return;
    const v = st.variants?.list?.[+btn.closest(".var").dataset.i];
    if (!v) return;
    const text = pick(v);
    switch (btn.dataset.var) {
      case "editor": ctx.setEditorPrompt(ctx.wrapForMode(text)); toast("已放进编辑框"); break;
      case "batch": await addToBatch([{ prompt: text, title: v.title, wrap: true, source: "变体" }]); break;
      case "save": await savePrompt({ prompt: text, title: v.title, source: "变体", thumb: ctx.getCapture()?.thumb }); break;
      case "copy": copy(text, "提示词已复制"); break;
    }
  }

  // =============== 灵感抽卡台 ===============

  function poolFor(axis) {
    const own = st.keywords.filter(k => k.category === axis).map(k => ({ zh: k.zh || k.text, en: k.en || k.text, own: true }));
    if ($("#deckSeeds").checked && own.length < 6) {
      const seen = new Set(own.map(k => k.zh));
      own.push(...SEED_KEYWORDS[axis].filter(([z]) => !seen.has(z)).map(([z, en]) => ({ zh: z, en, own: false })));
    }
    return own;
  }

  function drawOne(axis, avoid) {
    const pool = poolFor(axis);
    if (!pool.length) return null;
    const choices = pool.length > 1 ? pool.filter(k => k.zh !== avoid) : pool;
    return choices[Math.floor(Math.random() * choices.length)];
  }

  async function saveDeck() { await chrome.storage.local.set({ deck: st.deck }); }

  function drawDeck(onlyAxis) {
    for (const { id } of KEYWORD_AXES) {
      if (onlyAxis && id !== onlyAxis) continue;
      const cur = st.deck[id];
      if (cur?.locked && !onlyAxis) continue;
      const k = drawOne(id, cur?.zh);
      st.deck[id] = k ? { zh: k.zh, en: k.en, own: k.own, locked: !!cur?.locked } : null;
    }
    saveDeck();
    renderDeck();
  }

  function renderDeck() {
    $("#deck").innerHTML = KEYWORD_AXES.map(({ id, label }) => {
      const c = st.deck[id];
      const ownCount = st.keywords.filter(k => k.category === id).length;
      return `<div class="deck-row ${c?.locked ? "locked" : ""}" data-axis="${id}">
        <span class="deck-axis">${label}<small>${ownCount ? `库里 ${ownCount} 个` : "库里还没有"}</small></span>
        <div class="deck-card">${c ? (getLang() === "en"
          ? `<b>${esc(c.en || c.zh)}</b><small>${c.own ? "" : "built-in"}</small>`
          : `<b>${esc(c.zh)}</b><small>${esc(c.en)}${c.own ? "" : " · 内置"}</small>`) : `<span class="muted small">没有可抽的词</span>`}</div>
        <button class="deck-btn" data-deckact="lock" title="${c?.locked ? "解锁" : "锁定"}">${c?.locked ? "🔒" : "🔓"}</button>
        <button class="deck-btn" data-deckact="redraw" title="重抽这一项">↻</button>
      </div>`;
    }).join("");
  }

  function currentCombo(lang) {
    const out = {};
    for (const { id } of KEYWORD_AXES) out[id] = st.deck[id] ? (lang === "zh" ? st.deck[id].zh : st.deck[id].en) : "";
    return out;
  }

  function showDeckResult(r) {
    st.deckResult = r;
    $("#deckResult").classList.toggle("hidden", !r);
    if (!r) return;
    $("#deckTitle").textContent = r.title || "";
    $("#deckPrompt").textContent = pick(r);
  }

  async function deckAI() {
    showError("#deckError", null);
    const btn = $("#btnDeckAI");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span>`;
    try {
      needKey();
      const [r] = await composeKeywords(ctx.getSettings(), textModel(), [currentCombo("zh")], $("#deckExtra").value.trim());
      showDeckResult(r);
    } catch (e) {
      showError("#deckError", e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "AI 写成完整提示词";
    }
  }

  async function deckMulti() {
    showError("#deckMultiError", null);
    const n = parseInt($("#deckMulti").value, 10) || 5;
    const combos = [];
    for (let i = 0; i < n; i++) {
      const c = {};
      for (const { id } of KEYWORD_AXES) {
        const cur = st.deck[id];
        c[id] = cur?.locked ? cur.zh : (drawOne(id)?.zh || "");
      }
      combos.push(c);
    }
    const btn = $("#btnDeckMulti");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span> 正在写 ${n} 组…`;
    try {
      needKey();
      const list = await composeKeywords(ctx.getSettings(), textModel(), combos, $("#deckExtra").value.trim());
      await addToBatch(list.map(r => ({ prompt: pick(r), title: r.title, wrap: true, source: "抽卡" })));
      ctx.gotoTab("create");
      document.getElementById("batchCard").scrollIntoView({ behavior: "smooth" });
    } catch (e) {
      showError("#deckMultiError", e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "连抽并加入批量";
    }
  }

  // =============== 关键词库 ===============

  function renderKeywords() {
    const all = st.keywords;
    const counts = { all: all.length, none: all.filter(k => !k.classified).length };
    for (const c of Object.keys(CAT_LABELS)) counts[c] = all.filter(k => k.category === c).length;
    $("#kwCount").textContent = `（共 ${all.length} 个）`;
    const filters = [["all", "全部"], ...KEYWORD_AXES.map(a => [a.id, a.label]), ["other", "其他"], ["none", "未分类"]];
    $("#kwFilter").innerHTML = filters.map(([id, label]) =>
      `<button class="chip ${st.kwFilter === id ? "on" : ""}" data-kwf="${id}">${label} ${counts[id] || 0}</button>`).join("");
    const q = $("#kwSearch").value.trim().toLowerCase();
    let list = all.filter(k => st.kwFilter === "all" ? true : st.kwFilter === "none" ? !k.classified : k.category === st.kwFilter);
    if (q) list = list.filter(k => [k.text, k.zh, k.en].some(x => x && x.toLowerCase().includes(q)));
    const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
    $("#kwList").innerHTML = list.slice(0, 400).map(k => {
      const src = k.sources?.[k.sources.length - 1];
      return `<div class="kw" data-id="${esc(k.id)}">
        <div class="kw-main">
          ${getLang() === "en"
            ? `<b>${esc(k.en || k.text)}</b>${k.count > 1 ? `<span class="tagx">×${k.count}</span>` : ""}<small>${!k.classified ? "分类中…" : (k.text !== (k.en || k.text) ? esc(k.text) : "")}</small>`
            : `<b>${esc(k.zh || k.text)}</b>${k.count > 1 ? `<span class="tagx">×${k.count}</span>` : ""}<small>${esc(k.en || (k.classified ? "" : "分类中…"))}</small>`}
          ${src ? `<a class="kw-src" href="${esc(src.url)}" target="_blank" title="${esc(src.title)}">${esc(host(src.url))}</a>` : ""}
        </div>
        <select data-kwcat>
          <option value="">未分类</option>
          ${Object.entries(CAT_LABELS).map(([v, l]) => `<option value="${v}" ${k.category === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
        <button class="link-btn" data-kwdel style="color:var(--danger)">删除</button>
      </div>`;
    }).join("") || `<div class="empty">${all.length ? "没有匹配的关键词" : "还没有关键词。在任意网页选中文字，点「＋ 收藏关键词」就会存到这里。"}</div>`;
  }

  async function updateKeywords(fn) {
    const { keywords = [] } = await chrome.storage.local.get("keywords");
    await chrome.storage.local.set({ keywords: fn(keywords) });
  }

  async function onKwClick(e) {
    const f = e.target.closest("[data-kwf]");
    if (f) { st.kwFilter = f.dataset.kwf; renderKeywords(); return; }
    const del = e.target.closest("[data-kwdel]");
    if (del) {
      const id = del.closest(".kw").dataset.id;
      await updateKeywords(list => list.filter(k => k.id !== id));
    }
  }

  async function onKwChange(e) {
    const sel = e.target.closest("[data-kwcat]");
    if (!sel) return;
    const id = sel.closest(".kw").dataset.id;
    await updateKeywords(list => list.map(k => (k.id === id ? { ...k, category: sel.value || null, classified: !!sel.value || k.classified } : k)));
  }

  async function addKeywordManual() {
    const text = $("#kwNew").value.trim();
    if (!text) return;
    const r = await send({ type: "saveKeyword", text });
    $("#kwNew").value = "";
    toast(r.error ? "添加失败：" + r.error : r.duplicate ? "已经在库里了" : "已添加，正在自动分类");
  }

  function dimToCategory(name) {
    const n = String(name || "");
    if (/风格|画风|质感|笔触|成像|材质|工艺|情绪|氛围/.test(n)) return "style";
    if (/主体|人物|角色|产品|造型|服装|道具|元素/.test(n)) return "subject";
    if (/构图|镜头|视角|版式|布局|景别|层级|图层|节奏/.test(n)) return "composition";
    if (/色|光/.test(n)) return "color";
    if (/动作|姿|表情|动态|身形/.test(n)) return "motion";
    return null;
  }

  async function saveKeywordFromDim(value, dimName) {
    const cap = ctx.getCapture();
    const r = await send({ type: "saveKeyword", text: value.slice(0, 60), category: dimToCategory(dimName), pageUrl: cap?.pageUrl, pageTitle: cap?.pageTitle });
    toast(r.error ? "收藏失败：" + r.error : r.duplicate ? "已经在关键词库里了" : "已收藏到关键词库");
  }

  // =============== 提示词库 ===============

  async function savePrompt({ prompt, title, source, thumb }) {
    const text = String(prompt || "").trim();
    if (!text) { toast("提示词是空的"); return; }
    const { prompts = [] } = await chrome.storage.local.get("prompts");
    if (prompts.some(p => p.prompt === text)) { toast("这条提示词已经收藏过了"); return; }
    const item = { id: uid("pr"), title: (title || text.slice(0, 18)).trim(), prompt: text, source: source || "", thumb: thumb || null, created: Date.now() };
    await chrome.storage.local.set({ prompts: [item, ...prompts] });
    toast("已收藏到提示词库");
  }

  function renderPrompts() {
    const q = $("#prSearch").value.trim().toLowerCase();
    const list = q ? st.prompts.filter(p => (p.title + " " + p.prompt).toLowerCase().includes(q)) : st.prompts;
    $("#prCount").textContent = `（共 ${st.prompts.length} 条）`;
    $("#prList").innerHTML = list.map(p => `
      <div class="pr" data-id="${esc(p.id)}">
        <div class="pr-head">
          ${p.thumb ? `<img src="${esc(p.thumb)}">` : ""}
          <div><b>${esc(p.title)}</b><small>${esc(p.source || "手动")} · ${new Date(p.created).toLocaleDateString(LOCALE())}</small></div>
        </div>
        <p class="pr-prompt">${esc(p.prompt)}</p>
        <div class="task-actions">
          <button class="link-btn" data-pr="editor">放进编辑框</button>
          <button class="link-btn" data-pr="batch">＋ 加入批量</button>
          <button class="link-btn" data-pr="copy">复制</button>
          <button class="link-btn" data-pr="rename">重命名</button>
          <button class="link-btn" data-pr="delete" style="color:var(--danger)">删除</button>
        </div>
      </div>`).join("") || `<div class="empty">${st.prompts.length ? "没有匹配的提示词" : "还没有收藏。在反推结果、变体、抽卡结果、编辑框或生图记录上点「☆ 收藏」。"}</div>`;
  }

  async function onPromptClick(e) {
    const pr = e.target.closest(".pr-prompt");
    if (pr) { pr.classList.toggle("open"); return; }
    const btn = e.target.closest("[data-pr]");
    if (!btn) return;
    const id = btn.closest(".pr").dataset.id;
    const p = st.prompts.find(x => x.id === id);
    if (!p) return;
    switch (btn.dataset.pr) {
      case "editor": ctx.setEditorPrompt(p.prompt); toast("已放进编辑框"); break;
      case "batch": await addToBatch([{ prompt: p.prompt, title: p.title, wrap: false, source: "提示词库" }]); break;
      case "copy": copy(p.prompt, "提示词已复制"); break;
      case "rename": {
        const name = prompt("新名字", p.title);
        if (name && name.trim()) await chrome.storage.local.set({ prompts: st.prompts.map(x => (x.id === id ? { ...x, title: name.trim() } : x)) });
        break;
      }
      case "delete":
        if (confirm(`删除「${p.title}」？`)) await chrome.storage.local.set({ prompts: st.prompts.filter(x => x.id !== id) });
        break;
    }
  }

  // =============== 作品收藏 ===============

  async function loadWorks() {
    try { st.works = await listWorks(); } catch { st.works = []; }
    renderWorks();
  }

  async function saveWorkFromTask(t) {
    if (!t?.urls?.length) return;
    if (st.works.some(w => w.taskId === t.id)) { toast("这张已经收藏过了"); return; }
    toast("正在收藏…");
    try {
      const img = await normalizeImage(await fetchImageBlob(await resolveImageUrl(t.urls[0])));
      await addWork({
        id: uid("wk"), taskId: t.id, created: Date.now(),
        prompt: t.basePrompt || t.prompt, model: t.model, ratio: t.ratio,
        productName: t.productName || null, files: t.files || [],
        dataUrl: img.dataUrl, thumb: img.thumb, width: img.width, height: img.height
      });
      toast("已收藏到作品");
    } catch (e) {
      toast("收藏失败：" + (/下载失败/.test(e.message) ? "线上图片已过期" : e.message));
    }
  }

  function renderWorks() {
    $("#wkCount").textContent = `（共 ${st.works.length} 张）`;
    const models = ctx.getSettings().genModels;
    $("#wkList").innerHTML = st.works.map(w => `
      <div class="mini wk" data-id="${esc(w.id)}">
        <div class="mini-img"><img src="${esc(w.thumb)}" data-wk="zoom"></div>
        <div class="mini-meta" title="${esc(w.prompt)}">${esc((models.find(m => m.id === w.model)?.label || w.model || "").split("（")[0])} · ${new Date(w.created).toLocaleDateString(LOCALE())}</div>
        <div class="mini-acts">
          <button class="link-btn" data-wk="reuse">复用</button>
          <button class="link-btn" data-wk="ref">做参考图</button>
          <button class="link-btn" data-wk="copy">复制</button>
          <button class="link-btn" data-wk="delete" style="color:var(--danger)">删除</button>
        </div>
      </div>`).join("") || `<div class="empty">还没有收藏作品</div>`;
  }

  async function onWorkClick(e) {
    const btn = e.target.closest("[data-wk]");
    if (!btn) return;
    const w = st.works.find(x => x.id === btn.closest(".wk").dataset.id);
    if (!w) return;
    switch (btn.dataset.wk) {
      case "zoom": lightbox(w.dataUrl); break;
      case "reuse": ctx.setEditorPrompt(w.prompt); toast("提示词已放进编辑框"); break;
      case "ref": await ctx.loadImageAsCapture(w.dataUrl, "收藏的作品"); ctx.gotoTab("create"); toast("已设为参考图，可以反推或复刻"); break;
      case "copy": copy(w.prompt, "提示词已复制"); break;
      case "delete": if (confirm("删除这张收藏？（本地下载的文件不受影响）")) await deleteWork(w.id); break;
    }
  }

  // =============== 素材页切换 ===============

  function setAssetSeg(which) {
    $$("#assetSeg button").forEach(b => b.classList.toggle("active", b.dataset.a === which));
    const map = { products: "#aProducts", keywords: "#aKeywords", prompts: "#aPrompts", works: "#aWorks", palettes: "#aPalettes" };
    for (const [k, sel] of Object.entries(map)) $(sel).classList.toggle("hidden", k !== which);
  }

  // =============== 绑定事件 ===============

  $$("#assetSeg button").forEach(b => b.addEventListener("click", () => setAssetSeg(b.dataset.a)));

  $("#batchList").addEventListener("click", onBatchClick);
  $("#btnBatchGo").addEventListener("click", runBatch);
  $("#btnBatchClear").addEventListener("click", async () => {
    if (st.batch.length && confirm(`清空批量清单里的 ${st.batch.length} 条？`)) await saveBatch([]);
  });
  $("#count").addEventListener("change", renderBatch);
  $("#modeSeg").addEventListener("click", () => setTimeout(renderBatch, 0));
  $("#btnEditorToBatch").addEventListener("click", () =>
    addToBatch([{ prompt: $("#genPrompt").value, title: "", wrap: false, source: "编辑框" }]));
  $("#btnSaveEditorPrompt").addEventListener("click", () => {
    // 产品模式下提示词开头都是固定模板，用「产品名 + 反推类型」当标题更好认
    const rev = ctx.getReverse();
    const product = $("#productSelect").selectedOptions[0]?.textContent.split("（")[0];
    const title = ctx.getMode() === "product" && product
      ? `${product} · ${rev?.type || "详情图"}`
      : (rev?.type ? `${rev.type} · ${new Date().toLocaleDateString(LOCALE())}` : "");
    savePrompt({ prompt: $("#genPrompt").value, title, source: "编辑框", thumb: ctx.getCapture()?.thumb });
  });
  $("#btnRevToBatch").addEventListener("click", () => {
    const r = ctx.getReverse();
    if (r) addToBatch([{ prompt: pick(r), title: r.type || "反推", wrap: false, source: "反推" }]);
  });
  $("#btnSaveRevPrompt").addEventListener("click", () => {
    const r = ctx.getReverse();
    if (r) savePrompt({ prompt: pick(r), title: `${r.type || "反推"} · ${new Date().toLocaleDateString(LOCALE())}`, source: "反推", thumb: ctx.getCapture()?.thumb });
  });

  $("#varDirs").addEventListener("change", async e => {
    const chosen = $$("#varDirs input:checked").map(i => i.value);
    e.target.closest(".chip")?.classList.toggle("on", e.target.checked);
    await ctx.setSettings({ varDirs: chosen });
  });
  $("#btnVariants").addEventListener("click", runVariants);
  $("#varList").addEventListener("click", onVariantClick);
  $("#btnVarAll").addEventListener("click", () => {
    const list = st.variants?.list || [];
    addToBatch(list.map(v => ({ prompt: pick(v), title: v.title, wrap: true, source: "变体" })));
  });

  $("#deck").addEventListener("click", e => {
    const btn = e.target.closest("[data-deckact]");
    if (!btn) return;
    const axis = btn.closest(".deck-row").dataset.axis;
    if (btn.dataset.deckact === "lock") {
      if (st.deck[axis]) st.deck[axis].locked = !st.deck[axis].locked;
      saveDeck();
      renderDeck();
    } else {
      drawDeck(axis);
    }
  });
  $("#btnDeckAll").addEventListener("click", () => drawDeck());
  $("#deckSeeds").addEventListener("change", e => { ctx.setSettings({ deckSeeds: e.target.checked }); renderDeck(); });
  $("#btnDeckTemplate").addEventListener("click", () => {
    showError("#deckError", null);
    showDeckResult({ title: "直接组合", prompt_en: templateCompose(currentCombo("en"), false), prompt_zh: templateCompose(currentCombo("zh"), true) });
  });
  $("#btnDeckAI").addEventListener("click", deckAI);
  $("#btnDeckMulti").addEventListener("click", deckMulti);
  $("#deckResult").addEventListener("click", async e => {
    const btn = e.target.closest("[data-deck]");
    const r = st.deckResult;
    if (!btn || !r) return;
    const text = pick(r);
    switch (btn.dataset.deck) {
      case "editor": ctx.setEditorPrompt(ctx.wrapForMode(text)); toast("已放进编辑框"); break;
      case "batch": await addToBatch([{ prompt: text, title: r.title, wrap: true, source: "抽卡" }]); break;
      case "save": await savePrompt({ prompt: text, title: r.title, source: "抽卡" }); break;
      case "copy": copy(text, "提示词已复制"); break;
    }
  });

  $("#kwFilter").addEventListener("click", onKwClick);
  $("#kwList").addEventListener("click", onKwClick);
  $("#kwList").addEventListener("change", onKwChange);
  $("#kwSearch").addEventListener("input", renderKeywords);
  $("#btnKwAdd").addEventListener("click", addKeywordManual);
  $("#kwNew").addEventListener("keydown", e => { if (e.key === "Enter") addKeywordManual(); });
  $("#btnKwClassify").addEventListener("click", async () => {
    const r = await send({ type: "classifyKeywords" });
    toast(r.error ? "整理失败：" + r.error : r.count ? `已整理 ${r.count} 个关键词` : "没有需要整理的关键词");
  });

  $("#prSearch").addEventListener("input", renderPrompts);
  $("#prList").addEventListener("click", onPromptClick);
  $("#wkList").addEventListener("click", onWorkClick);

  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch.batchItems) { st.batch = ch.batchItems.newValue || []; renderBatch(); }
    if (ch.keywords) { st.keywords = ch.keywords.newValue || []; renderKeywords(); renderDeck(); }
    if (ch.prompts) { st.prompts = ch.prompts.newValue || []; renderPrompts(); }
    if (ch.worksRev) loadWorks();
    if (ch.capture) renderVariants();
    if (ch.settings && ch.settings.newValue?.promptLang !== ch.settings.oldValue?.promptLang) {
      renderVariants();
      if (st.deckResult) showDeckResult(st.deckResult);
    }
  });

  // =============== 初始化 ===============

  (async () => {
    const r = await chrome.storage.local.get(["batchItems", "keywords", "prompts", "variants", "deck"]);
    st.batch = r.batchItems || [];
    st.keywords = r.keywords || [];
    st.prompts = r.prompts || [];
    st.variants = r.variants || null;
    st.deck = r.deck || {};
    $("#deckSeeds").checked = ctx.getSettings().deckSeeds !== false;
    renderVarDirs();
    renderVariants();
    renderBatch();
    renderKeywords();
    renderPrompts();
    if (!KEYWORD_AXES.some(a => st.deck[a.id])) drawDeck(); else renderDeck();
    loadWorks();
  })();

  return { setAssetSeg, saveWorkFromTask, savePrompt, saveKeywordFromDim, addToBatch };
}
