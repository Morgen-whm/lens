// 反推记录：存在浏览器的 IndexedDB 里（容量大，几百条带原图的记录也没问题）。
// reverses 表存元数据、缩略图和反推结果；images 表单独存原图，列表加载时不用读大图。

const DB_NAME = "fantui";
const DB_VERSION = 4; // v2：works（作品收藏）；v3：videos（视频反推记录）；v4：blobs（官方渠道生成的图片）
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("reverses")) {
        const s = db.createObjectStore("reverses", { keyPath: "id" });
        s.createIndex("created", "created");
        s.createIndex("captureId", "captureId");
      }
      if (!db.objectStoreNames.contains("images")) {
        db.createObjectStore("images", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("works")) {
        db.createObjectStore("works", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("videos")) {
        db.createObjectStore("videos", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("blobs")) {
        db.createObjectStore("blobs", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error); };
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("写入被中断"));
  });
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// 保存一条反推记录。同一张图多次反推会各存一条，但原图只存一份。
export async function addReverse(record, dataUrl) {
  const db = await openDB();
  const tx = db.transaction(["reverses", "images"], "readwrite");
  tx.objectStore("reverses").put(record);
  if (dataUrl) tx.objectStore("images").put({ id: record.captureId, dataUrl });
  await done(tx);
  // 通知面板刷新列表（IndexedDB 没有跨页面的变更事件）
  await chrome.storage.local.set({ reverseHistoryRev: Date.now() });
}

// 返回全部记录（不含原图），新的在前
export async function listReverses() {
  const db = await openDB();
  const tx = db.transaction("reverses", "readonly");
  const all = await reqP(tx.objectStore("reverses").getAll());
  return all.sort((a, b) => b.created - a.created);
}

export async function getReverseImage(captureId) {
  const db = await openDB();
  const tx = db.transaction("images", "readonly");
  const row = await reqP(tx.objectStore("images").get(captureId));
  return row?.dataUrl || null;
}

export async function deleteReverses(ids) {
  const db = await openDB();
  const tx = db.transaction(["reverses", "images"], "readwrite");
  const rev = tx.objectStore("reverses");
  const img = tx.objectStore("images");
  const removedCaptures = new Set();
  for (const id of ids) {
    const r = await reqP(rev.get(id));
    if (!r) continue;
    rev.delete(id);
    removedCaptures.add(r.captureId);
  }
  // 原图只在没有其他记录引用时才删除
  for (const cid of removedCaptures) {
    const others = await reqP(rev.index("captureId").getAllKeys(cid));
    if (!others.filter(k => !ids.includes(k)).length) img.delete(cid);
  }
  await done(tx);
  await chrome.storage.local.set({ reverseHistoryRev: Date.now() });
}

export async function clearReverses() {
  const db = await openDB();
  const tx = db.transaction(["reverses", "images"], "readwrite");
  tx.objectStore("reverses").clear();
  tx.objectStore("images").clear();
  await done(tx);
  await chrome.storage.local.set({ reverseHistoryRev: Date.now() });
}

export async function countReverses() {
  const db = await openDB();
  return reqP(db.transaction("reverses", "readonly").objectStore("reverses").count());
}

// ---------------- 作品收藏 ----------------
// 生成结果的线上链接几天后会失效，所以收藏时把图片本身存一份（最长边 1536px）

export async function addWork(work) {
  const db = await openDB();
  const tx = db.transaction("works", "readwrite");
  tx.objectStore("works").put(work);
  await done(tx);
  await chrome.storage.local.set({ worksRev: Date.now() });
}

export async function listWorks() {
  const db = await openDB();
  const all = await reqP(db.transaction("works", "readonly").objectStore("works").getAll());
  return all.sort((a, b) => b.created - a.created);
}

export async function deleteWork(id) {
  const db = await openDB();
  const tx = db.transaction("works", "readwrite");
  tx.objectStore("works").delete(id);
  await done(tx);
  await chrome.storage.local.set({ worksRev: Date.now() });
}

// ---------------- 视频反推记录 ----------------

export async function addVideoRecord(rec) {
  const db = await openDB();
  const tx = db.transaction("videos", "readwrite");
  tx.objectStore("videos").put(rec);
  await done(tx);
  await chrome.storage.local.set({ videoHistoryRev: Date.now() });
}

export async function listVideoRecords() {
  const db = await openDB();
  const all = await reqP(db.transaction("videos", "readonly").objectStore("videos").getAll());
  return all.sort((a, b) => b.created - a.created);
}

export async function deleteVideoRecord(id) {
  const db = await openDB();
  const tx = db.transaction("videos", "readwrite");
  tx.objectStore("videos").delete(id);
  await done(tx);
  await chrome.storage.local.set({ videoHistoryRev: Date.now() });
}

// ---------------- 备份与迁移 ----------------

const BACKUP_STORES = ["reverses", "images", "works", "videos", "blobs"];

export async function dumpDB() {
  const db = await openDB();
  const out = {};
  for (const name of BACKUP_STORES) {
    if (!db.objectStoreNames.contains(name)) continue;
    out[name] = await reqP(db.transaction(name, "readonly").objectStore(name).getAll());
  }
  return out;
}

export async function restoreDB(data) {
  const db = await openDB();
  const names = BACKUP_STORES.filter(n => db.objectStoreNames.contains(n));
  const tx = db.transaction(names, "readwrite");
  for (const name of names) {
    const store = tx.objectStore(name);
    store.clear();
    for (const row of data?.[name] || []) store.put(row);
  }
  await done(tx);
}

// ---------------- 官方渠道生成的图片 ----------------
// OpenAI / Google 官方接口直接返回图片数据（没有链接），存在这里，任务里用 "idb:<id>" 引用

export async function putBlob(id, dataUrl) {
  const db = await openDB();
  const tx = db.transaction("blobs", "readwrite");
  tx.objectStore("blobs").put({ id, dataUrl, created: Date.now() });
  await done(tx);
}

export async function getBlob(id) {
  const db = await openDB();
  const row = await reqP(db.transaction("blobs", "readonly").objectStore("blobs").get(id));
  return row?.dataUrl || null;
}

export async function deleteBlobs(ids) {
  if (!ids.length) return;
  const db = await openDB();
  const tx = db.transaction("blobs", "readwrite");
  for (const id of ids) tx.objectStore("blobs").delete(id);
  await done(tx);
}

// "idb:xxx" 换成真正的 data URL；普通链接原样返回
export async function resolveImageUrl(url) {
  if (url && url.startsWith("idb:")) return getBlob(url.slice(4));
  return url;
}
