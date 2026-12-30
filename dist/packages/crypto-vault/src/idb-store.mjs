/**
 * Browser IndexedDB atomic key-value store matching the CryptoVault store interface.
 * Zero external dependencies; safe fail-closed behavior if IndexedDB is unavailable.
 */
export class IndexedDBVaultStore {
  #dbName;
  #storeName;

  constructor({ dbName = 'mahfazati_basira_vault_v3', storeName = 'kv' } = {}) {
    this.#dbName = dbName;
    this.#storeName = storeName;
  }

  #open() {
    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('INDEXEDDB_UNAVAILABLE'));
    }
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.#dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.#storeName)) {
          db.createObjectStore(this.#storeName);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('INDEXEDDB_OPEN_FAILED'));
    });
  }

  async get(key) {
    const db = await this.#open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.#storeName, 'readonly');
      const req = tx.objectStore(this.#storeName).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  }

  async set(key, value) {
    const db = await this.#open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.#storeName, 'readwrite');
      tx.objectStore(this.#storeName).put(value, key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error('INDEXEDDB_WRITE_FAILED')); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error('INDEXEDDB_TX_ABORTED')); };
    });
  }

  async delete(key) {
    const db = await this.#open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.#storeName, 'readwrite');
      tx.objectStore(this.#storeName).delete(key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }
}
