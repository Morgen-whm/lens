// 默认配置与存储工具。设置页里的模型列表可以随时修改，也可以从 APIMart 同步最新模型。

// 模型列表版本号：内置列表更新时加 1，已安装的插件会自动换成新列表（你手动加的模型会保留）
export const MODELS_VERSION = 5;

const R7 = ["1:1", "3:4", "4:3", "2:3", "3:2", "9:16", "16:9"];

// 生图模型字段说明：
//   ratios       可选比例
//   resolutions  可选清晰度（写法以 APIMart 文档为准）；空数组 = 该模型没有清晰度参数，不发送
//   defaultRes   默认清晰度
//   maxRefs      参考图上限；0 = 只支持文字生图
//   refsAsUrl    true = 该模型的参考图只接受公网链接，插件会先上传到 APIMart 换成链接
//   qualities    可选质量档位（目前只有 GPT-Image 有）；defaultQuality 为默认档位
//   provider     走哪个渠道：apimart（默认）/ google（Google 官方）/ openai（OpenAI 官方）
//   model        调用接口时用的真实模型名（id 带了渠道前缀时需要）
export const DEFAULT_GEN_MODELS = [
  { id: "gpt-image-2.6-flare", label: "GPT-Image-2.6 Flare（OpenAI 最新）",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9", "1:2", "2:1", "21:9", "9:21", "1:3", "3:1"],
    resolutions: ["1k", "2k", "4k"], defaultRes: "2k", maxRefs: 16,
    qualities: ["auto", "medium", "high", "xhigh", "max"], defaultQuality: "high" },
  { id: "gpt-image-2.6-sunburst", label: "GPT-Image-2.6 Sunburst（精修编辑）",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9", "1:2", "2:1", "21:9", "9:21", "1:3", "3:1"],
    resolutions: ["1k", "2k", "4k"], defaultRes: "2k", maxRefs: 16,
    qualities: ["auto", "medium", "high", "xhigh", "max"], defaultQuality: "high" },
  { id: "gemini-nano-banana-2.1", label: "Nano Banana 2.1（Google）",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9", "21:9"],
    resolutions: ["1K", "2K", "4K"], defaultRes: "2K", maxRefs: 10 },
  { id: "seedream-5-5", label: "Seedream 5.5（豆包）",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "9:16", "16:9", "21:9"],
    resolutions: ["1K", "1.5K", "2K"], defaultRes: "2K", maxRefs: 10 },
  { id: "minimax-h3-image", label: "MiniMax H3（4K 价格约 3 倍）",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9", "21:9"],
    resolutions: ["1K", "2K", "4K"], defaultRes: "2K", maxRefs: 16 },
  { id: "flux-3-image", label: "FLUX 3（Black Forest Labs）",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9", "21:9", "9:21"],
    resolutions: ["1k", "1.5k", "2k", "4k"], defaultRes: "2k", maxRefs: 10 },
  { id: "kling-v4-image", label: "Kling V4 图像（可灵，最高 8K）",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "9:16", "16:9", "21:9"],
    resolutions: ["2K", "4K", "8K"], defaultRes: "2K", maxRefs: 10, refsAsUrl: true },
  { id: "wan2.7-image-pro", label: "Wan 2.7 Pro（通义万相）",
    ratios: R7, resolutions: ["1K", "2K", "4K"], defaultRes: "2K", maxRefs: 9 },
  { id: "qwen-image-3.0-pro", label: "Qwen Image 3.0 Pro（擅长文字排版）",
    ratios: R7, resolutions: ["1K", "2K"], defaultRes: "2K", maxRefs: 3 },
  { id: "mai-image-2.7", label: "MAI-Image-2.7（微软）",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9", "21:9"],
    resolutions: ["1K", "2K"], defaultRes: "2K", maxRefs: 5 },
  { id: "hy-image-v3.5-preview", label: "混元 Image 3.5 Preview（腾讯）",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9", "21:9"],
    resolutions: ["1K", "2K", "4K"], defaultRes: "2K", maxRefs: 5, refsAsUrl: true },
  { id: "grok-imagine-2.0-ext", label: "Grok Imagine 2.0（xAI）",
    ratios: R7, resolutions: [], maxRefs: 5, refsAsUrl: true },
  { id: "muse-image-ext", label: "Muse Image（Meta）",
    ratios: R7, resolutions: [], maxRefs: 9 },
  // ---- 官方渠道（用户自己的 OpenAI / Google Key）----
  { id: "openai/gpt-image-2.6-flare", model: "gpt-image-2.6-flare", provider: "openai", label: "GPT-Image-2.6 Flare",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9", "21:9"],
    resolutions: ["1k", "1.5k", "2k", "4k"], defaultRes: "2k", maxRefs: 16,
    qualities: ["auto", "medium", "high", "xhigh", "max"], defaultQuality: "high" },
  { id: "openai/gpt-image-2.6-sunburst", model: "gpt-image-2.6-sunburst", provider: "openai", label: "GPT-Image-2.6 Sunburst",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9", "21:9"],
    resolutions: ["1k", "1.5k", "2k", "4k"], defaultRes: "2k", maxRefs: 16,
    qualities: ["auto", "medium", "high", "xhigh", "max"], defaultQuality: "high" },
  { id: "google/gemini-nano-banana-2.1", model: "gemini-nano-banana-2.1", provider: "google", label: "Nano Banana 2.1",
    ratios: ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9", "21:9"],
    resolutions: ["1K", "2K", "4K"], defaultRes: "2K", maxRefs: 14 }
];

// 反推模型。format: gemini = Gemini 原生接口；openai = OpenAI 兼容 chat 接口
export const DEFAULT_REVERSE_MODELS = [
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen（最新，快，推荐）", format: "gemini", video: true },
  { id: "gemini-4-carbon", label: "Gemini 4 Carbon（Google 最强，较慢）", format: "gemini", video: true },
  { id: "gemini-4-argon", label: "Gemini 4 Argon", format: "gemini", video: true },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash（最便宜）", format: "gemini", video: true },
  { id: "gpt-6.1-terra", label: "GPT-6.1 Terra（擅长视觉推理）", format: "openai" },
  { id: "gpt-6.2-sol", label: "GPT-6.2 Sol（OpenAI 最新）", format: "openai" },
  // ---- 官方渠道 ----
  { id: "google/gemini-4-hydrogen", model: "gemini-4-hydrogen", provider: "google", label: "Gemini 4 Hydrogen（最新，快，推荐）", format: "gemini", video: true },
  { id: "google/gemini-4-carbon", model: "gemini-4-carbon", provider: "google", label: "Gemini 4 Carbon（Google 最强）", format: "gemini", video: true },
  { id: "google/gemini-3.8-flash", model: "gemini-3.8-flash", provider: "google", label: "Gemini 3.8 Flash（最便宜）", format: "gemini", video: true },
  { id: "openai/gpt-6.2-sol", model: "gpt-6.2-sol", provider: "openai", label: "GPT-6.2 Sol", format: "openai" },
  { id: "openai/gpt-6.1-terra", model: "gpt-6.1-terra", provider: "openai", label: "GPT-6.1 Terra（擅长视觉推理）", format: "openai" }
];

// 旧版本内置过、现在已被新模型替代的 ID：升级时从列表里移除
const RETIRED_IDS = new Set([
  "gemini-3.5-flash", "gemini-3.1-pro-preview", "gpt-5.1",
  "gpt-image-2"
]);

export const DEFAULT_SETTINGS = {
  apiKey: "",        // APIMart
  googleKey: "",     // Google 官方（Gemini API）
  openaiKey: "",     // OpenAI 官方
  baseUrl: "https://api.apimart.ai",
  saveFolder: "Lens",          // 保存在「下载」目录下的子文件夹
  autoSave: true,              // 生成完成后自动下载到本地
  savePromptTxt: true,         // 同时保存一份提示词 txt
  uiLang: "en",                // 界面语言：en / zh
  promptLang: "en",            // 反推后默认用哪种语言的提示词：en / zh
  detail: "detailed",          // 反推精度：concise / detailed
  reverseModel: DEFAULT_REVERSE_MODELS[0].id,
  genModel: DEFAULT_GEN_MODELS[0].id,
  ratio: "auto",               // auto = 跟随参考图，选最接近的比例
  resolution: "2k",
  quality: "high",
  count: 1,
  textModel: "gemini-3.8-flash", // 写变体、关键词分类、抽卡组合用的文本模型（便宜够用）
  videoModel: "gemini-4-hydrogen", // 视频反推用的模型（必须是 Gemini 系列，能看视频）
  videoDetail: "detailed",
  modelsVersion: MODELS_VERSION,
  brandMigrated: 2,
  reverseModels: DEFAULT_REVERSE_MODELS,
  genModels: DEFAULT_GEN_MODELS
};

// 新内置列表 + 用户自己加的模型（去掉已淘汰的、和内置重复的）
function mergeModels(defaults, userList) {
  const ids = new Set(defaults.map(m => m.id));
  const extra = (userList || []).filter(m => m && m.id && !ids.has(m.id) && !RETIRED_IDS.has(m.id));
  return [...defaults, ...extra];
}

let migrating = null;
export async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  // 界面语言：老用户（之前一直是中文界面）保持中文；新安装跟随浏览器语言，其余默认英文
  if (!settings?.uiLang) {
    let browserZh = false;
    try { browserZh = (navigator.language || "").toLowerCase().startsWith("zh"); } catch {}
    merged.uiLang = (settings && settings.apiKey !== undefined) || browserZh ? "zh" : "en";
  }
  // 改名为 Lens：之前版本的默认保存文件夹也跟着改（自己改过的不动）
  if (settings && settings.brandMigrated !== 2) {
    if (!settings.saveFolder || ["反推生图", "Morgen Lens"].includes(settings.saveFolder)) merged.saveFolder = "Lens";
    merged.brandMigrated = 2;
    await chrome.storage.local.set({ settings: merged });
  }
  if (settings && (settings.modelsVersion || 1) < MODELS_VERSION) {
    merged.reverseModels = mergeModels(DEFAULT_REVERSE_MODELS, settings.reverseModels);
    merged.genModels = mergeModels(DEFAULT_GEN_MODELS, settings.genModels);
    if (!merged.reverseModels.some(m => m.id === merged.reverseModel)) merged.reverseModel = DEFAULT_SETTINGS.reverseModel;
    if (!merged.genModels.some(m => m.id === merged.genModel)) merged.genModel = DEFAULT_SETTINGS.genModel;
    // v1.3 起比例默认跟随参考图
    if ((settings.modelsVersion || 1) < 3) merged.ratio = "auto";
    merged.modelsVersion = MODELS_VERSION;
    migrating = migrating || chrome.storage.local.set({ settings: merged }).finally(() => { migrating = null; });
    await migrating;
  }
  // 英文界面下提示词固定用英文（中文提示词对海外用户没有意义）
  if (merged.uiLang === "en") merged.promptLang = "en";
  return merged;
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}

// 从 APIMart 同步到的生图模型，按 ID 前缀套用已知的参数模板；认不出的用保守的通用配置
export function guessGenModelConfig(id) {
  const known = DEFAULT_GEN_MODELS.find(m => m.id === id);
  if (known) return { ...known };
  const family = [
    [/^gpt-image/, "gpt-image-2.6-flare"],
    [/^gemini-.*(banana|image)|^gemini-3/, "gemini-nano-banana-2.1"],
    [/^seedream/, "seedream-5-5"],
    [/^minimax/, "minimax-h3-image"],
    [/^flux/, "flux-3-image"],
    [/^kling/, "kling-v4-image"],
    [/^wan/, "wan2.7-image-pro"],
    [/^qwen-image/, "qwen-image-3.0-pro"],
    [/^mai-image/, "mai-image-2.7"],
    [/^hy-image/, "hy-image-v3.5-preview"],
    [/^grok/, "grok-imagine-2.0-ext"],
    [/^muse/, "muse-image-ext"]
  ].find(([re]) => re.test(id));
  const tpl = family && DEFAULT_GEN_MODELS.find(m => m.id === family[1]);
  if (tpl) return { ...tpl, id, label: id };
  return { id, label: id, ratios: R7, resolutions: [], maxRefs: 4 };
}

export function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// 任务（生图）列表：存在 storage 里，面板关掉、后台重启都不会丢。
// 所有写操作都在后台串行执行，避免多个任务同时轮询时互相覆盖。
let writeChain = Promise.resolve();
function serialized(fn) {
  const run = writeChain.then(fn, fn);
  writeChain = run.catch(() => {});
  return run;
}

export async function getTasks() {
  const { tasks } = await chrome.storage.local.get("tasks");
  return tasks || [];
}

export function updateTask(id, patch) {
  return serialized(async () => {
    const tasks = await getTasks();
    const i = tasks.findIndex(t => t.id === id);
    if (i === -1) return null;
    tasks[i] = { ...tasks[i], ...patch };
    await chrome.storage.local.set({ tasks });
    return tasks[i];
  });
}

export function addTasks(newTasks) {
  return serialized(async () => {
    const tasks = await getTasks();
    const merged = [...newTasks, ...tasks].slice(0, 200); // 只保留最近 200 条
    await chrome.storage.local.set({ tasks: merged });
  });
}

export function removeTasks(ids) {
  return serialized(async () => {
    const set = new Set(ids);
    const tasks = (await getTasks()).filter(t => !set.has(t.id));
    await chrome.storage.local.set({ tasks });
  });
}
