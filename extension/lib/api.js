// APIMart 中转接口封装：一个 Key 调用各家模型。
// 文档：https://docs.apimart.ai
//   反推：Gemini 原生 /v1beta/models/{model}:generateContent（inlineData 传图）
//         或 OpenAI 兼容 /v1/chat/completions（image_url 传图）
//   生图：POST /v1/images/generations → 返回 task_id
//   查询：GET  /v1/tasks/{task_id}

// ---------------- 渠道（APIMart / Google 官方 / OpenAI 官方） ----------------

export const PROVIDERS = {
  apimart: { label: "APIMart", keyField: "apiKey" },
  google: { label: "Google", keyField: "googleKey" },
  openai: { label: "OpenAI", keyField: "openaiKey" }
};

export function providerOf(cfg) { return cfg?.provider || "apimart"; }
export function apiModel(cfg, fallback) { return cfg?.model || cfg?.id || fallback; }
export function hasKey(settings, provider = "apimart") {
  return !!String(settings[PROVIDERS[provider]?.keyField || "apiKey"] || "").trim();
}
export function findModel(list, id) { return (list || []).find(m => m.id === id) || null; }

const NO_KEY = {
  apimart: "还没有填写 APIMart API Key，请到「设置」里填写",
  google: "这个模型走 Google 官方接口，请先在「设置」里填写 Google API Key",
  openai: "这个模型走 OpenAI 官方接口，请先在「设置」里填写 OpenAI API Key"
};

function endpointFor(settings, provider) {
  const key = String(settings[PROVIDERS[provider]?.keyField] || "").trim();
  if (!key) throw new Error(NO_KEY[provider] || NO_KEY.apimart);
  if (provider === "google") {
    return { base: (settings.googleBase || "https://generativelanguage.googleapis.com").replace(/\/+$/, ""), headers: { "x-goog-api-key": key } };
  }
  if (provider === "openai") {
    return { base: (settings.openaiBase || "https://api.openai.com").replace(/\/+$/, ""), headers: { Authorization: `Bearer ${key}` } };
  }
  return { base: base(settings), headers: { Authorization: `Bearer ${key}` } };
}

function base(settings) {
  return (settings.baseUrl || "https://api.apimart.ai").replace(/\/+$/, "");
}

function headers(settings) {
  if (!settings.apiKey) throw new Error("还没有填写 API Key，请到面板「设置」里填写");
  return {
    "Authorization": `Bearer ${settings.apiKey.trim()}`,
    "Content-Type": "application/json"
  };
}

// APIMart 有时会把结果包在 {code, data} 里，这里统一拆开并处理错误
async function readJson(res, { allowDataError = false } = {}) {
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch {
    throw new Error(`接口返回了非 JSON 内容（HTTP ${res.status}）：${text.slice(0, 200)}`);
  }
  const err = json.error || (allowDataError ? null : json.data?.error);
  if (!res.ok || err || (typeof json.code === "number" && json.code !== 0 && (json.code < 200 || json.code >= 300))) {
    const msg = err?.message || json.message || json.msg || text.slice(0, 200);
    const hint = res.status === 401 ? "（API Key 无效）"
      : res.status === 402 ? "（余额不足，请到 APIMart 充值）"
      : res.status === 429 ? "（请求太频繁，稍后再试）" : "";
    throw new Error(`HTTP ${res.status}${hint}：${msg}`);
  }
  return json;
}

// ---------------- 反推提示词 ----------------

function reversePrompt(detail, palette) {
  const length = detail === "concise"
    ? "prompt_en 写 80–130 个英文单词，抓住最关键的视觉要素。"
    : "prompt_en 写 200–320 个英文单词，尽量覆盖镜头、构图、色彩、光线、材质等全部关键参数。";
  const colors = (palette || []).length
    ? `本地取色得到的主色（按面积占比）：${palette.map(c => `${c.hex} ${c.share}%`).join("，")}。描述色彩时以你实际看到的为准，可以参考这些色值。`
    : "";
  return `你是顶级的 AI 生图提示词工程师，同时精通商业摄影、平面设计和插画。请看懂这张图，写出能让 GPT-Image、Nano Banana、Seedream 等模型尽可能还原它视觉效果的提示词。

第一步：判断图片类型，只能从这 5 个里选一个：人像摄影 / 插画动漫 / 海报版式 / 产品图 / 通用。

第二步：按类型做画面解构。每个维度写具体、可直接复用的短句，不写空泛的形容词：
- 人像摄影：主体人物、动作表情、造型妆发、身形轮廓、肤色肤调、光线色彩、成像质感
- 插画动漫：画风笔触、角色设计、脸部风格、眼型瞳孔、服装道具、色彩、构图
- 海报版式：版式层级、图层堆叠、字体文字、图形元素、色彩系统、构图节奏
- 产品图：产品主体、卖点表达、材质工艺、布光、场景道具、品牌情绪、构图
- 通用：主体元素、构图视角、场景背景、光线、色彩、风格参考
每种类型最后都要加两个维度：「生成优先级」（要还原这张图最关键的 3 点）和「易错点」（模型容易画错的地方，以及在提示词里怎么规避）。

第三步：写提示词，要求如下：
- 写成连贯的自然语言段落，不要堆砌逗号分隔的关键词，不要写 8k、masterpiece、best quality 这类无效词。
- 按这个顺序写：媒介和整体风格 → 主体（数量、外形、颜色、材质、姿态等精确细节）→ 构图和位置关系（主体在画面的什么位置、占多大比例、前中后景）→ 镜头（景别、机位角度、焦段感、景深）→ 光线（光源方向、软硬、色温、阴影和高光）→ 色彩（主色和辅色，可以写颜色名加 hex）→ 背景和环境 → 质感和后期（颗粒、锐度、胶片感等）→ 氛围。
- 图里如果有文字，用英文双引号原样写出文字内容，并说明字体风格、颜色和位置。
- 只写看得见的事实，不要猜品牌，不要写品牌名和水印。
- 「易错点」里提到的规避办法，要直接写进提示词。
- ${length}
${colors}

只输出一个 JSON 对象，不要任何解释，也不要 Markdown 代码块：
{
  "type": "图片类型（上面 5 个之一）",
  "dimensions": [{"name": "维度名", "value": "中文描述"}],
  "prompt_en": "完整英文提示词",
  "prompt_zh": "和英文版内容一致的中文提示词",
  "style_prompt_en": "只保留风格、场景、背景、道具、构图、镜头、光线、色彩、质感和氛围，去掉原图里的具体主体或产品，写成可以套用到任意产品上的英文提示词，用 the product 指代主体",
  "style_prompt_zh": "同上，中文版，用「产品」指代主体",
  "palette": [{"hex": "上面给出的色值之一", "role": "角色，如主色、背景色、辅助色、点缀色、高光、阴影", "usage": "这个颜色用在画面的哪里，10 个字以内"}]
}${colors ? "\npalette 按上面给出的色值逐个标注，顺序保持一致。" : "\n没有给出色值时，palette 输出空数组。"}`;
}

function extractJson(text) {
  if (!text) throw new Error("模型没有返回内容");
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(cleaned); } catch {}
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch {}
  }
  // 解析失败也不要浪费结果：把整段文字当作提示词
  return { prompt_en: cleaned, prompt_zh: cleaned, style_prompt_en: cleaned, style_prompt_zh: cleaned, dimensions: [] };
}

// dataUrl 为空时就是纯文字调用（写变体、关键词分类、抽卡组合）。返回模型输出的原始文字。
function imagePart(dataUrl) {
  const [head, b64] = dataUrl.split(",");
  const mimeType = (head.match(/data:(.*?);/) || [])[1] || "image/jpeg";
  return { inlineData: { mimeType, data: b64 } };
}

async function geminiText(settings, model, dataUrl, promptText, temperature = 0.4, provider = "apimart") {
  const parts = dataUrl ? [imagePart(dataUrl)] : [];
  parts.push({ text: promptText });
  return geminiParts(settings, model, parts, temperature, provider);
}

// 通用的 Gemini 原生调用：parts 里可以放图片、视频（fileData）和文字。APIMart 和 Google 官方格式相同
async function geminiParts(settings, model, parts, temperature = 0.4, provider = "apimart") {
  const ep = endpointFor(settings, provider);
  const hdrs = { ...ep.headers, "Content-Type": "application/json" };
  const url = `${ep.base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    contents: [{ role: "user", parts }],
    generationConfig: { temperature, responseMimeType: "application/json" }
  };
  let res = await fetch(url, { method: "POST", headers: hdrs, body: JSON.stringify(body) });
  if (res.status === 400) {
    // 个别渠道不支持 responseMimeType，去掉再试一次
    delete body.generationConfig.responseMimeType;
    res = await fetch(url, { method: "POST", headers: hdrs, body: JSON.stringify(body) });
  }
  const json = await readJson(res);
  const payload = json.candidates ? json : (json.data || json);
  const outParts = payload.candidates?.[0]?.content?.parts || [];
  const text = outParts.filter(p => !p.thought).map(p => p.text || "").join("");
  if (!text) {
    const reason = payload.promptFeedback?.blockReason || payload.candidates?.[0]?.finishReason;
    throw new Error(`模型没有返回文字${reason ? `（${reason}）` : ""}`);
  }
  return text;
}

async function openaiText(settings, model, dataUrl, promptText, provider = "apimart") {
  const ep = endpointFor(settings, provider);
  const url = `${ep.base}/v1/chat/completions`;
  const content = dataUrl
    ? [{ type: "image_url", image_url: { url: dataUrl } }, { type: "text", text: promptText }]
    : promptText;
  const body = {
    model,
    stream: false, // 不传 temperature：GPT-6 等推理模型只接受默认值
    messages: [{ role: "user", content }]
  };
  const res = await fetch(url, { method: "POST", headers: { ...ep.headers, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await readJson(res);
  const payload = json.choices ? json : (json.data || json);
  const text = payload.choices?.[0]?.message?.content;
  const out = typeof text === "string" ? text : (text || []).map(c => c.text || "").join("");
  if (!out) throw new Error("模型没有返回文字");
  return out;
}

// 模型用哪种调用格式：Google 官方一定是 Gemini 格式，OpenAI 官方一定是 OpenAI 格式，APIMart 看配置
export function modelFormat(settings, modelId) {
  const cfg = findModel(settings.reverseModels, modelId);
  const provider = providerOf(cfg);
  if (provider === "google") return "gemini";
  if (provider === "openai") return "openai";
  return cfg?.format || (/^gemini/i.test(apiModel(cfg, modelId)) ? "gemini" : "openai");
}

// 英文界面：让模型把给人看的字段（维度名、类型、标题、分镜说明等）写成英文；*_zh 字段仍然写中文
export function langDirective(settings) {
  return settings?.uiLang === "en"
    ? "\n\nOUTPUT LANGUAGE: The user interface is English. Write every human-readable value (dimension names and values, type, title, change, summary, palette role and usage, shot fields such as shot_size/camera/content/transition/text/audio, subject descriptions) in English. Keep JSON keys exactly as specified. Only fields whose key ends in _zh stay in Chinese, except script_zh, which should keep the spoken language of the video."
    : "";
}

function rawCall(settings, modelId, dataUrl, promptText, temperature) {
  promptText += langDirective(settings);
  const cfg = findModel(settings.reverseModels, modelId);
  const provider = providerOf(cfg);
  const model = apiModel(cfg, modelId);
  return modelFormat(settings, modelId) === "openai"
    ? openaiText(settings, model, dataUrl, promptText, provider)
    : geminiText(settings, model, dataUrl, promptText, temperature, provider);
}

// 纯文字任务：必须拿到合法 JSON，否则报错（不像反推那样兜底）
function strictJson(text) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(cleaned); } catch {}
  const a = cleaned.indexOf("{"), b = cleaned.lastIndexOf("}");
  if (a !== -1 && b > a) { try { return JSON.parse(cleaned.slice(a, b + 1)); } catch {} }
  throw new Error("模型返回的格式不对，请重试一次");
}

export async function textCall(settings, modelId, promptText, temperature = 0.8) {
  return strictJson(await rawCall(settings, modelId, null, promptText, temperature));
}

// 把不同版本的维度格式（旧版是对象，新版是数组）统一成 [{name, value}]
const OLD_DIM_LABELS = { subject: "主体", composition: "构图", camera: "镜头", lighting: "光线", color: "色彩", texture: "质感", background: "背景", style: "风格" };
export function dimsList(result) {
  const d = result?.dimensions;
  if (Array.isArray(d)) return d.filter(x => x && x.value).map(x => ({ name: String(x.name || ""), value: String(x.value) }));
  if (d && typeof d === "object") return Object.entries(d).filter(([, v]) => v).map(([k, v]) => ({ name: OLD_DIM_LABELS[k] || k, value: String(v) }));
  return [];
}

async function visionCall(settings, modelId, dataUrl, promptText) {
  return extractJson(await rawCall(settings, modelId, dataUrl, promptText, 0.4));
}

export async function reverseImage(settings, modelId, dataUrl, detail, palette) {
  const result = await visionCall(settings, modelId, dataUrl, reversePrompt(detail, palette));
  // 把模型给出的颜色用途合并到本地取色结果上（色值以本地为准）
  if (Array.isArray(result.palette) && (palette || []).length) {
    const roles = result.palette.filter(p => p && p.hex);
    result.palette = palette.map(c => {
      const m = roles.find(r => String(r.hex).toLowerCase() === c.hex.toLowerCase())
        || roles[palette.indexOf(c)];
      return { hex: c.hex, share: c.share, role: m?.role || "", usage: m?.usage || "" };
    });
  }
  return result;
}

// ---------------- 姿势解析 ----------------

const POSE_PROMPT = `你是动作捕捉和人体姿态分析专家。请分析这张图中人物（或动物、角色）的姿势，只描述空间和动作信息，完全不要描述长相、发型、服装、颜色、画风和背景。

只输出一个 JSON 对象，不要任何解释，也不要 Markdown 代码块：
{
  "subjects": 人物数量（数字）,
  "pose_en": "英文姿势描述，80–160 个单词",
  "pose_zh": "和英文版内容一致的中文描述"
}

描述要覆盖：
- 每个人在画面中的位置（左/中/右、前景/背景）和大小比例
- 身体朝向（正面/侧面/背面/四分之三侧）和躯干的倾斜、扭转
- 头部角度和视线方向
- 双臂、双手的位置，手势和手指的状态
- 双腿、双脚的位置，站、坐、跪、走、跳等
- 重心落在哪里，支撑点在哪里
- 和地面、物体或其他人的接触点，以及受力关系（推、拉、倚靠、托举等）
- 镜头视角（俯拍/仰拍/平视）和景别（全身/半身/特写）`;

export async function parsePose(settings, modelId, dataUrl) {
  const r = await visionCall(settings, modelId, dataUrl, POSE_PROMPT);
  if (!r.pose_en && !r.pose_zh) throw new Error("没有解析出姿势，换一张人物更清楚的图试试");
  return { subjects: r.subjects || null, pose_en: r.pose_en || r.pose_zh, pose_zh: r.pose_zh || r.pose_en };
}

// ---------------- 上传参考图 ----------------
// 部分模型（Kling、Grok、混元）只接受公网图片链接，需要先上传到 APIMart。
// 同一张图 2 天内重复使用时直接用缓存的链接，不重复上传。

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function uploadImage(settings, dataUrl) {
  if (/^https?:/.test(dataUrl)) return dataUrl;
  const key = await sha256(dataUrl);
  const { uploadCache = {} } = await chrome.storage.local.get("uploadCache");
  const now = Date.now() / 1000;
  const hit = uploadCache[key];
  if (hit && hit.expires_at - now > 24 * 3600) return hit.url;

  const [head, b64] = dataUrl.split(",");
  const mime = (head.match(/data:(.*?);/) || [])[1] || "image/jpeg";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mime }), mime === "image/png" ? "ref.png" : "ref.jpg");

  const { Authorization } = headers(settings);
  const res = await fetch(`${base(settings)}/v1/uploads/images?retention_days=3`, {
    method: "POST", headers: { Authorization }, body: form // 不手动设 Content-Type，让浏览器带上 boundary
  });
  const json = await readJson(res);
  const d = json.url ? json : (json.data || {});
  if (!d.url) throw new Error("参考图上传成功但没有返回链接");

  // 清理过期缓存，写入新记录
  for (const k of Object.keys(uploadCache)) if (uploadCache[k].expires_at < now) delete uploadCache[k];
  uploadCache[key] = { url: d.url, expires_at: d.expires_at || now + 3 * 24 * 3600 };
  await chrome.storage.local.set({ uploadCache });
  return d.url;
}

// ---------------- 生图 ----------------

export async function submitGeneration(settings, { model, prompt, ratio, resolution, quality, imageUrls }) {
  const cfg = findModel(settings.genModels, model) || {};
  const realModel = apiModel(cfg, model);
  const body = { model: realModel, prompt, n: 1 };
  if (ratio) body.size = ratio;
  // 没有清晰度参数的模型（Grok、Muse）不能发送 resolution，否则会报错
  if (resolution && (cfg.resolutions?.length ?? 1) > 0) body.resolution = resolution;
  if (quality && cfg.qualities?.includes(quality)) body.quality = quality;

  let refs = imageUrls || [];
  if (refs.length && cfg.maxRefs === 0) throw new Error(`${cfg.label || model} 只支持文字生图，请取消参考图`);
  if (refs.length && cfg.refsAsUrl) {
    refs = await Promise.all(refs.map(r => uploadImage(settings, r)));
  }
  if (refs.length) body.image_urls = refs;

  if (realModel.startsWith("seedream")) {
    body.watermark = false;
    body.output_format = "png";
  }
  if (realModel.startsWith("minimax")) body.output_format = "png";

  const res = await fetch(`${base(settings)}/v1/images/generations`, {
    method: "POST", headers: headers(settings), body: JSON.stringify(body)
  });
  const json = await readJson(res);
  const d = Array.isArray(json.data) ? json.data[0] : json.data;
  const taskId = d?.task_id || d?.id || json.task_id;
  if (!taskId) throw new Error("提交成功但没有拿到任务 ID：" + JSON.stringify(json).slice(0, 200));
  return taskId;
}

// ---------------- 同步模型列表 ----------------
// GET /v1/models?expand=category 返回账号可用的全部模型，带分类和能力标签（Vision 表示能看图）

export async function listModels(settings) {
  const res = await fetch(`${base(settings)}/v1/models?expand=category`, { headers: headers(settings) });
  const json = await readJson(res);
  const list = Array.isArray(json.data) ? json.data : (json.data?.data || []);
  const tags = m => (m.capability_tags || []).map(t => String(t).toLowerCase());
  const vision = list
    .filter(m => m.category === "chat" && tags(m).includes("vision"))
    .map(m => ({ id: m.id, owner: m.owned_by, created: m.created || 0 }));
  const image = list
    .filter(m => m.category === "image")
    .map(m => ({ id: m.id, owner: m.owned_by, created: m.created || 0, tags: m.capability_tags || [] }));
  const byNew = (a, b) => (b.created - a.created) || a.id.localeCompare(b.id);
  return { vision: vision.sort(byNew), image: image.sort(byNew) };
}

export async function queryTask(settings, taskId) {
  const res = await fetch(`${base(settings)}/v1/tasks/${encodeURIComponent(taskId)}?language=${settings.uiLang === "en" ? "en" : "zh"}`, {
    headers: headers(settings)
  });
  // 网络或服务器错误会抛出，由轮询逻辑重试；任务本身失败时 data.error 里有原因
  const json = await readJson(res, { allowDataError: true });
  const d = json.data || json;
  const urls = [];
  for (const img of d.result?.images || []) {
    if (Array.isArray(img.url)) urls.push(...img.url);
    else if (img.url) urls.push(img.url);
  }
  return {
    status: d.status,                // pending / processing / completed / failed / cancelled
    progress: d.progress ?? null,
    urls,
    error: d.error?.message || d.fail_reason || null
  };
}

// ---------------- 提示词变体 ----------------

export const VARIANT_DIRECTIONS = [
  { id: "same_style_new_subject", label: "同风格换主体", desc: "保留媒介、画风、光线、色彩和质感，换成不同的主体" },
  { id: "same_composition_new_scene", label: "同构图换场景", desc: "保留构图、景别、机位和主体摆放，换到不同的场景和环境" },
  { id: "same_light_new_story", label: "同光线换故事", desc: "保留光线和色调氛围，讲一个不同的画面故事" },
  { id: "same_palette_new_use", label: "同配色换用途", desc: "保留整套配色，改成不同的商业用途，比如海报、包装、Banner、社媒封面" },
  { id: "series", label: "同体系系列图", desc: "同一套视觉体系下的一组系列画面，彼此有变化，但一眼能看出是同一系列" },
  { id: "ecommerce", label: "电商详情套图", desc: "同一视觉风格下的电商详情页套图：主图、使用场景、细节特写、卖点展示、规格或包装" }
];

export async function generateVariants(settings, model, { reverse, directions, perDirection, extra }) {
  const dims = dimsList(reverse).map(d => `- ${d.name}：${d.value}`).join("\n");
  const dirs = VARIANT_DIRECTIONS.filter(d => directions.includes(d.id))
    .map(d => `- ${d.id}（${d.label}）：${d.desc}`).join("\n");
  const prompt = `你是资深的 AI 生图提示词工程师和电商视觉策划。下面是一条从参考图反推出来的提示词和画面解构，请按指定方向写出变体提示词。

原提示词（英文）：
${reverse.prompt_en || reverse.prompt_zh}

画面解构：
${dims || "（无）"}

要写的方向（每个方向写 ${perDirection} 条，同一方向的几条之间也要有明显区别）：
${dirs}
${extra ? `\n补充要求（优先满足）：${extra}\n` : ""}
写作要求：
- 每条都是完整的、可以直接用来生图的提示词，写法和原提示词一致：自然语言段落，具体、可见的描述，长度和原提示词相近。
- 明确保留该方向要求保留的元素，只改变该改变的部分。
- 不写品牌名，不写 8k、masterpiece 之类的无效词。

只输出一个 JSON 对象，不要任何解释，也不要 Markdown 代码块：
{"variants": [{"direction": "方向代码", "title": "10 个字以内的中文小标题", "change": "相比原图改了什么，一句中文", "prompt_en": "英文提示词", "prompt_zh": "中文提示词"}]}`;
  const r = await textCall(settings, model, prompt, 0.9);
  const list = (r.variants || []).filter(v => v && (v.prompt_en || v.prompt_zh));
  if (!list.length) throw new Error("没有生成出变体，请重试");
  return list.map(v => ({
    direction: v.direction, title: v.title || "", change: v.change || "",
    prompt_en: v.prompt_en || v.prompt_zh, prompt_zh: v.prompt_zh || v.prompt_en
  }));
}

// ---------------- 关键词分类 ----------------

export const KEYWORD_AXES = [
  { id: "style", label: "风格" },
  { id: "subject", label: "主体" },
  { id: "composition", label: "构图" },
  { id: "color", label: "色彩" },
  { id: "motion", label: "动态" }
];

export async function classifyKeywords(settings, model, items) {
  const prompt = `下面是从网页上收集的 AI 生图关键词。请给每个词归类，并给出简洁的中文和英文写法（适合直接放进生图提示词，2–8 个词）。

分类只能从这几个里选：
- style：风格、画风、摄影风格、艺术流派、质感
- subject：主体、人物、物品、动物、场景中的主要对象
- composition：构图、景别、视角、镜头、布局
- color：色彩、配色、色调、光线色温
- motion：动作、姿态、动态、情绪张力
- other：以上都不是（或者不是生图相关的词）

输入：
${JSON.stringify(items.map(i => ({ id: i.id, text: i.text })))}

只输出一个 JSON 对象，不要任何解释，也不要 Markdown 代码块：
{"items": [{"id": "原样返回", "category": "style|subject|composition|color|motion|other", "zh": "中文", "en": "English"}]}`;
  const r = await textCall(settings, model, prompt, 0.2);
  return r.items || [];
}

// ---------------- 抽卡组合成提示词 ----------------
// combos: [{ style, subject, composition, color, motion }]，每项是关键词文字（可以为空）

export async function composeKeywords(settings, model, combos, extra) {
  const prompt = `你是资深的 AI 生图提示词工程师。下面每一组是从灵感卡里抽出的关键词，请把每一组写成一条完整、连贯、可以直接生图的提示词。

要求：
- 每组关键词都要体现出来，彼此冲突时做合理的取舍和融合。
- 补全合理的细节：光线、镜头、背景、质感、氛围，让画面具体可见。
- 写成自然语言段落，英文 60–120 个单词，不写 8k、masterpiece 之类的无效词。
${extra ? `- 补充要求（优先满足）：${extra}\n` : ""}
关键词组：
${combos.map((c, i) => `${i + 1}. 风格：${c.style || "不限"}；主体：${c.subject || "不限"}；构图：${c.composition || "不限"}；色彩：${c.color || "不限"}；动态：${c.motion || "不限"}`).join("\n")}

只输出一个 JSON 对象，按输入顺序，不要任何解释，也不要 Markdown 代码块：
{"prompts": [{"title": "10 个字以内的中文小标题", "prompt_en": "英文提示词", "prompt_zh": "中文提示词"}]}`;
  const r = await textCall(settings, model, prompt, 0.9);
  const list = (r.prompts || []).filter(p => p && (p.prompt_en || p.prompt_zh));
  if (!list.length) throw new Error("没有写出提示词，请重试");
  return list.map(p => ({ title: p.title || "", prompt_en: p.prompt_en || p.prompt_zh, prompt_zh: p.prompt_zh || p.prompt_en }));
}

// 不调用模型的简单组合（免费）
export function templateCompose(c, zh) {
  if (zh) {
    return [c.style && `${c.style}风格`, c.subject && `画面主体是${c.subject}`, c.composition && `构图：${c.composition}`,
      c.color && `色彩：${c.color}`, c.motion && `动态：${c.motion}`].filter(Boolean).join("，") + "。";
  }
  return [c.style && `${c.style} style image`, c.subject && `featuring ${c.subject}`, c.composition && `composition: ${c.composition}`,
    c.color && `color palette: ${c.color}`, c.motion && `motion and mood: ${c.motion}`].filter(Boolean).join(", ") + ".";
}


// ---------------- 视频 ----------------

export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // APIMart 视频上传默认上限 50MB

// 上传视频到 APIMart，换成公网链接（Gemini 通过 fileData.fileUri 读取）
export async function uploadVideo(settings, blob, filename = "video.mp4") {
  if (blob.size > MAX_VIDEO_BYTES) throw new Error(`视频有 ${(blob.size / 1048576).toFixed(1)}MB，超过 50MB 上限，请先压缩或剪短`);
  const form = new FormData();
  form.append("file", blob, filename);
  const { Authorization } = headers(settings);
  const res = await fetch(`${base(settings)}/v1/uploads/videos?retention_days=3`, {
    method: "POST", headers: { Authorization }, body: form
  });
  const json = await readJson(res);
  const d = json.url ? json : (json.data || {});
  if (!d.url) throw new Error("视频上传成功但没有返回链接");
  return { url: d.url, expires_at: d.expires_at || Math.floor(Date.now() / 1000) + 3 * 86400 };
}

function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function videoPrompt({ detail, mode, duration, frameTimes, title }) {
  const source = mode === "file"
    ? "你会收到完整的视频文件（包括声音）。"
    : `你会收到从视频里按时间顺序截取的 ${frameTimes.length} 帧画面，对应的时间点依次是：${frameTimes.map(fmtTime).join("、")}。没有声音，声音相关的内容请写「无法判断」，不要编造。`;
  const shotRule = detail === "concise" ? "分镜最多 8 个，合并相近的镜头。" : "分镜尽量完整，最多 20 个。";
  return `你是资深的短视频导演、剪辑师和 AI 视频提示词工程师。请拆解这条视频，写出可以直接用在最新 AI 视频模型（Seedance 2.5、Kling V4、Veo 3 等）上的提示词。
${source}
${duration ? `视频时长约 ${fmtTime(duration)}。` : ""}${title ? `视频来源页标题：${title}。` : ""}

要求：
1. 先判断视频类型，比如：产品展示 / 带货口播 / 知识口播 / vlog / 广告片 / 剧情短片 / 教程 / 音乐卡点 / 风景空镜。
2. 整体解构，每一项写具体、可复用的短句：整体风格、节奏、色调与光线、镜头语言、剪辑与转场、声音（配乐风格、口播、音效）、字幕与画面文字、生成优先级（复刻这条视频最关键的 3 点）、易错点（AI 视频模型容易做错的地方和规避写法）。
3. 分镜表：按时间顺序列出每个镜头的起止时间、景别、运镜（推、拉、摇、移、跟、升降、固定、手持等）、画面内容、转场方式、字幕或画面文字、声音。${shotRule}
4. 每个镜头写一条英文视频提示词（shot prompt）：主体和动作 + 场景 + 运镜 + 光线色调 + 风格，可以单独拿去生成这一个镜头。
5. 写一条整体视频提示词：目前的视频模型一次只能生成 3–30 秒，而且不支持多镜头参数，所以请把整条视频浓缩成一次生成的版本（不超过 15 秒），用时间段写清楚节奏，比如 "0–3s: ... 3–6s: ..."，在一段话里写完镜头变化、运镜、光线、风格和声音氛围。
6. 如果有口播或台词，把能听清的内容整理成中文文案；没有就留空。
7. 只写看得见、听得见的事实，不写品牌名和水印。

只输出一个 JSON 对象，不要任何解释，也不要 Markdown 代码块：
{
  "type": "视频类型",
  "summary": "一句话概括这条视频",
  "aspect": "画面比例，如 9:16",
  "dimensions": [{"name": "维度名", "value": "中文描述"}],
  "shots": [{"start": "0:00", "end": "0:03", "shot_size": "景别", "camera": "运镜", "content": "画面内容", "transition": "转场", "text": "字幕或画面文字", "audio": "声音", "prompt_en": "这个镜头的英文提示词"}],
  "prompt_en": "整体英文视频提示词（按时间段写，≤15 秒）",
  "prompt_zh": "整体中文视频提示词，和英文版内容一致",
  "script_zh": "口播或台词文案，没有就是空字符串"
}`;
}

// 视频反推：有上传链接时把整条视频交给模型（含声音），否则用截取的关键帧
// frames: [{ t, dataUrl }]
// fileUrl 只有在和模型同一个渠道时才能用（APIMart 上传的链接给 APIMart，Google 上传的文件给 Google）。
// youtubeUrl：Google 官方渠道可以直接分析公开的 YouTube 视频（含声音）。
export async function reverseVideo(settings, model, { fileUrl, fileProvider, mime, youtubeUrl, frames, duration, detail, title }) {
  if (modelFormat(settings, model) !== "gemini") throw new Error("视频反推只能用 Gemini 系列模型，请在上面换一个");
  const cfg = findModel(settings.reverseModels, model);
  const provider = providerOf(cfg);
  let fileUri = null, fileMime = mime || "video/mp4";
  if (fileUrl && (fileProvider || "apimart") === provider) fileUri = fileUrl;
  else if (provider === "google" && youtubeUrl) { fileUri = youtubeUrl; fileMime = "video/mp4"; }
  const mode = fileUri ? "file" : "frames";
  const parts = [];
  if (fileUri) {
    parts.push({ fileData: { mimeType: fileMime, fileUri } });
  } else {
    if (!frames?.length) throw new Error("没有可分析的视频画面");
    for (const f of frames) {
      parts.push({ text: `[${fmtTime(f.t)}]` });
      parts.push(imagePart(f.dataUrl));
    }
  }
  parts.push({ text: videoPrompt({ detail, mode, duration, frameTimes: (frames || []).map(f => f.t), title }) + langDirective(settings) });
  const r = extractJson(await geminiParts(settings, apiModel(cfg, model), parts, 0.4, provider));
  if (!r.shots && !r.prompt_en) throw new Error("模型没有按格式返回结果，请重试");
  r.shots = Array.isArray(r.shots) ? r.shots : [];
  r.mode = mode;
  return r;
}


// ---------------- Google 官方：上传视频（Files API，可续传上传） ----------------

export async function uploadVideoGoogle(settings, blob, mime = "video/mp4", name = "video") {
  const ep = endpointFor(settings, "google");
  const start = await fetch(`${ep.base}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      ...ep.headers,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(blob.size),
      "X-Goog-Upload-Header-Content-Type": mime,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ file: { display_name: name } })
  });
  if (!start.ok) await readJson(start);
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new Error("Google 没有返回上传地址");
  const up = await fetch(uploadUrl, {
    method: "POST",
    headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize", "Content-Length": String(blob.size) },
    body: blob
  });
  const info = await readJson(up);
  let file = info.file || info;
  // 视频要处理完（状态变成 ACTIVE）才能用，最多等 2 分钟
  for (let i = 0; i < 40 && file.state && file.state !== "ACTIVE"; i++) {
    if (file.state === "FAILED") throw new Error("Google 处理视频失败");
    await new Promise(r => setTimeout(r, 3000));
    const res = await fetch(`${ep.base}/v1beta/${file.name}`, { headers: ep.headers });
    file = await readJson(res);
  }
  return { url: file.uri, mime: file.mimeType || mime, expires_at: file.expirationTime ? Math.floor(Date.parse(file.expirationTime) / 1000) : Math.floor(Date.now() / 1000) + 47 * 3600 };
}

// ---------------- 官方渠道生图（同步返回图片） ----------------

function dataUrlParts(dataUrl) {
  const [head, b64] = dataUrl.split(",");
  return { mime: (head.match(/data:(.*?);/) || [])[1] || "image/jpeg", b64 };
}

function dataUrlToBlobLocal(dataUrl) {
  const { mime, b64 } = dataUrlParts(dataUrl);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

// 按比例和清晰度算出像素尺寸（边长取 16 的倍数）
function pixelSize(ratio, resolution) {
  const [a, b] = String(ratio || "1:1").split(":").map(Number);
  const long = { "1k": 1024, "1.5k": 1536, "2k": 2048, "4k": 3840 }[String(resolution || "1k").toLowerCase()] || 1024;
  const r = (a || 1) / (b || 1);
  const w = r >= 1 ? long : long * r;
  const h = r >= 1 ? long / r : long;
  const q = v => Math.max(256, Math.round(v / 16) * 16);
  return `${q(w)}x${q(h)}`;
}

function standardSize(ratio) {
  const [a, b] = String(ratio || "1:1").split(":").map(Number);
  const r = (a || 1) / (b || 1);
  return r > 1.15 ? "1536x1024" : r < 0.87 ? "1024x1536" : "1024x1024";
}

async function openaiImage(settings, model, { prompt, ratio, resolution, quality, imageUrls }) {
  const ep = endpointFor(settings, "openai");
  const call = async size => {
    if (imageUrls?.length) {
      const form = new FormData();
      form.append("model", model);
      form.append("prompt", prompt);
      form.append("size", size);
      if (quality) form.append("quality", quality);
      imageUrls.forEach((u, i) => form.append("image[]", dataUrlToBlobLocal(u), `ref${i + 1}.jpg`));
      return fetch(`${ep.base}/v1/images/edits`, { method: "POST", headers: ep.headers, body: form });
    }
    const body = { model, prompt, size, n: 1 };
    if (quality) body.quality = quality;
    return fetch(`${ep.base}/v1/images/generations`, {
      method: "POST", headers: { ...ep.headers, "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  };
  let res = await call(pixelSize(ratio, resolution));
  if (res.status === 400) {
    // 不支持自定义尺寸时，退回标准尺寸再试
    const text = await res.clone().text();
    if (/size/i.test(text)) res = await call(standardSize(ratio));
  }
  const json = await readJson(res);
  const list = (json.data || []).map(d => d.b64_json && `data:image/png;base64,${d.b64_json}`).filter(Boolean);
  if (!list.length) throw new Error("OpenAI 没有返回图片");
  return list;
}

async function googleImage(settings, model, { prompt, ratio, resolution, imageUrls }) {
  const ep = endpointFor(settings, "google");
  const input = [{ type: "text", text: prompt }];
  for (const u of imageUrls || []) {
    const { mime, b64 } = dataUrlParts(u);
    input.push({ type: "image", mime_type: mime, data: b64 });
  }
  const body = {
    model,
    input,
    response_format: { type: "image", mime_type: "image/png", aspect_ratio: ratio || "1:1", image_size: String(resolution || "1K").toUpperCase() }
  };
  const res = await fetch(`${ep.base}/v1beta/interactions`, {
    method: "POST", headers: { ...ep.headers, "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  const json = await readJson(res);
  const out = [];
  if (json.output_image?.data) out.push(json.output_image);
  for (const step of json.steps || []) {
    for (const c of step.content || []) if (c.type === "image" && c.data && !out.includes(c)) out.push(c);
  }
  const uniq = [...new Map(out.map(o => [o.data.slice(0, 64), o])).values()];
  if (!uniq.length) throw new Error("Google 没有返回图片" + (json.output_text ? "：" + String(json.output_text).slice(0, 120) : ""));
  return uniq.map(o => `data:${o.mime_type || "image/png"};base64,${o.data}`);
}

// 官方渠道生图：返回 data URL 数组
export async function generateDirect(settings, modelId, opts) {
  const cfg = findModel(settings.genModels, modelId);
  const provider = providerOf(cfg);
  const model = apiModel(cfg, modelId);
  if (provider === "openai") return openaiImage(settings, model, opts);
  if (provider === "google") return googleImage(settings, model, opts);
  throw new Error("这个模型不是官方渠道");
}
