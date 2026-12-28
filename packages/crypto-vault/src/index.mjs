import { encryptEnvelope, decryptEnvelope, safeJsonParse, sha256Hex } from './crypto.mjs';

export { IndexedDBVaultStore } from './idb-store.mjs';
export {
  encryptEnvelope,
  decryptEnvelope,
  safeJsonParse,
  sha256Hex,
  clampIterations,
  MAX_PAYLOAD_BYTES,
  DEFAULT_PBKDF2_ITERATIONS
} from './crypto.mjs';

/**
 * In-memory atomic adapter (mirroring the IndexedDB/Dexie transaction contract for Phase 1 tests).
 */
export class MemoryVaultStore {
  #store = new Map();
  async get(key) { return this.#store.get(key) ?? null; }
  async set(key, value) { this.#store.set(key, value); }
  async delete(key) { this.#store.delete(key); }
  async snapshot() { return Object.fromEntries(this.#store.entries()); }
}

/**
 * Fail-closed vault state machine (prevents bypassing lock if stored lock record is corrupted).
 */
export class CryptoVault {
  #store;
  #vaultKey = 'mb_vault_envelope_v3';
  #unlockedData = null;
  #lockCorrupted = false;

  constructor(store = new MemoryVaultStore()) {
    this.#store = store;
  }

  get isUnlocked() { return this.#unlockedData !== null; }
  get isCorrupted() { return this.#lockCorrupted; }

  async hasVault() {
    const raw = await this.#store.get(this.#vaultKey);
    return raw !== null;
  }

  async lock() {
    this.#unlockedData = null;
  }

  async saveEncrypted(data, passphrase, options = {}) {
    const envelope = await encryptEnvelope(data, passphrase, options);
    await this.#store.set(this.#vaultKey, JSON.stringify(envelope));
    this.#lockCorrupted = false;
    this.#unlockedData = structuredClone(data);
    return envelope;
  }

  async unlock(passphrase) {
    const raw = await this.#store.get(this.#vaultKey);
    if (!raw) throw new Error('VAULT_NOT_INITIALIZED');
    let envelope;
    try {
      envelope = safeJsonParse(raw);
      if (!envelope || envelope.format !== 'mb-encrypted-vault' || !envelope.ciphertext) {
        throw new Error('CORRUPT_LOCK');
      }
    } catch {
      this.#lockCorrupted = true;
      this.#unlockedData = null;
      throw new Error('VAULT_CORRUPTED_FAIL_CLOSED');
    }
    const data = await decryptEnvelope(envelope, passphrase);
    this.#lockCorrupted = false;
    this.#unlockedData = data;
    return structuredClone(data);
  }

  readUnlocked() {
    if (this.#lockCorrupted) throw new Error('VAULT_CORRUPTED_FAIL_CLOSED');
    if (this.#unlockedData === null) throw new Error('VAULT_LOCKED');
    return structuredClone(this.#unlockedData);
  }

  async changePassphrase(currentPassphrase, newPassphrase, options = {}) {
    const data = await this.unlock(currentPassphrase);
    return this.saveEncrypted(data, newPassphrase, options);
  }

  async exportEncryptedEnvelopeString() {
    const raw = await this.#store.get(this.#vaultKey);
    if (!raw) throw new Error('VAULT_NOT_INITIALIZED');
    return raw;
  }
}
