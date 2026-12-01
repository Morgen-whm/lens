// v2.1 视频反推：本地视频 / 视频直链 / 网页视频（关键帧），拆出分镜表和视频提示词。
// 网页视频的取帧由 content.js + background.js 完成；这里负责本地文件、界面和记录。

import { dimsList, uploadVideo, uploadVideoGoogle, MAX_VIDEO_BYTES, findModel, providerOf, hasKey, PROVIDERS } from "./lib/api.js";
import { getLang } from "./lib/i18n.js";
const LOCALE = () => (getLang() === "en" ? "en-US" : "zh-CN");
import { listVideoRecords, deleteVideoRecord } from "./lib/db.js";

const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];

function fmt(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function initVideo(ctx, hooks) {
  const { $, $$, esc, toast, copy, send, showError, lightbox, uid, fillSelect } = ctx;
  let video = null;
  let records = [];
  let openFrame = -1;

  const zh = () => ctx.langZh();
  const pick = r => (zh() ? r.prompt_zh || r.prompt_en : r.prompt_en || r.prompt_zh) || "";

  async function setVideo(v) {
    video = v;
    await chrome.storage.local.set({ video: v });
  }
  async function patch(id, p) {
    const { video: cur } = await chrome.storage.local.get("video");
    if (!cur || cur.id !== id) return;
    await setVideo({ ...cur, ...p });
  }

  // ---------------- 模型选择 ----------------

  function renderModelSelect() {
    const s = ctx.getSettings();
    const list = s.reverseModels.filter(m => providerOf(m) === "google" || (providerOf(m) === "apimart" && (m.format === "gemini" || /^gemini/i.test(m.id))));
    fillSelect("#videoModel", ctx.modelOptions(list), s.videoModel);
    if ($("#videoModel").value && $("#videoModel").value !== s.videoModel) ctx.setSettings({ videoModel: $("#videoModel").value });
    $("#videoDetail").value = s.videoDetail || "detailed";
  }

  // ---------------- 本地视频 / 直链 ----------------

  // 在面板里用 <video> 解码，按时间点画到 canvas 上取关键帧（本地文件不受跨域限制）
  async function extractFrames(blob) {
    const url = URL.createObjectURL(blob);
    const el = document.createElement("video");
    el.muted = true;
    el.preload = "auto";
    el.src = url;
    try {
      await new Promise((resolve, reject) => {
        el.onloadedmetadata = resolve;
        el.onerror = () => reject(new Error("浏览器无法解码这个视频，换成 H.264 编码的 mp4 试试"));
        setTimeout(() => reject(new Error("读取视频超时")), 15000);
      });
      const duration = Number.isFinite(el.duration) ? el.duration : 0;
      const count = duration ? Math.max(6, Math.min(16, Math.round(duration / 3))) : 1;
      const frames = [];
      for (let i = 0; i < count; i++) {
        const t = duration ? Math.min(duration - 0.05, duration * (i + 0.5) / count) : 0;
        await new Promise(resolve => {
          const done = () => { el.removeEventListener("seeked", done); resolve(); };
          el.addEventListener("seeked", done);
          el.currentTime = t;
          setTimeout(done, 3000);
        });
        const scale = Math.min(1, 768 / Math.max(el.videoWidth || 1, el.videoHeight || 1));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(el.videoWidth * scale));
        c.height = Math.max(1, Math.round(el.videoHeight * scale));
        c.getContext("2d").drawImage(el, 0, 0, c.width, c.height);
        frames.push({ t, dataUrl: c.toDataURL("image/jpeg", 0.82) });
      }
      return { frames, duration, width: el.videoWidth, height: el.videoHeight };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function handleVideoBlob(blob, name, extra = {}) {
    showError("#vidError", null);
    const type = blob.type || (/\.webm$/i.test(name) ? "video/webm" : /\.mov$/i.test(name) ? "video/quicktime" : "video/mp4");
    if (!VIDEO_TYPES.includes(type) && !type.startsWith("video/")) { showError("#vidError", "只支持 mp4 / mov / webm 视频"); return; }
    if (blob.size > MAX_VIDEO_BYTES) {
      showError("#vidError", `视频有 ${(blob.size / 1048576).toFixed(1)}MB，超过 50MB 上限。可以先压缩或剪短；或者在网页上播放它，用「反推视频」按钮取关键帧分析。`);
      return;
    }
    const id = uid("vid");
    await setVideo({
      id, source: extra.source || "file", status: "loading", step: "正在读取视频…",
      name, pageUrl: extra.pageUrl || null, pageTitle: extra.pageTitle || name,
      frames: [], fileUrl: null, mime: type, size: blob.size,
      reverse: null, reverseStatus: "idle", created: Date.now()
    });
    let info;
    try {
      info = await extractFrames(blob);
    } catch (e) {
      // 浏览器解码不了也不要紧，上传后模型仍然能看完整视频
      info = { frames: [], duration: null, width: null, height: null };
      console.warn(e);
    }
    await patch(id, { ...info, step: "正在上传视频…" });
    try {
      const s = ctx.getSettings();
      // 上传到当前视频反推模型所在的渠道
      const provider = providerOf(findModel(s.reverseModels, $("#videoModel").value || s.videoModel));
      if (!hasKey(s, provider)) throw new Error(`请先到「设置」里填写 ${PROVIDERS[provider].label} API Key`);
      const typed = new Blob([blob], { type });
      const up = provider === "google"
        ? await uploadVideoGoogle(s, typed, type, name || "video")
        : await uploadVideo(s, typed, name || "video.mp4");
      await patch(id, { fileUrl: up.url, fileExpires: up.expires_at, fileProvider: provider, mime: up.mime || type, status: "ready", step: "" });
    } catch (e) {
      if (info.frames.length) {
        await patch(id, { status: "ready", step: "", fullNote: `上传失败（${e.message}），将用关键帧分析（没有声音）` });
      } else {
        await patch(id, { status: "error", error: "上传失败：" + e.message });
      }
    }
  }

  async function loadFromUrl() {
    const url = $("#vidUrl").value.trim();
    if (!url) return;
    if (!/^https?:/i.test(url)) { showError("#vidError", "请粘贴 http(s) 开头的视频链接"); return; }
    if (/\.m3u8|\.mpd/i.test(url)) { showError("#vidError", "这是流媒体链接（m3u8），不能直接下载。可以打开这个视频的网页，用「反推视频」按钮取关键帧。"); return; }
    const btn = $("#btnVidUrl");
    btn.disabled = true;
    btn.textContent = "下载中…";
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`下载失败（HTTP ${res.status}）`);
      const len = Number(res.headers.get("content-length") || 0);
      if (len > MAX_VIDEO_BYTES) throw new Error("视频超过 50MB 上限");
      const blob = await res.blob();
      if (!blob.type.startsWith("video/") && !/\.(mp4|mov|webm)(\?|$)/i.test(url)) throw new Error("这个链接不是视频文件");
      const name = decodeURIComponent(url.split("?")[0].split("/").pop() || "video.mp4");
      await handleVideoBlob(blob.type.startsWith("video/") ? blob : new Blob([blob], { type: "video/mp4" }), name, { source: "url", pageUrl: url, pageTitle: name });
      $("#vidUrl").value = "";
    } catch (e) {
      showError("#vidError", e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "读取";
    }
  }

  // 当前选的模型能不能看完整视频：上传的渠道要和模型一致；YouTube 视频在 Google 官方渠道可以直接看
  function fullAvailable() {
    if (!video) return false;
    const s = ctx.getSettings();
    const provider = providerOf(findModel(s.reverseModels, $("#videoModel").value || s.videoModel));
    if (video.fileUrl && (video.fileProvider || "apimart") === provider) return true;
    return provider === "google" && !!video.youtubeUrl;
  }

  // ---------------- 渲染 ----------------

  function render() {
    const has = !!video;
    $("#vidEmpty").classList.toggle("hidden", has);
    $("#vidBox").classList.toggle("hidden", !has);
    if (video?.status === "error") showError("#vidError", video.error);
    if (!has) { renderResult(); return; }

    let status = "";
    if (video.status === "loading") status = `<span class="spinner dark"></span> ${esc(video.step || "处理中…")}`;
    else if (video.status === "ready") status = fullAvailable()
      ? `<span class="status-ok">✓ 已就绪：模型会看完整视频（包括声音）</span>`
      : `<span class="status-ok">✓ 已就绪：用 ${video.frames?.length || 0} 张关键帧分析</span>${video.fullNote ? `<div class="muted small">${esc(video.fullNote)}</div>` : ""}`;
    $("#vidStatus").innerHTML = status;

    const src = $("#vidSource");
    if (video.pageUrl) { src.href = video.pageUrl; src.textContent = "来源：" + (video.pageTitle || video.pageUrl); src.classList.remove("hidden"); }
    else { src.classList.add("hidden"); }

    const meta = [];
    if (video.duration) meta.push(`时长 ${fmt(video.duration)}`);
    if (video.width && video.height) meta.push(`${video.width}×${video.height}`);
    if (video.size) meta.push(`${(video.size / 1048576).toFixed(1)}MB`);
    if (video.fromHistory) meta.push("来自记录（只有缩略图）");
    $("#vidMeta").textContent = meta.join(" · ");

    $("#vidFrames").innerHTML = (video.frames || []).map((f, i) => `
      <div class="frame" data-fi="${i}">
        <img src="${esc(f.dataUrl || f.thumb)}">
        <span>${fmt(f.t)}</span>
        ${openFrame === i ? `<div class="frame-menu"><button data-fm="zoom">放大</button><button data-fm="reverse">图片反推</button></div>` : ""}
      </div>`).join("");
    renderResult();
  }

  function renderResult() {
    const ready = video?.status === "ready";
    const st = video?.reverseStatus || "idle";
    const btn = $("#btnVidReverse");
    btn.disabled = !ready || st === "loading";
    btn.innerHTML = st === "loading" ? `<span class="spinner"></span>` : (video?.reverse ? "重新反推" : "反推");
    showError("#vidRevError", st === "error" ? video.reverseError : null);
    const r = video?.reverse;
    $("#vidResult").classList.toggle("hidden", !r);
    if (!r) return;

    $("#vidSummary").innerHTML = `<b>${esc(r.type || "视频")}</b>${r.aspect ? ` · ${esc(r.aspect)}` : ""}${r.mode === "frames" ? ` · <span class="muted">按关键帧分析</span>` : ""}<div>${esc(r.summary || "")}</div>`;
    $("#vidDims").innerHTML = dimsList(r).map(d =>
      `<div class="dim"><b>${esc(d.name)}</b><p>${esc(d.value)}</p><span class="dim-btns"><button class="copy" data-copy="${esc(d.value)}">复制</button></span></div>`).join("");

    $("#vidShotCount").textContent = r.shots.length ? `（${r.shots.length} 个镜头）` : "";
    $("#vidShots").innerHTML = r.shots.map((s, i) => `
      <div class="shot">
        <div class="shot-head">
          <span class="shot-time">${esc(s.start || "")}–${esc(s.end || "")}</span>
          ${s.shot_size ? `<span class="tagx">${esc(s.shot_size)}</span>` : ""}
          ${s.camera ? `<span class="tagx accent">${esc(s.camera)}</span>` : ""}
          ${s.transition ? `<span class="tagx">转场：${esc(s.transition)}</span>` : ""}
          <span class="muted small" style="margin-left:auto">#${i + 1}</span>
        </div>
        <p>${esc(s.content || "")}</p>
        ${s.text ? `<p><span class="k">字幕：</span>${esc(s.text)}</p>` : ""}
        ${s.audio ? `<p><span class="k">声音：</span>${esc(s.audio)}</p>` : ""}
        ${s.prompt_en ? `<div class="shot-prompt">${esc(s.prompt_en)}<button class="copy" data-copy="${esc(s.prompt_en)}">复制</button></div>` : ""}
      </div>`).join("") || `<div class="empty">没有拆出分镜</div>`;

    const lang = zh() ? "zh" : "en";
    $$("#vidLangSeg button").forEach(b => b.classList.toggle("active", b.dataset.lang === lang));
    $("#vidPrompt").textContent = pick(r);
    $("#vidScriptBox").classList.toggle("hidden", !r.script_zh);
    $("#vidScript").textContent = r.script_zh || "";
  }

  function shotsText(r) {
    return r.shots.map((s, i) => [
      `#${i + 1} ${s.start || ""}–${s.end || ""}  ${[s.shot_size, s.camera, s.transition && "转场：" + s.transition].filter(Boolean).join(" / ")}`,
      `画面：${s.content || ""}`,
      s.text ? `字幕：${s.text}` : "",
      s.audio ? `声音：${s.audio}` : "",
      s.prompt_en ? `Prompt: ${s.prompt_en}` : ""
    ].filter(Boolean).join("\n")).join("\n\n");
  }

  // ---------------- 视频反推记录 ----------------

  async function loadRecords() {
    try { records = await listVideoRecords(); } catch { records = []; }
    renderRecords();
  }

  function renderRecords() {
    const q = $("#vrevSearch").value.trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    const text = r => [r.pageTitle, r.pageUrl, r.name, r.result?.type, r.result?.summary, r.result?.prompt_en, r.result?.prompt_zh, r.result?.script_zh].filter(Boolean).join(" ").toLowerCase();
    const list = words.length ? records.filter(r => words.every(w => text(r).includes(w))) : records;
    $("#vrevCount").textContent = words.length ? `（找到 ${list.length} 条 / 共 ${records.length} 条）` : `（共 ${records.length} 条）`;
    const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
    $("#vrevList").innerHTML = list.map(r => `
      <div class="rev" data-id="${esc(r.id)}">
        <div class="rev-main">
          <img class="rev-thumb" src="${esc(r.frames?.[0]?.thumb || "")}">
          <div class="rev-info">
            <div class="rev-top"><b>${esc(r.result?.type || "视频")}${r.duration ? " · " + fmt(r.duration) : ""}</b><span>${new Date(r.created).toLocaleString(LOCALE(), { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span></div>
            <span class="rev-src">${esc(host(r.pageUrl || "") || (r.source === "file" ? "本地视频" : ""))}${r.pageTitle ? " · " + esc(r.pageTitle) : ""}</span>
            <div class="vrev-frames">${(r.frames || []).slice(1, 9).map(f => `<img src="${esc(f.thumb)}">`).join("")}</div>
            <div class="rev-prompt">${esc(r.result?.summary || pick(r.result || {}))}</div>
            <div class="task-actions">
              <button class="link-btn" data-vr="load">载入查看</button>
              <button class="link-btn" data-vr="copy">复制提示词</button>
              <button class="link-btn" data-vr="delete" style="color:var(--danger)">删除</button>
            </div>
          </div>
        </div>
      </div>`).join("") || `<div class="empty">${records.length ? "没有找到匹配的记录" : "还没有视频反推记录"}</div>`;
  }

  async function onRecordClick(e) {
    const btn = e.target.closest("[data-vr]");
    if (!btn) return;
    const r = records.find(x => x.id === btn.closest(".rev").dataset.id);
    if (!r) return;
    switch (btn.dataset.vr) {
      case "load":
        await setVideo({
          id: uid("vid"), source: r.source, status: "ready", fromHistory: true,
          name: r.name, pageUrl: r.pageUrl, pageTitle: r.pageTitle, duration: r.duration, width: r.width, height: r.height,
          frames: (r.frames || []).map(f => ({ t: f.t, dataUrl: f.thumb })),
          fileUrl: null, reverse: r.result, reverseStatus: "done", reverseModel: r.model, created: r.created
        });
        ctx.gotoTab("video");
        break;
      case "copy": copy(pick(r.result || {}), "提示词已复制"); break;
      case "delete": if (confirm("删除这条视频反推记录？")) await deleteVideoRecord(r.id); break;
    }
  }

  // ---------------- 事件 ----------------

  $("#vidFile").addEventListener("change", e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f) handleVideoBlob(f, f.name);
  });
  $("#btnVidUrl").addEventListener("click", loadFromUrl);
  $("#vidUrl").addEventListener("keydown", e => { if (e.key === "Enter") loadFromUrl(); });

  // 视频页里拖进来的视频文件
  $("#tab-video").addEventListener("drop", e => {
    const f = [...(e.dataTransfer?.files || [])].find(x => x.type.startsWith("video/"));
    if (f) { e.preventDefault(); e.stopPropagation(); handleVideoBlob(f, f.name); }
  }, true);

  $("#videoModel").addEventListener("change", e => { ctx.setSettings({ videoModel: e.target.value }); render(); });
  $("#videoDetail").addEventListener("change", e => ctx.setSettings({ videoDetail: e.target.value }));
  $("#btnVidReverse").addEventListener("click", async () => {
    showError("#vidRevError", null);
    const s = ctx.getSettings();
    const provider = providerOf(findModel(s.reverseModels, $("#videoModel").value));
    if (!hasKey(s, provider)) { showError("#vidRevError", `请先到「设置」里填写 ${PROVIDERS[provider].label} API Key`); return; }
    if (video?.fromHistory && !video.fileUrl) {
      if (!confirm("这条是历史记录，只保存了小尺寸关键帧，重新反推的效果会差一些。继续吗？")) return;
    }
    const res = await send({ type: "videoReverse", model: $("#videoModel").value, detail: $("#videoDetail").value });
    if (res.error) showError("#vidRevError", res.error);
  });

  $("#vidFrames").addEventListener("click", async e => {
    const fm = e.target.closest("[data-fm]");
    const fr = e.target.closest(".frame");
    if (!fr) return;
    const i = +fr.dataset.fi;
    const f = video?.frames?.[i];
    if (fm && f) {
      openFrame = -1;
      if (fm.dataset.fm === "zoom") lightbox(f.dataUrl);
      else {
        await ctx.loadImageAsCapture(f.dataUrl, `${video.pageTitle || "视频"} ${fmt(f.t)}`);
        ctx.gotoTab("create");
        toast("已把这一帧设为参考图，可以反推了");
      }
      render();
      return;
    }
    openFrame = openFrame === i ? -1 : i;
    render();
  });

  $$("#vidLangSeg button").forEach(b => b.addEventListener("click", async () => {
    await ctx.setSettings({ promptLang: b.dataset.lang });
    renderResult();
  }));
  $("#copyVidPrompt").addEventListener("click", () => copy($("#vidPrompt").textContent, "提示词已复制"));
  $("#copyVidScript").addEventListener("click", () => copy($("#vidScript").textContent, "文案已复制"));
  $("#btnCopyShots").addEventListener("click", () => video?.reverse && copy(shotsText(video.reverse), "分镜已复制"));
  $("#btnSaveVidPrompt").addEventListener("click", () => {
    const r = video?.reverse;
    if (r) hooks.savePrompt?.({ prompt: pick(r), title: `视频 · ${r.type || ""}`, source: "视频反推", thumb: video.frames?.[0]?.dataUrl || null });
  });

  $("#vrevSearch").addEventListener("input", renderRecords);
  $("#vrevList").addEventListener("click", onRecordClick);

  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch.video) {
      video = ch.video.newValue || null;
      if (video?.status !== "error") showError("#vidError", null);
      render();
    }
    if (ch.videoHistoryRev) loadRecords();
    if (ch.settings) {
      const o = ch.settings.oldValue || {}, n = ch.settings.newValue || {};
      if (o.promptLang !== n.promptLang) renderResult();
      if (JSON.stringify(o.reverseModels) !== JSON.stringify(n.reverseModels) ||
          ["apiKey", "googleKey", "openaiKey"].some(k => !!o[k] !== !!n[k])) renderModelSelect();
    }
  });

  // 网页上点了「反推视频」时，自动切到视频页
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === "local" && ch.video?.newValue && ch.video.newValue.id !== ch.video.oldValue?.id && ch.video.newValue.source === "web") {
      ctx.gotoTab("video");
    }
  });

  (async () => {
    const r = await chrome.storage.local.get("video");
    video = r.video || null;
    renderModelSelect();
    render();
    loadRecords();
  })();

  return { handleVideoBlob };
}
