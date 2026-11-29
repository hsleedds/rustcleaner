// 러스트 클리너 — 기기 안 저장소 (IndexedDB). 서버로 아무것도 보내지 않음.
const DB = 'rustcleaner', VER = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('logs')) db.createObjectStore('logs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'k' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
function tx(store, mode, fn) {
  return open().then(db => new Promise((res, rej) => {
    const t = db.transaction(store, mode), s = t.objectStore(store);
    let out; Promise.resolve(fn(s, v => (out = v))).catch(rej);
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
export function today() {
  const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// 영상
export async function putVideo(rec) {
  if (!rec.id) rec.id = newId();
  if (!rec.createdAt) rec.createdAt = Date.now();
  rec.updatedAt = Date.now();
  await tx('videos', 'readwrite', s => s.put(rec)); return rec;
}
export function getVideo(id) { return tx('videos', 'readonly', (s, set) => req(s.get(id)).then(set)); }
export async function listVideos() {
  const all = await tx('videos', 'readonly', (s, set) => req(s.getAll()).then(set));
  return (all || []).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt);
}
export async function deleteVideo(id) { await tx('videos', 'readwrite', s => s.delete(id)); revoke(id); }
export async function updateVideo(id, patch) {
  const v = await getVideo(id); if (!v) return null; Object.assign(v, patch); return putVideo(v);
}
const urls = new Map();
export function urlFor(rec) {
  if (!urls.has(rec.id)) urls.set(rec.id, URL.createObjectURL(rec.blob));
  return urls.get(rec.id);
}
function revoke(id) { const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } }

// 일지
export async function putLog(rec) {
  if (!rec.id) rec.id = newId(); if (!rec.date) rec.date = today();
  rec.updatedAt = Date.now(); await tx('logs', 'readwrite', s => s.put(rec)); return rec;
}
export async function listLogs() {
  const all = await tx('logs', 'readonly', (s, set) => req(s.getAll()).then(set));
  return (all || []).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0));
}
export function deleteLog(id) { return tx('logs', 'readwrite', s => s.delete(id)); }

// 키값
export async function getKV(k, def = null) {
  const r = await tx('kv', 'readonly', (s, set) => req(s.get(k)).then(set));
  return r ? r.v : def;
}
export function setKV(k, v) { return tx('kv', 'readwrite', s => s.put({ k, v })); }

export async function askPersist() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch (e) {}
  return false;
}
export async function usage() { try { return await navigator.storage.estimate(); } catch (e) { return null; } }
