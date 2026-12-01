import { getSettings, getTasks, addTasks, updateTask, removeTasks, uid } from "./lib/config.js";
import { fetchImageBlob, dataUrlToBlob, normalizeImage, blobToDataUrl } from "./lib/image.js";
import { reverseImage, submitGeneration, queryTask, listModels, parsePose, classifyKeywords, reverseVideo, uploadVideo, uploadVideoGoogle, MAX_VIDEO_BYTES, generateDirect, findModel, providerOf, hasKey } from "./lib/api.js";
import { setLang, tr } from "./lib/i18n.js";
import { addReverse, countReverses, addVideoRecord, putBlob, deleteBlobs, resolveImageUrl } from "./lib/db.js";

const POLL_INTERVAL = 4000;          // 每 4 秒查一次任务状态
const POLL_TIMEOUT = 10 * 60 * 1000; // 最多等 10 分钟
const polling = new Set();

// ---------------- 安装与入口 ----------------

chrome.runtime.onInstalled.addListener(async () => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  await createMenus();
});

// 右键菜单跟随界面语言；切换语言后重建
async function createMenus() {
  const s = await getSettings();
  setLang(s.uiLang);
  await chrome.contextMenus.removeAll(); // 升级时先清掉旧菜单，避免重复创建报错
  chrome.contextMenus.create({ id: "reverse-image", title: tr("反推这张图片的提示词"), contexts: ["image"] });
  chrome.contextMenus.create({ id: "pose-image", title: tr("设为姿势参考图"), contexts: ["image"] });
  chrome.contextMenus.create({ id: "save-keyword", title: s.uiLang === "en" ? "Save as keyword: %s" : "收藏为关键词：%s", contexts: ["selection"] });
}
getSettings().then(s => setLang(s.uiLang)).catch(() => {});

chrome.runtime.onStartup?.addListener(resumePendingTasks);
resumePendingTasks();

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "save-keyword" && info.selectionText) {
    saveKeyword({ text: info.selectionText, pageUrl: info.pageUrl || tab?.url, pageTitle: tab?.title });
    return;
  }
  if (!info.srcUrl || !["reverse-image", "pose-image"].includes(info.menuItemId)) return;
  // 右键菜单本身就是用户操作，可以直接打开侧边栏
  if (tab?.windowId != null) chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  const src = { srcUrl: info.srcUrl, pageUrl: info.pageUrl || tab?.url, pageTitle: tab?.title };
  if (info.menuItemId === "pose-image") loadPose(src);
  else loadCapture(src);
});

// ---------------- 消息处理 ----------------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  switch (msg.type) {
    case "langChanged": {
      createMenus().catch(() => {});
      return false;
    }
    case "capture": {
      // 必须在任何 await 之前调用 open，才能沿用悬停按钮的点击手势
      const opening = sender.tab?.windowId != null
        ? chrome.sidePanel.open({ windowId: sender.tab.windowId })
        : Promise.reject(new Error("no tab"));
      opening.then(() => sendResponse({ opened: true }))
             .catch(() => sendResponse({ opened: false }));
      loadCapture({ srcUrl: msg.srcUrl, pageUrl: msg.pageUrl, pageTitle: msg.pageTitle });
      return true;
    }
    case "captureData":
      loadCapture({ dataUrl: msg.dataUrl, pageTitle: msg.name || "本地图片" })
        .then(() => sendResponse({ ok: true }));
      return true;
    case "reverse":
      runReverse(msg).then(sendResponse, e => sendResponse({ error: e.message }));
      return true;
    case "generate":
      runGenerate(msg).then(sendResponse, e => sendResponse({ error: e.message }));
      return true;
    case "deleteTasks":
      (async () => {
        const ids = new Set(msg.ids);
        const blobIds = (await getTasks()).filter(t => ids.has(t.id)).flatMap(t => (t.urls || []).filter(u => u.startsWith("idb:")).map(u => u.slice(4)));
        await removeTasks(msg.ids);
        await deleteBlobs(blobIds).catch(() => {});
      })().then(() => sendResponse({ ok: true }));
      return true;
    case "listModels":
      getSettings().then(listModels).then(sendResponse, e => sendResponse({ error: e.message }));
      return true;
    case "setPose":
      loadPose(msg).then(() => sendResponse({ ok: true }));
      return true;
    case "parsePose":
      runParsePose(msg.model).then(sendResponse, e => sendResponse({ error: e.message }));
      return true;
    case "saveKeyword":
      saveKeyword(msg).then(sendResponse, e => sendResponse({ error: e.message }));
      return true;
    case "classifyKeywords":
      runClassify({ force: true }).then(sendResponse, e => sendResponse({ error: e.message }));
      return true;
    case "videoCapture": {
      const opening = sender.tab?.windowId != null
        ? chrome.sidePanel.open({ windowId: sender.tab.windowId })
        : Promise.reject(new Error("no tab"));
      opening.then(() => sendResponse({ opened: true })).catch(() => sendResponse({ opened: false }));
      startWebVideo(sender.tab, sender.frameId || 0, msg);
      return true;
    }
    case "captureTab":
      captureTabCrop(sender.tab, msg.rect, msg.dpr).then(dataUrl => sendResponse({ dataUrl }), e => sendResponse({ error: e.message }));
      return true;
    case "videoProgress":
      patchVideo(null, { step: `正在截取关键帧 ${msg.done}/${msg.total}…` });
      return false;
    case "videoReverse":
      runVideoReverse(msg).then(sendResponse, e => sendResponse({ error: e.message }));
      return true;
    case "videoUploadUrl":
      uploadVideoFromUrl(msg.url).then(sendResponse, e => sendResponse({ error: e.message }));
      return true;
    case "redownload":
      redownload(msg.id).then(sendResponse, e => sendResponse({ error: e.message }));
      return true;
  }
});

// ---------------- 采集参考图 ----------------

async function setCapture(capture) {
  await chrome.storage.local.set({ capture });
}

async function loadCapture({ srcUrl, dataUrl, pageUrl, pageTitle }) {
  const capture = {
    id: uid("cap"),
    srcUrl: srcUrl || null,
    pageUrl: pageUrl || null,
    pageTitle: pageTitle || "",
    status: "loading",
    reverse: null,
    reverseStatus: "idle",
    created: Date.now()
  };
  await setCapture(capture);
  try {
    const blob = srcUrl ? await fetchImageBlob(srcUrl) : dataUrlToBlob(dataUrl);
    const img = await normalizeImage(blob);
    await setCapture({ ...capture, ...img, status: "ready" });
  } catch (e) {
    await setCapture({ ...capture, status: "error", error: e.message });
  }
}

// ---------------- 关键词库（划词收藏） ----------------

let kwChain = Promise.resolve();
function kwSerial(fn) {
  const run = kwChain.then(fn, fn);
  kwChain = run.catch(() => {});
  return run;
}

function normKw(t) {
  return String(t || "").toLowerCase().replace(/[\s,，。.、;；:："'“”‘’!！?？()（）【】\[\]]+/g, " ").trim();
}

function saveKeyword({ text, pageUrl, pageTitle, category }) {
  return kwSerial(async () => {
    const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!clean) throw new Error("没有选中文字");
    const n = normKw(clean);
    const { keywords = [] } = await chrome.storage.local.get("keywords");
    const hit = keywords.find(k => [k.text, k.zh, k.en].some(x => x && normKw(x) === n));
    const source = pageUrl ? { url: pageUrl, title: pageTitle || "" } : null;
    if (hit) {
      hit.count = (hit.count || 1) + 1;
      if (source && !(hit.sources || []).some(s => s.url === source.url)) hit.sources = [...(hit.sources || []), source].slice(-5);
      await chrome.storage.local.set({ keywords });
      return { ok: true, duplicate: true, keyword: hit };
    }
    const kw = {
      id: uid("kw"), text: clean, zh: null, en: null,
      category: category || null, classified: false,
      sources: source ? [source] : [], count: 1, created: Date.now()
    };
    await chrome.storage.local.set({ keywords: [kw, ...keywords] });
    scheduleClassify();
    return { ok: true, keyword: kw };
  });
}

// 新收藏的词攒一会儿再一起分类，一次请求处理多个词
let classifyTimer = null;
function scheduleClassify() {
  clearTimeout(classifyTimer);
  classifyTimer = setTimeout(() => runClassify().catch(e => console.warn("关键词分类失败", e)), 2500);
}

async function runClassify({ force = false } = {}) {
  const settings = await getSettings();
  const model = settings.textModel || settings.reverseModel;
  if (!hasKey(settings, providerOf(findModel(settings.reverseModels, model)))) {
    if (force) throw new Error("请先在设置里填写文本模型对应的 API Key");
    return { ok: false };
  }
  const { keywords = [] } = await chrome.storage.local.get("keywords");
  const todo = keywords.filter(k => !k.classified).slice(0, 40);
  if (!todo.length) return { ok: true, count: 0 };
  const result = await classifyKeywords(settings, model, todo);
  const valid = new Set(["style", "subject", "composition", "color", "motion", "other"]);
  await kwSerial(async () => {
    const { keywords: latest = [] } = await chrome.storage.local.get("keywords");
    for (const r of result) {
      const k = latest.find(x => x.id === r.id);
      if (!k) continue;
      // 手动指定过分类的词保留原分类
      if (!k.category && valid.has(r.category)) k.category = r.category;
      k.zh = r.zh || k.zh || k.text;
      k.en = r.en || k.en || k.text;
      k.classified = true;
    }
    await chrome.storage.local.set({ keywords: latest });
  });
  // 还有剩余的继续处理
  if (keywords.filter(k => !k.classified).length > todo.length) scheduleClassify();
  return { ok: true, count: result.length };
}

// ---------------- 视频反推 ----------------

let videoChain = Promise.resolve();
// 合并更新当前视频状态；id 不为空时只在还是同一条视频时才更新
function patchVideo(id, patch) {
  const run = videoChain.then(async () => {
    const { video } = await chrome.storage.local.get("video");
    if (!video || (id && video.id !== id)) return null;
    const next = { ...video, ...patch };
    await chrome.storage.local.set({ video: next });
    return next;
  });
  videoChain = run.catch(() => {});
  return run;
}

function isDirectVideo(src) {
  return /^https?:/i.test(src || "") && !/\.m3u8(\?|$)|\.mpd(\?|$)/i.test(src);
}

function guessMime(name, type) {
  if (type && type.startsWith("video/")) return type;
  if (/\.webm(\?|$)/i.test(name)) return "video/webm";
  if (/\.mov(\?|$)/i.test(name)) return "video/quicktime";
  return "video/mp4";
}

// 直链视频：下载后上传到 APIMart，让模型看完整视频（含声音）
async function fetchAndUploadVideo(url) {
  const settings = await getSettings();
  const res = await fetch(url, { credentials: "include" }).catch(() => null);
  if (!res || !res.ok) throw new Error("视频下载失败");
  const len = Number(res.headers.get("content-length") || 0);
  if (len > MAX_VIDEO_BYTES) throw new Error("视频超过 50MB");
  const blob = await res.blob();
  if (!blob.type.startsWith("video/") && !/\.(mp4|mov|webm)(\?|$)/i.test(url)) throw new Error("这个链接不是视频文件");
  const mime = guessMime(url, blob.type);
  const typed = new Blob([blob], { type: mime });
  // 上传到视频反推模型所在的渠道：Google 官方用 Files API，其余用 APIMart
  const provider = providerOf(findModel(settings.reverseModels, settings.videoModel));
  if (provider === "google") {
    const up = await uploadVideoGoogle(settings, typed, mime);
    return { fileUrl: up.url, fileExpires: up.expires_at, fileProvider: "google", mime: up.mime, size: blob.size };
  }
  const up = await uploadVideo(settings, typed, "video" + (mime === "video/webm" ? ".webm" : mime === "video/quicktime" ? ".mov" : ".mp4"));
  return { fileUrl: up.url, fileExpires: up.expires_at, fileProvider: "apimart", mime, size: blob.size };
}

// 公开的 YouTube 视频：Google 官方渠道可以直接按链接分析（含声音）
function youtubeUrlOf(pageUrl) {
  try {
    const u = new URL(pageUrl);
    if (/(^|\.)youtube\.com$/.test(u.hostname)) {
      if (u.pathname === "/watch" && u.searchParams.get("v")) return `https://www.youtube.com/watch?v=${u.searchParams.get("v")}`;
      const m = u.pathname.match(/^\/shorts\/([\w-]+)/);
      if (m) return `https://www.youtube.com/watch?v=${m[1]}`;
    }
    if (u.hostname === "youtu.be" && u.pathname.length > 1) return `https://www.youtube.com/watch?v=${u.pathname.slice(1)}`;
  } catch {}
  return null;
}

async function startWebVideo(tab, frameId, info) {
  const video = {
    id: uid("vid"), source: "web", status: "loading", step: "正在截取关键帧…",
    pageUrl: info.pageUrl || tab?.url || null, pageTitle: info.pageTitle || tab?.title || "",
    src: info.src || null, duration: info.duration, width: info.width, height: info.height,
    youtubeUrl: youtubeUrlOf(info.pageUrl || tab?.url),
    frames: [], fileUrl: null, reverse: null, reverseStatus: "idle", created: Date.now()
  };
  await chrome.storage.local.set({ video });
  const count = info.duration ? Math.max(6, Math.min(16, Math.round(info.duration / 3))) : 8;
  let sampled;
  try {
    sampled = await chrome.tabs.sendMessage(tab.id, { type: "sampleFrames", count }, { frameId });
    if (!sampled || sampled.error) throw new Error(sampled?.error || "截取关键帧失败");
    if (!sampled.frames.length) throw new Error("没有截到画面。视频可能有版权保护（会显示黑屏），或者被其他元素挡住了");
  } catch (e) {
    await patchVideo(video.id, { status: "error", error: e.message });
    return;
  }
  await patchVideo(video.id, {
    frames: sampled.frames, duration: sampled.duration || video.duration,
    width: sampled.width || video.width, height: sampled.height || video.height,
    frameMethod: sampled.method, step: isDirectVideo(video.src) ? "正在下载完整视频…" : ""
  });
  // 能直接下载的视频再试着上传完整文件；失败也没关系，用关键帧分析
  let full = null;
  if (isDirectVideo(video.src)) {
    try { full = await fetchAndUploadVideo(video.src); } catch (e) { console.warn("完整视频获取失败，改用关键帧", e); }
  }
  const ytNote = video.youtubeUrl ? "YouTube 视频：选择 Google 官方渠道的模型可以直接分析完整视频（含声音），其他渠道用关键帧" : "";
  await patchVideo(video.id, { ...(full || {}), status: "ready", step: "", fullNote: full ? "" : (ytNote || "这条视频是加密流或无法下载，将用关键帧分析（没有声音）") });
}

// 面板里粘贴的视频链接：后台下载上传（扩展后台不受网页跨域限制）
async function uploadVideoFromUrl(url) {
  if (!isDirectVideo(url)) throw new Error("只支持能直接打开的 mp4 / mov / webm 链接，m3u8 这类流媒体不支持");
  return fetchAndUploadVideo(url);
}

let lastCapture = 0;
async function captureTabCrop(tab, rect, dpr = 1) {
  // Chrome 限制每秒最多截屏 2 次
  const wait = lastCapture + 600 - Date.now();
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastCapture = Date.now();
  const shot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 88 });
  const bmp = await createImageBitmap(dataUrlToBlob(shot));
  const sx = Math.max(0, Math.round(rect.x * dpr));
  const sy = Math.max(0, Math.round(rect.y * dpr));
  const sw = Math.min(bmp.width - sx, Math.round(rect.width * dpr));
  const sh = Math.min(bmp.height - sy, Math.round(rect.height * dpr));
  if (sw < 10 || sh < 10) throw new Error("视频不在可见区域内");
  const scale = Math.min(1, 768 / Math.max(sw, sh));
  const canvas = new OffscreenCanvas(Math.round(sw * scale), Math.round(sh * scale));
  canvas.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return blobToDataUrl(await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 }));
}

async function runVideoReverse({ model, detail }) {
  const settings = await getSettings();
  const { video } = await chrome.storage.local.get("video");
  if (!video || video.status !== "ready") throw new Error("还没有可用的视频");
  const usedModel = model || settings.videoModel;
  const expired = video.fileExpires && video.fileExpires * 1000 < Date.now() + 60000;
  await patchVideo(video.id, { reverseStatus: "loading", reverseError: null });
  try {
    const result = await reverseVideo(settings, usedModel, {
      fileUrl: expired ? null : video.fileUrl, fileProvider: video.fileProvider || "apimart", youtubeUrl: video.youtubeUrl, mime: video.mime,
      frames: video.frames, duration: video.duration,
      detail: detail || settings.videoDetail, title: video.pageTitle
    });
    const now = Date.now();
    await patchVideo(video.id, { reverse: result, reverseStatus: "done", reverseModel: usedModel, reverseAt: now });
    // 存进视频反推记录（关键帧只存小图）
    const thumbs = await Promise.all((video.frames || []).map(async f => ({ t: f.t, thumb: await shrink(f.dataUrl, 320) })));
    await addVideoRecord({
      id: uid("vrev"), videoId: video.id, created: now, model: usedModel,
      modelLabel: settings.reverseModels.find(m => m.id === usedModel)?.label || usedModel,
      source: video.source, name: video.name || "", pageUrl: video.pageUrl, pageTitle: video.pageTitle,
      duration: video.duration, width: video.width, height: video.height,
      frames: thumbs, result
    }).catch(e => console.warn("保存视频反推记录失败", e));
    return { ok: true, result };
  } catch (e) {
    await patchVideo(video.id, { reverseStatus: "error", reverseError: e.message });
    throw e;
  }
}

async function shrink(dataUrl, side) {
  try {
    const bmp = await createImageBitmap(dataUrlToBlob(dataUrl));
    const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * scale)), Math.max(1, Math.round(bmp.height * scale)));
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    return blobToDataUrl(await c.convertToBlob({ type: "image/jpeg", quality: 0.78 }));
  } catch { return dataUrl; }
}

// ---------------- 姿势参考图 ----------------

async function loadPose({ srcUrl, dataUrl, pageUrl, pageTitle, name, thumb, palette, width, height, normalized }) {
  const pose = {
    id: uid("pose"),
    srcUrl: srcUrl || null,
    pageUrl: pageUrl || null,
    pageTitle: pageTitle || name || "",
    status: "loading",
    parse: null,
    parseStatus: "idle",
    created: Date.now()
  };
  await chrome.storage.local.set({ pose });
  try {
    // normalized = 已经处理过的图（比如直接用当前参考图），不用再压缩一遍
    const img = normalized
      ? { dataUrl, thumb, palette, width, height }
      : await normalizeImage(srcUrl ? await fetchImageBlob(srcUrl) : dataUrlToBlob(dataUrl));
    await chrome.storage.local.set({ pose: { ...pose, ...img, status: "ready" } });
  } catch (e) {
    await chrome.storage.local.set({ pose: { ...pose, status: "error", error: e.message } });
    return;
  }
  // 设好姿势图后自动解析动作
  runParsePose().catch(() => {});
}

async function runParsePose(model) {
  const settings = await getSettings();
  const { pose } = await chrome.storage.local.get("pose");
  if (!pose || pose.status !== "ready") throw new Error("还没有可用的姿势图");
  const poseModel = model || settings.reverseModel;
  if (!hasKey(settings, providerOf(findModel(settings.reverseModels, poseModel)))) {
    await chrome.storage.local.set({ pose: { ...pose, parseStatus: "error", parseError: "请先在设置里填写这个模型对应的 API Key" } });
    throw new Error("请先在设置里填写这个模型对应的 API Key");
  }
  await chrome.storage.local.set({ pose: { ...pose, parseStatus: "loading", parseError: null } });
  try {
    const parse = await parsePose(settings, poseModel, pose.dataUrl);
    const { pose: latest } = await chrome.storage.local.get("pose");
    if (latest?.id === pose.id) await chrome.storage.local.set({ pose: { ...latest, parse, parseStatus: "done" } });
    return { ok: true, parse };
  } catch (e) {
    const { pose: latest } = await chrome.storage.local.get("pose");
    if (latest?.id === pose.id) await chrome.storage.local.set({ pose: { ...latest, parseStatus: "error", parseError: e.message } });
    throw e;
  }
}

// ---------------- 反推 ----------------

async function runReverse({ model, detail }) {
  const settings = await getSettings();
  const { capture } = await chrome.storage.local.get("capture");
  if (!capture || capture.status !== "ready") throw new Error("还没有可用的参考图");

  await setCapture({ ...capture, reverseStatus: "loading", reverseError: null });
  try {
    const usedModel = model || settings.reverseModel;
    const usedDetail = detail || settings.detail;
    const result = await reverseImage(settings, usedModel, capture.dataUrl, usedDetail, capture.palette);
    const { capture: latest } = await chrome.storage.local.get("capture");
    if (latest?.id === capture.id) {
      await setCapture({ ...latest, reverse: result, reverseModel: usedModel, reverseStatus: "done", reverseAt: Date.now() });
    }
    // 存进反推记录（失败不影响本次结果）
    await saveReverseRecord(capture, result, usedModel, usedDetail, settings).catch(e => console.warn("保存反推记录失败", e));
    return { ok: true, result };
  } catch (e) {
    const { capture: latest } = await chrome.storage.local.get("capture");
    if (latest?.id === capture.id) {
      await setCapture({ ...latest, reverseStatus: "error", reverseError: e.message });
    }
    throw e;
  }
}

function reverseRecord(capture, result, model, detail, settings) {
  return {
    id: uid("rev"),
    captureId: capture.id,
    created: Date.now(),
    model,
    modelLabel: settings.reverseModels.find(m => m.id === model)?.label || model,
    detail,
    srcUrl: capture.srcUrl && !capture.srcUrl.startsWith("data:") ? capture.srcUrl : null,
    pageUrl: capture.pageUrl || null,
    pageTitle: capture.pageTitle || "",
    thumb: capture.thumb,
    palette: capture.palette || [],
    width: capture.width,
    height: capture.height,
    result
  };
}

async function saveReverseRecord(capture, result, model, detail, settings) {
  await addReverse(reverseRecord(capture, result, model, detail, settings), capture.dataUrl);
}

// 升级到有反推记录的版本时，把面板里当前那条反推结果也存进去
async function importCurrentReverse() {
  const { reverseHistoryImported, capture } = await chrome.storage.local.get(["reverseHistoryImported", "capture"]);
  if (reverseHistoryImported) return;
  if (capture?.reverse && capture.dataUrl && (await countReverses()) === 0) {
    const settings = await getSettings();
    const rec = reverseRecord(capture, capture.reverse, capture.reverseModel || "", settings.detail, settings);
    rec.created = capture.reverseAt || capture.created || Date.now();
    await addReverse(rec, capture.dataUrl);
  }
  await chrome.storage.local.set({ reverseHistoryImported: true });
}
importCurrentReverse().catch(e => console.warn("导入反推记录失败", e));

// ---------------- 生图 ----------------

async function runGenerate({ model, prompt, basePrompt, batchLabel, ratio, resolution, quality, count, imageUrls, mode, productName, sourceThumb, sourcePage, paletteName, poseThumb }) {
  const settings = await getSettings();
  if (!prompt?.trim()) throw new Error("提示词是空的");
  const n = Math.min(Math.max(parseInt(count, 10) || 1, 1), 4);
  const batch = uid("batch");

  const tasks = Array.from({ length: n }, (_, i) => ({
    id: uid("task"),
    batch,
    index: i + 1,
    created: Date.now(),
    model, prompt, basePrompt: basePrompt || prompt, batchLabel: batchLabel || null,
    ratio, resolution, quality: quality || null,
    mode: mode || "remake",
    productName: productName || null,
    paletteName: paletteName || null,
    poseThumb: poseThumb || null,
    refCount: imageUrls?.length || 0,
    sourceThumb: sourceThumb || null,
    sourcePage: sourcePage || null,
    status: "submitting",
    progress: 0,
    urls: [],
    files: [],
    error: null
  }));
  await addTasks(tasks);

  const provider = providerOf(findModel(settings.genModels, model));
  if (provider !== "apimart") {
    // 官方渠道是同步接口：一次请求直接返回图片。不等它完成，先回复面板
    tasks.forEach(t => runDirectTask(t, settings, { model, prompt, ratio, resolution, quality, imageUrls }));
    return { ok: true, batch };
  }

  // APIMart：每张图单独提交一个任务（各模型都限制 n=1），并行跑
  await Promise.all(tasks.map(async t => {
    try {
      const taskId = await submitGeneration(settings, { model, prompt, ratio, resolution, quality, imageUrls });
      await updateTask(t.id, { status: "pending", remoteId: taskId });
      pollTask(t.id);
    } catch (e) {
      await updateTask(t.id, { status: "failed", error: e.message });
    }
  }));
  return { ok: true, batch };
}

// 同步请求可能要等一两分钟。期间定时调用一个扩展接口，防止 Chrome 把空闲的后台进程停掉
let directRunning = 0;
let keepAliveTimer = null;
function keepAlive(on) {
  directRunning += on ? 1 : -1;
  if (directRunning > 0 && !keepAliveTimer) {
    keepAliveTimer = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);
  } else if (directRunning <= 0 && keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
    directRunning = 0;
  }
}

async function runDirectTask(t, settings, opts) {
  keepAlive(true);
  try {
    await updateTask(t.id, { status: "processing" });
    const images = await generateDirect(settings, opts.model, opts);
    const urls = [];
    for (let i = 0; i < images.length; i++) {
      const id = `${t.id}_${i}`;
      await putBlob(id, images[i]);
      urls.push(`idb:${id}`);
    }
    const done = await updateTask(t.id, { status: "completed", progress: 100, urls, finished: Date.now() });
    const latest = await getSettings();
    if (latest.autoSave && done) await saveTaskFiles(done, latest);
  } catch (e) {
    await updateTask(t.id, { status: "failed", error: e.message });
  } finally {
    keepAlive(false);
  }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function pollTask(id) {
  if (polling.has(id)) return;
  polling.add(id);
  try {
    let errors = 0;
    while (true) {
      const task = (await getTasks()).find(t => t.id === id);
      if (!task || !task.remoteId) return;
      if (Date.now() - task.created > POLL_TIMEOUT) {
        await updateTask(id, { status: "failed", error: "等待超时（10 分钟），可到 APIMart 后台查看任务 " + task.remoteId });
        return;
      }
      await sleep(POLL_INTERVAL);
      const settings = await getSettings();
      let r;
      try {
        r = await queryTask(settings, task.remoteId);
        errors = 0;
      } catch (e) {
        if (++errors >= 5) {
          await updateTask(id, { status: "failed", error: "查询任务状态失败：" + e.message });
          return;
        }
        continue;
      }
      if (r.status === "completed") {
        const done = await updateTask(id, { status: "completed", progress: 100, urls: r.urls, finished: Date.now() });
        if (settings.autoSave && done) await saveTaskFiles(done, settings);
        return;
      }
      if (r.status === "failed" || r.status === "cancelled") {
        await updateTask(id, { status: "failed", error: r.error || "生成失败" });
        return;
      }
      await updateTask(id, { status: r.status || "processing", progress: r.progress ?? task.progress });
    }
  } finally {
    polling.delete(id);
  }
}

async function resumePendingTasks() {
  const tasks = await getTasks();
  for (const t of tasks) {
    if (t.remoteId && ["pending", "processing", "submitted"].includes(t.status)) pollTask(t.id);
    else if (t.status === "submitting" && Date.now() - t.created > 60000) {
      updateTask(t.id, { status: "failed", error: "提交被中断，请重新生成" });
    }
  }
}

// ---------------- 保存到本地 ----------------

function pad(n) { return String(n).padStart(2, "0"); }

function safeName(s, keepSpaces = false) {
  if (keepSpaces) return String(s).replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 40) || "Lens";
  return String(s).replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40);
}

async function saveTaskFiles(task, settings) {
  const d = new Date(task.created);
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const folder = `${safeName(settings.saveFolder || "Lens", true)}/${day}`;
  const en = settings.uiLang === "en";
  const tag = task.productName ? safeName(task.productName) : (task.mode === "product" ? (en ? "product" : "产品") : (en ? "remake" : "复刻"));
  const baseName = `${time}_${tag}_${safeName(task.model)}_${task.index}`;

  const files = [];
  for (let i = 0; i < task.urls.length; i++) {
    const url = await resolveImageUrl(task.urls[i]);
    if (!url) continue;
    const ext = url.startsWith("data:")
      ? ((url.match(/^data:image\/(png|jpe?g|webp)/i) || [, "png"])[1].toLowerCase().replace("jpeg", "jpg"))
      : (url.split("?")[0].match(/\.(png|jpe?g|webp)$/i) || [, "png"])[1].toLowerCase();
    const filename = `${folder}/${baseName}${task.urls.length > 1 ? "_" + (i + 1) : ""}.${ext}`;
    try {
      await chrome.downloads.download({ url, filename, conflictAction: "uniquify", saveAs: false });
      files.push(filename);
    } catch (e) {
      console.warn("下载失败", url, e);
    }
  }

  if (settings.savePromptTxt && files.length) {
    const text = (en ? [
      `Model: ${task.model}`,
      `Ratio: ${task.ratio}  Resolution: ${task.resolution || "default"}${task.quality ? "  Quality: " + task.quality : ""}`,
      `Mode: ${task.mode === "product" ? "Apply to product" + (task.productName ? " (" + task.productName + ")" : "") : "Remake style"}`,
      task.sourcePage ? `Source: ${task.sourcePage}` : "",
      task.paletteName ? `Palette: ${task.paletteName}` : "",
      task.poseThumb ? "Pose reference used" : "",
      "",
      "Prompt:",
      task.prompt
    ] : [
      `模型：${task.model}`,
      `比例：${task.ratio}  清晰度：${task.resolution || "默认"}${task.quality ? "  质量：" + task.quality : ""}`,
      `模式：${task.mode === "product" ? "套用到产品" + (task.productName ? "（" + task.productName + "）" : "") : "复刻风格"}`,
      task.sourcePage ? `来源页：${task.sourcePage}` : "",
      task.paletteName ? `参考色卡：${task.paletteName}` : "",
      task.poseThumb ? "使用了姿势参考" : "",
      "",
      "提示词：",
      task.prompt
    ]).filter(l => l !== null).join("\n");
    await chrome.downloads.download({
      url: "data:text/plain;charset=utf-8," + encodeURIComponent("﻿" + text),
      filename: `${folder}/${baseName}.txt`,
      conflictAction: "uniquify",
      saveAs: false
    }).catch(() => {});
  }

  await updateTask(task.id, { files, savedAt: Date.now() });
}

async function redownload(id) {
  const task = (await getTasks()).find(t => t.id === id);
  if (!task || !task.urls?.length) throw new Error("这个任务没有可下载的图片");
  const settings = await getSettings();
  await saveTaskFiles(task, settings);
  return { ok: true };
}
