// 图片处理：抓取网页图片、统一转成 JPEG、生成缩略图、提取配色。
// 在后台 service worker 和面板页里都能用（依赖 OffscreenCanvas / createImageBitmap）。

const MAX_SIDE = 1536;   // 发给模型的图片最长边，够用且省流量
const THUMB_SIDE = 320;  // 缩略图最长边

export async function fetchImageBlob(url) {
  if (url.startsWith("data:")) {
    return dataUrlToBlob(url);
  }
  let res = await fetch(url, { credentials: "include" }).catch(() => null);
  if (!res || !res.ok) {
    // 部分站点不接受带 cookie 的请求，换一种方式再试一次
    res = await fetch(url, { credentials: "omit" }).catch(() => null);
  }
  if (!res || !res.ok) {
    throw new Error(`图片下载失败（${res ? res.status : "网络错误"}），可以把图片另存后拖进面板`);
  }
  const blob = await res.blob();
  if (!blob.type.startsWith("image/") && blob.size < 100) {
    throw new Error("这个地址不是图片");
  }
  return blob;
}

export function dataUrlToBlob(dataUrl) {
  const [head, b64] = dataUrl.split(",");
  const mime = (head.match(/data:(.*?)(;|$)/) || [])[1] || "image/png";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function blobToDataUrl(blob) {
  const buf = await blob.arrayBuffer();
  let binary = "";
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:${blob.type || "image/jpeg"};base64,${btoa(binary)}`;
}

async function drawScaled(blob, maxSide) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff"; // 透明背景转 JPEG 时填白
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  const info = { width: bmp.width, height: bmp.height };
  bmp.close?.();
  return { canvas, ctx, w, h, info };
}

// 统一成 JPEG（避开 AVIF 等模型不支持的格式），同时返回缩略图和配色
export async function normalizeImage(blob) {
  const { canvas, info } = await drawScaled(blob, MAX_SIDE);
  const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  const dataUrl = await blobToDataUrl(jpeg);

  const t = await drawScaled(blob, THUMB_SIDE);
  const thumbBlob = await t.canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 });
  const thumb = await blobToDataUrl(thumbBlob);

  const palette = await extractPalette(blob);
  return { dataUrl, thumb, palette, width: info.width, height: info.height };
}

// 简单的颜色量化：缩到 64px，按 4bit 分桶统计，挑出差异足够大的前 6 个颜色
export async function extractPalette(blob, count = 6) {
  const { ctx, w, h } = await drawScaled(blob, 64);
  const { data } = ctx.getImageData(0, 0, w, h);
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b;
    buckets.set(key, e);
  }
  const sorted = [...buckets.values()]
    .map(e => ({ n: e.n, r: e.r / e.n, g: e.g / e.n, b: e.b / e.n }))
    .sort((a, b) => b.n - a.n);
  const picked = [];
  for (const c of sorted) {
    if (picked.every(p => Math.hypot(p.r - c.r, p.g - c.g, p.b - c.b) > 48)) picked.push(c);
    if (picked.length >= count) break;
  }
  const total = picked.reduce((s, c) => s + c.n, 0) || 1;
  return picked.map(c => ({
    hex: "#" + [c.r, c.g, c.b].map(v => Math.round(v).toString(16).padStart(2, "0")).join(""),
    share: Math.round((c.n / total) * 100)
  }));
}

// 把姿势图转成黑白线稿：去掉颜色和画风，只保留轮廓，避免生图时串风格
export async function toLineArt(dataUrl, maxSide = 1024) {
  const { canvas, ctx, w, h } = await drawScaled(dataUrlToBlob(dataUrl), maxSide);
  const src = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  for (let i = 0, j = 0; i < src.length; i += 4, j++) {
    gray[j] = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
  }
  // 先做一次 3x3 平滑，减少噪点
  const blur = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += gray[(y + dy) * w + x + dx];
      blur[y * w + x] = sum / 9;
    }
  }
  // Sobel 边缘检测
  const mag = new Float32Array(w * h);
  let max = 1;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = -blur[i - w - 1] - 2 * blur[i - 1] - blur[i + w - 1] + blur[i - w + 1] + 2 * blur[i + 1] + blur[i + w + 1];
      const gy = -blur[i - w - 1] - 2 * blur[i - w] - blur[i - w + 1] + blur[i + w - 1] + 2 * blur[i + w] + blur[i + w + 1];
      const m = Math.hypot(gx, gy);
      mag[i] = m;
      if (m > max) max = m;
    }
  }
  // 开平方压缩动态范围：浅色轮廓也能显示出来；绝对值很小的梯度当作噪点丢掉
  const floor = Math.max(20, max * 0.05);
  const out = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const m = mag[i];
    const v = m < floor ? 0 : Math.min(1, Math.sqrt(m / max) * 1.5);
    const ink = Math.round(255 * (1 - v)); // 白底黑线
    out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = ink;
    out.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return blobToDataUrl(blob);
}
