import { decryptEnvelope, safeJsonParse, createSession, openSession, openSessionWithKey, recoverSession, resealData } from './crypto.mjs';
import { DEFAULT_SESSION_TTL_MS } from './session-cache.mjs';
export { IndexedDBSessionCache, MemorySessionCache, DEFAULT_SESSION_TTL_MS } from './session-cache.mjs';
export { createAutoLock } from './auto-lock.mjs';
export { LockoutGuard, delayForFailures, formatWait, LOCKOUT_DEFAULTS } from './lockout.mjs';
export { createTabSync } from './tab-sync.mjs';
export { isBiometricAvailable, isBiometricEnabled, enableBiometric, unlockWithBiometric, disableBiometric, BIO_CRED_KEY } from './biometrics.mjs';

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
  #sessionCache;
  #sessionTtlMs;
  #vaultKey = 'mb_vault_envelope_v3';
  #unlockedData = null;
  #session = null;
  #lockCorrupted = false;

  constructor(store = new MemoryVaultStore(), opts = {}) {
    this.#store = store;
    this.#sessionCache = opts.sessionCache || null;
    this.#sessionTtlMs = Number.isFinite(opts.sessionTtlMs) && opts.sessionTtlMs > 0 ? opts.sessionTtlMs : DEFAULT_SESSION_TTL_MS;
  }

  get isUnlocked() { return this.#unlockedData !== null; }
  get isCorrupted() { return this.#lockCorrupted; }

  async hasVault() {
    const raw = await this.#store.get(this.#vaultKey);
    return raw !== null;
  }

  async lock() {
    this.#unlockedData = null;
    this.#session = null;
    if (this.#sessionCache) { try { await this.#sessionCache.clear(); } catch {} }
  }

  #remember(session, data) {
    this.#session = { envelope: session.envelope, key: session.key };
    this.#lockCorrupted = false;
    this.#unlockedData = structuredClone(data);
    if (this.#sessionCache && session.envelope?.schemaVersion === 4 && session.envelope.wrappedKey && session.key) {
      Promise.resolve(this.#sessionCache.set({
        wrappedKey: session.envelope.wrappedKey,
        key: session.key,
        expiresAt: Date.now() + this.#sessionTtlMs
      })).catch(() => {});
    }
  }

  /** يحاول استعادة جلسة مفتوحة بعد التحديث أو التنقل بين الصفحات دون كلمة مرور. */
  async tryRestoreSession() {
    if (!this.#sessionCache) return null;
    try {
      const cached = await this.#sessionCache.get();
      if (!cached || !cached.key || !cached.wrappedKey) return null;
      if (!Number.isFinite(cached.expiresAt) || cached.expiresAt <= Date.now()) {
        await this.#sessionCache.clear();
        return null;
      }
      const envelope = await this.#readEnvelope();
      if (envelope.schemaVersion !== 4 || envelope.wrappedKey !== cached.wrappedKey) {
        await this.#sessionCache.clear();
        return null;
      }
      const session = await openSessionWithKey(envelope, cached.key);
      this.#remember(session, session.data);
      return { data: structuredClone(session.data) };
    } catch {
      try { await this.#sessionCache.clear(); } catch {}
      return null;
    }
  }

  async #readEnvelope() {
    const raw = await this.#store.get(this.#vaultKey);
    if (!raw) throw new Error('VAULT_NOT_INITIALIZED');
    try {
      const envelope = safeJsonParse(raw);
      if (!envelope || envelope.format !== 'mb-encrypted-vault' || !envelope.ciphertext) {
        throw new Error('CORRUPT_LOCK');
      }
      return envelope;
    } catch {
      this.#lockCorrupted = true;
      await this.lock();
      throw new Error('VAULT_CORRUPTED_FAIL_CLOSED');
    }
  }

  /** خزنة جديدة (تحل محل السابقة). تُعيد مفتاح الاسترداد لعرضه مرة واحدة. */
  async create(data, passphrase, options = {}) {
    const session = await createSession(data, passphrase, options);
    await this.#store.set(this.#vaultKey, JSON.stringify(session.envelope));
    this.#remember(session, data);
    return session.recoveryKey;
  }

  async saveEncrypted(data, passphrase, options = {}) {
    await this.create(data, passphrase, options);
    return structuredClone(this.#session.envelope);
  }

  /** حفظ تعديل أثناء فتح الخزنة، دون طلب كلمة المرور. */
  async save(data) {
    const session = this.#session;
    if (!session) throw new Error('VAULT_LOCKED');
    const stored = await this.#readEnvelope();
    if (stored.wrappedKey !== session.envelope.wrappedKey) throw new Error('VAULT_CHANGED_ELSEWHERE');
    const envelope = await resealData(session.envelope, session.key, data);
    if (this.#session !== session) throw new Error('VAULT_LOCKED');
    await this.#store.set(this.#vaultKey, JSON.stringify(envelope));
    this.#remember({ envelope, key: session.key }, data);
  }

  /** الخزنة القديمة (v3) تُفتح ثم تُرقّى؛ يُعاد مفتاح استرداد جديد في هذه الحالة فقط. */
  async unlockAndUpgrade(passphrase, options = {}) {
    const envelope = await this.#readEnvelope();
    if (envelope.schemaVersion !== 4) {
      const data = await decryptEnvelope(envelope, passphrase);
      const recoveryKey = await this.create(data, passphrase, { iterations: envelope.iter, ...options });
      return { data: structuredClone(data), recoveryKey };
    }
    const session = await openSession(envelope, passphrase);
    this.#remember(session, session.data);
    return { data: structuredClone(session.data), recoveryKey: null };
  }

  /** قراءة فقط: لا تغيّر صيغة الخزنة. */
  async unlock(passphrase) {
    const envelope = await this.#readEnvelope();
    if (envelope.schemaVersion !== 4) {
      const data = await decryptEnvelope(envelope, passphrase);
      this.#session = null;
      this.#lockCorrupted = false;
      this.#unlockedData = data;
      return structuredClone(data);
    }
    return (await this.unlockAndUpgrade(passphrase)).data;
  }

  async recover(recoveryKey, newPassphrase) {
    const session = await recoverSession(await this.#readEnvelope(), recoveryKey, newPassphrase);
    await this.#store.set(this.#vaultKey, JSON.stringify(session.envelope));
    this.#remember(session, session.data);
    return structuredClone(session.data);
  }

  /** استعادة نسخة مشفّرة: لا تُحفظ إلا بعد نجاح فكها. */
  async restore(raw, passphrase) {
    const data = await decryptEnvelope(safeJsonParse(raw), passphrase);
    await this.#store.set(this.#vaultKey, raw);
    await this.lock();
    return data;
  }

  /** يجدّد مهلة الجلسة المفتوحة عند تفاعل المستخدم النشط دون إعادة فك التشفير. */
  async touchSession() {
    if (!this.#sessionCache || !this.#session || !this.#session.envelope?.wrappedKey || !this.#session.key) return false;
    try {
      await this.#sessionCache.set({
        wrappedKey: this.#session.envelope.wrappedKey,
        key: this.#session.key,
        expiresAt: Date.now() + this.#sessionTtlMs
      });
      return true;
    } catch {
      return false;
    }
  }

  readUnlocked() {
    if (this.#lockCorrupted) throw new Error('VAULT_CORRUPTED_FAIL_CLOSED');
    if (this.#unlockedData === null) throw new Error('VAULT_LOCKED');
    return structuredClone(this.#unlockedData);
  }

  /** يصدر مفتاح استرداد جديدًا ويبطل القديم. */
  async changePassphrase(currentPassphrase, newPassphrase, options = {}) {
    const data = await this.unlock(currentPassphrase);
    return this.create(data, newPassphrase, options);
  }

  async exportEncryptedEnvelopeString() {
    const raw = await this.#store.get(this.#vaultKey);
    if (!raw) throw new Error('VAULT_NOT_INITIALIZED');
    return raw;
  }
}
