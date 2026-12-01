// 备份与迁移：把插件里的全部数据（设置、产品、关键词、提示词、色卡、各种记录、收藏的作品）导出成一个 JSON 文件，
// 换电脑、换文件夹或重装插件后再导入。

import { dumpDB, restoreDB } from "./db.js";

const APP = "lens";
const ACCEPTED_APPS = new Set(["lens", "morgen-lens"]); // 兼容 v2.2 导出的备份
const SKIP_KEYS = new Set(["uploadCache"]); // 上传链接缓存几天就过期，不用备份

export async function exportBackup() {
  const storage = await chrome.storage.local.get(null);
  for (const k of SKIP_KEYS) delete storage[k];
  const idb = await dumpDB();
  const data = {
    app: APP,
    version: chrome.runtime.getManifest().version,
    exported: new Date().toISOString(),
    storage,
    idb
  };
  const counts = {
    products: storage.products?.length || 0,
    keywords: storage.keywords?.length || 0,
    prompts: storage.prompts?.length || 0,
    palettes: storage.palettes?.length || 0,
    tasks: storage.tasks?.length || 0,
    reverses: idb.reverses?.length || 0,
    videos: idb.videos?.length || 0,
    works: idb.works?.length || 0
  };
  return { data, counts };
}

export function summarize(counts) {
  return `产品 ${counts.products} 个、关键词 ${counts.keywords} 个、提示词 ${counts.prompts} 条、色卡 ${counts.palettes} 组、` +
    `图片反推 ${counts.reverses} 条、视频反推 ${counts.videos} 条、生图记录 ${counts.tasks} 条、收藏作品 ${counts.works} 张`;
}

export function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("这不是有效的备份文件"); }
  if (!data || !ACCEPTED_APPS.has(data.app) || typeof data.storage !== "object") throw new Error("这不是 Lens 的备份文件");
  const s = data.storage, i = data.idb || {};
  const counts = {
    products: s.products?.length || 0, keywords: s.keywords?.length || 0, prompts: s.prompts?.length || 0,
    palettes: s.palettes?.length || 0, tasks: s.tasks?.length || 0,
    reverses: i.reverses?.length || 0, videos: i.videos?.length || 0, works: i.works?.length || 0
  };
  return { data, counts };
}

// 用备份完全替换当前数据
export async function importBackup(data) {
  await chrome.storage.local.clear();
  await chrome.storage.local.set(data.storage);
  await restoreDB(data.idb || {});
}
