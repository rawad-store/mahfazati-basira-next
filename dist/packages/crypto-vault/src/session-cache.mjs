// حفظ مؤقت لمفتاح الجلسة غير القابل للتصدير (extractable: false) داخل IndexedDB
// لا تُحفَظ كلمة المرور إطلاقًا، ويُمسح تلقائيًا عند انتهاء المهلة أو الضغط على «قفل».
export const DEFAULT_SESSION_TTL_MS = 15 * 60_000; // 15 دقيقة متجددة

const DB_NAME = 'mb_session_cache_v1';
const STORE_NAME = 'sessions';
const KEY_ID = 'active_v4';

export class MemorySessionCache {
  #entry = null;
  async get() { return this.#entry; }
  async set(entry) { this.#entry = entry; }
  async clear() { this.#entry = null; }
}

export class IndexedDBSessionCache {
  #open() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('IDB_UNAVAILABLE'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IDB_OPEN_FAILED'));
    });
  }

  async get() {
    let db = null;
    try {
      db = await this.#open();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(KEY_ID);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    } finally {
      if (db) try { db.close(); } catch {}
    }
  }

  async set(entry) {
    let db = null;
    try {
      db = await this.#open();
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(entry, KEY_ID);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch { /* degrade silently if storage blocked */ }
    finally {
      if (db) try { db.close(); } catch {}
    }
  }

  async clear() {
    let db = null;
    try {
      db = await this.#open();
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(KEY_ID);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch { /* ignore */ }
    finally {
      if (db) try { db.close(); } catch {}
    }
  }
}
