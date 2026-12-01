// 在网页图片上显示「反推」悬浮按钮。样式放在 Shadow DOM 里，避免和网站样式互相影响。
(() => {
  if (window.__fantuiInjected) return;
  window.__fantuiInjected = true;

  const MIN_SIZE = 140; // 小于这个尺寸的图片（图标、头像）不显示按钮

  // 界面语言（和面板一致）：老用户中文；新安装跟随浏览器，默认英文
  let EN = !(navigator.language || "").toLowerCase().startsWith("zh");
  const EN_TEXT = {
    "反推": "Reverse", "反推视频": "Reverse video", "＋ 收藏关键词": "+ Save keyword",
    "反推这张图片的提示词": "Reverse this image's prompt", "反推这条视频的分镜和提示词": "Reverse this video's shots and prompts",
    "这张图是网页内部生成的，无法直接读取。可以截图后粘贴到面板里。": "This image is generated inside the page and can't be read directly. Take a screenshot and paste it into the panel.",
    "插件刚更新过，请刷新这个页面后再试。": "The extension was just updated — refresh this page and try again.",
    "图片已送到面板，点击浏览器右上角的插件图标打开面板查看。": "Image sent — click the extension icon in the toolbar to open the panel.",
    "正在截取视频关键帧，请先不要切换标签页…": "Capturing keyframes — please stay on this tab…",
    "正在截取关键帧，完成后点浏览器右上角的插件图标打开面板。": "Capturing keyframes — then click the extension icon in the toolbar to open the panel.",
    "找不到刚才的视频，请重新点一次「反推视频」": "Can't find that video — click \u201cReverse video\u201d again",
    "收藏失败：": "Save failed: "
  };
  const L = zh => (EN && EN_TEXT[zh]) || zh;

  const host = document.createElement("div");
  host.id = "fantui-host";
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `
    <style>
      .btn {
        position: fixed; z-index: 2147483647; display: none;
        align-items: center; gap: 4px;
        padding: 6px 10px; border-radius: 999px; border: none; cursor: pointer;
        font: 600 12px/1 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
        color: #fff; background: rgba(20, 20, 24, .82);
        box-shadow: 0 2px 10px rgba(0,0,0,.25); backdrop-filter: blur(6px);
        transition: background .15s, transform .15s;
      }
      .btn:hover { background: #6d4aff; transform: translateY(-1px); }
      .btn svg { width: 13px; height: 13px; }
      .kw {
        position: fixed; z-index: 2147483647; display: none;
        padding: 5px 10px; border-radius: 999px; border: none; cursor: pointer;
        font: 600 12px/1 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
        color: #fff; background: #6d4aff; box-shadow: 0 2px 10px rgba(0,0,0,.25);
      }
      .kw:hover { background: #5a37f0; }
      .toast {
        position: fixed; z-index: 2147483647; right: 20px; bottom: 24px; max-width: 320px;
        padding: 10px 14px; border-radius: 10px; display: none;
        font: 13px/1.5 -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
        color: #fff; background: rgba(20, 20, 24, .92); box-shadow: 0 4px 16px rgba(0,0,0,.3);
      }
    </style>
    <button class="btn">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>
      </svg>
      <span class="btn-label"></span>
    </button>
    <button class="kw"></button>
    <div class="toast"></div>
  `;
  const btn = shadow.querySelector(".btn");
  const btnLabel = shadow.querySelector(".btn-label");
  const toast = shadow.querySelector(".toast");
  const kwBtn = shadow.querySelector(".kw");
  (document.body || document.documentElement).appendChild(host);

  let current = null;   // { el, src }
  let hideTimer = null;
  let rafPending = false;
  let lastX = 0, lastY = 0;

  function bestSrc(img) {
    // 优先取 srcset 里最大的那张，拿到更清晰的原图
    if (img.srcset) {
      let best = null, bestW = 0;
      for (const part of img.srcset.split(",")) {
        const [url, desc] = part.trim().split(/\s+/);
        const w = desc ? parseFloat(desc) * (desc.endsWith("x") ? 1000 : 1) : 1;
        if (url && w >= bestW) { best = url; bestW = w; }
      }
      if (best) return new URL(best, location.href).href;
    }
    return img.currentSrc || img.src;
  }

  function bgSrc(el) {
    const bg = getComputedStyle(el).backgroundImage;
    const m = bg && bg.match(/url\(["']?(.*?)["']?\)/);
    return m ? new URL(m[1], location.href).href : null;
  }

  function findImageAt(x, y) {
    const els = document.elementsFromPoint(x, y);
    for (const el of els) {
      if (el === host) continue;
      const r = el.getBoundingClientRect();
      if (r.width < MIN_SIZE || r.height < MIN_SIZE) continue;
      if (el.tagName === "VIDEO") return { el, src: el.currentSrc || el.src || "", video: true };
      if (el.tagName === "IMG" && (el.currentSrc || el.src)) return { el, src: bestSrc(el) };
      if (el.tagName === "PICTURE") {
        const img = el.querySelector("img");
        if (img) return { el: img, src: bestSrc(img) };
      }
      const bg = bgSrc(el);
      if (bg && !bg.startsWith("data:image/svg")) return { el, src: bg };
    }
    return null;
  }

  function place(target) {
    btnLabel.textContent = L(target.video ? "反推视频" : "反推");
    btn.title = L(target.video ? "反推这条视频的分镜和提示词" : "反推这张图片的提示词");
    const r = target.el.getBoundingClientRect();
    btn.style.display = "flex";
    const bw = btn.offsetWidth || 64;
    btn.style.top = Math.max(8, r.top + 10) + "px";
    btn.style.left = Math.min(window.innerWidth - bw - 8, r.right - bw - 10) + "px";
  }

  function hideSoon() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { btn.style.display = "none"; current = null; }, 250);
  }

  function check() {
    rafPending = false;
    const found = findImageAt(lastX, lastY);
    if (found) {
      clearTimeout(hideTimer);
      current = found;
      place(found);
    } else if (current) {
      hideSoon();
    }
  }

  document.addEventListener("mousemove", e => {
    if (e.composedPath().includes(host)) { clearTimeout(hideTimer); return; }
    lastX = e.clientX; lastY = e.clientY;
    if (!rafPending) { rafPending = true; requestAnimationFrame(check); }
  }, { passive: true });

  window.addEventListener("scroll", () => { if (current) place(current); }, { passive: true, capture: true });

  btn.addEventListener("mouseleave", hideSoon);
  btn.addEventListener("click", e => {
    e.preventDefault();
    e.stopPropagation();
    if (!current) return;
    if (current.video) { startVideoCapture(current.el); return; }
    const src = current.src;
    if (src.startsWith("blob:")) {
      showToast(L("这张图是网页内部生成的，无法直接读取。可以截图后粘贴到面板里。"));
      return;
    }
    chrome.runtime.sendMessage({
      type: "capture",
      srcUrl: src,
      pageUrl: location.href,
      pageTitle: document.title
    }, res => {
      if (chrome.runtime.lastError) {
        showToast(L("插件刚更新过，请刷新这个页面后再试。"));
        return;
      }
      if (!res?.opened) showToast(L("图片已送到面板，点击浏览器右上角的插件图标打开面板查看。"));
    });
  }, true);

  // ---------------- 视频反推：按时间点截取关键帧 ----------------
  let lastVideo = null;

  function startVideoCapture(video) {
    lastVideo = video;
    const d = video.duration;
    chrome.runtime.sendMessage({
      type: "videoCapture",
      src: video.currentSrc || video.src || "",
      duration: Number.isFinite(d) ? d : null,
      width: video.videoWidth, height: video.videoHeight,
      pageUrl: location.href, pageTitle: document.title
    }, res => {
      if (chrome.runtime.lastError) { showToast(L("插件刚更新过，请刷新这个页面后再试。")); return; }
      showToast(res?.opened ? L("正在截取视频关键帧，请先不要切换标签页…") : L("正在截取关键帧，完成后点浏览器右上角的插件图标打开面板。"));
    });
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const nextPaint = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

  function seek(video, t) {
    return new Promise(resolve => {
      let finished = false;
      const done = () => { if (finished) return; finished = true; video.removeEventListener("seeked", done); resolve(); };
      video.addEventListener("seeked", done);
      try { video.currentTime = t; } catch { done(); }
      setTimeout(done, 4000);
    });
  }

  async function waitReady(video) {
    for (let i = 0; i < 30 && video.readyState < 2; i++) await sleep(100);
  }

  // 优先直接从 video 画到 canvas（快，不受遮挡影响）；跨域视频会抛 SecurityError，改用截屏
  function canvasFrame(video) {
    if (!video.videoWidth) return null;
    const scale = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(video.videoWidth * scale);
    c.height = Math.round(video.videoHeight * scale);
    c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82); // 跨域时这里会抛错
  }

  function screenshotFrame(video) {
    const r = video.getBoundingClientRect();
    return new Promise(resolve => chrome.runtime.sendMessage({
      type: "captureTab",
      rect: { x: r.left, y: r.top, width: r.width, height: r.height },
      dpr: window.devicePixelRatio || 1
    }, res => resolve(chrome.runtime.lastError ? null : res?.dataUrl || null)));
  }

  async function sampleFrames(video, count) {
    const wasPaused = video.paused;
    const t0 = video.currentTime;
    const duration = Number.isFinite(video.duration) ? video.duration : null;
    const r = video.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) {
      video.scrollIntoView({ block: "center", inline: "center" });
      await sleep(400);
    }
    host.style.display = "none"; // 截屏时藏起自己的按钮
    let useCanvas = true;
    const frames = [];
    try {
      video.pause();
      const times = duration
        ? Array.from({ length: count }, (_, i) => Math.min(duration - 0.05, duration * (i + 0.5) / count))
        : null;
      for (let i = 0; i < count; i++) {
        if (times) { await seek(video, times[i]); await waitReady(video); }
        else if (i > 0) { video.play().catch(() => {}); await sleep(1000); video.pause(); }
        await nextPaint();
        await sleep(useCanvas ? 60 : 250);
        let dataUrl = null;
        if (useCanvas) {
          try { dataUrl = canvasFrame(video); } catch { useCanvas = false; }
        }
        if (!dataUrl) dataUrl = await screenshotFrame(video);
        if (dataUrl) frames.push({ t: times ? times[i] : video.currentTime, dataUrl });
        chrome.runtime.sendMessage({ type: "videoProgress", done: i + 1, total: count }).catch?.(() => {});
      }
    } finally {
      host.style.display = "";
      try { video.currentTime = t0; } catch {}
      if (!wasPaused) video.play().catch(() => {});
    }
    return { frames, duration, width: video.videoWidth, height: video.videoHeight, method: useCanvas ? "canvas" : "screenshot" };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== "sampleFrames") return;
    if (!lastVideo || !lastVideo.isConnected) { sendResponse({ error: L("找不到刚才的视频，请重新点一次「反推视频」") }); return; }
    sampleFrames(lastVideo, msg.count || 12)
      .then(sendResponse, e => sendResponse({ error: e.message }));
    return true;
  });

  // ---------------- 划词收藏 ----------------
  let selEnabled = true;
  let selText = "";
  const applyLang = st => {
    if (st?.uiLang) EN = st.uiLang === "en";
    else if (st && st.apiKey !== undefined) EN = false;
    kwBtn.textContent = L("＋ 收藏关键词");
    btnLabel.textContent = L("反推");
  };
  applyLang(null);
  chrome.storage.local.get("settings").then(r => { selEnabled = r.settings?.selectionCapture !== false; applyLang(r.settings); }).catch(() => {});
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === "local" && ch.settings) { selEnabled = ch.settings.newValue?.selectionCapture !== false; applyLang(ch.settings.newValue); }
  });

  function hideKw() { kwBtn.style.display = "none"; selText = ""; }

  document.addEventListener("mouseup", e => {
    if (!selEnabled || e.composedPath().includes(host)) return;
    setTimeout(() => {
      const sel = window.getSelection();
      const text = sel ? sel.toString().replace(/\s+/g, " ").trim() : "";
      if (!text || text.length < 2 || text.length > 60 || !sel.rangeCount) { hideKw(); return; }
      const r = sel.getRangeAt(0).getBoundingClientRect();
      if (!r.width && !r.height) { hideKw(); return; }
      selText = text;
      kwBtn.style.display = "block";
      const bw = kwBtn.offsetWidth || 96;
      kwBtn.style.left = Math.min(window.innerWidth - bw - 8, Math.max(8, r.right - bw)) + "px";
      kwBtn.style.top = (r.top > 40 ? r.top - 34 : r.bottom + 8) + "px";
    }, 10);
  }, true);
  document.addEventListener("mousedown", e => { if (!e.composedPath().includes(host)) hideKw(); }, true);
  window.addEventListener("scroll", hideKw, { passive: true, capture: true });

  kwBtn.addEventListener("mousedown", e => e.preventDefault()); // 不让点击按钮时选区消失
  kwBtn.addEventListener("click", e => {
    e.preventDefault();
    e.stopPropagation();
    const text = selText;
    hideKw();
    if (!text) return;
    chrome.runtime.sendMessage({ type: "saveKeyword", text, pageUrl: location.href, pageTitle: document.title }, res => {
      if (chrome.runtime.lastError) { showToast(L("插件刚更新过，请刷新这个页面后再试。")); return; }
      if (res?.error) showToast(L("收藏失败：") + res.error);
      else showToast(EN
        ? (res?.duplicate ? `\u201c${text}\u201d is already in your keywords` : `Saved \u201c${text}\u201d — sorting automatically`)
        : (res?.duplicate ? `「${text}」已经在关键词库里了` : `已收藏「${text}」，正在自动分类`));
    });
  }, true);

  function showToast(text) {
    toast.textContent = text;
    toast.style.display = "block";
    clearTimeout(showToast.t);
    showToast.t = setTimeout(() => { toast.style.display = "none"; }, 4000);
  }
})();
