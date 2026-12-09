// IndexedDB storage for OTA hot-update bundles + CSS font path rewriter

const DB_NAME = 'wenya_ota_db';
const STORE_NAME = 'bundles';
const ACTIVE_KEY = 'active';

export function rewriteOtaCssPaths(cssText) {
  return String(cssText || '').replace(/url\((['"]?)\.\.\/assets\/fonts\//g, 'url($1assets/fonts/');
}

function openDb(idb = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!idb) {
      reject(Error('IndexedDB không khả dụng.'));
      return;
    }
    const req = idb.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || Error('Không mở được IndexedDB.'));
  });
}

export async function saveOtaBundle(bundle, idb = globalThis.indexedDB) {
  const db = await openDb(idb);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(bundle, ACTIVE_KEY);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error || Error('Lỗi lưu gói OTA.')); };
  });
}

export async function loadOtaBundle(idb = globalThis.indexedDB) {
  const db = await openDb(idb);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
    req.onsuccess = () => { db.close(); resolve(req.result || null); };
    req.onerror = () => { db.close(); reject(req.error || Error('Lỗi đọc gói OTA.')); };
  });
}

export async function clearOtaBundle(idb = globalThis.indexedDB) {
  const db = await openDb(idb);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(ACTIVE_KEY);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error || Error('Lỗi xóa gói OTA.')); };
  });
}
