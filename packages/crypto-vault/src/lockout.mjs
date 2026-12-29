/**
 * قفل محاولات كلمة السر: عدّاد محفوظ في نفس مخزن الخزنة، ومهلة تصاعدية بعد
 * عدد من المحاولات الخاطئة. لا يقفل الحساب نهائيًا، والمهلة تُقصّ عند حد أقصى.
 *
 * نفس سلوك التطبيق الحالي (v565): 5 محاولات حرة، ثم 30 ثانية ×2 لكل محاولة،
 * بحد أقصى 15 دقيقة — حتى لا يختلف ما يتعلمه المستخدم بين الجيلين.
 */

export const LOCKOUT_DEFAULTS = Object.freeze({
  key: 'mb_lockout_v1',
  freeAttempts: 5,
  baseDelayMs: 30_000,
  maxDelayMs: 15 * 60_000
});

function emptyState() {
  return { failures: 0, until: 0 };
}

export function delayForFailures(failures, { freeAttempts = LOCKOUT_DEFAULTS.freeAttempts, baseDelayMs = LOCKOUT_DEFAULTS.baseDelayMs, maxDelayMs = LOCKOUT_DEFAULTS.maxDelayMs } = {}) {
  const n = Number(failures) || 0;
  if (n <= freeAttempts) return 0;
  const step = n - freeAttempts - 1;
  const raw = baseDelayMs * Math.pow(2, step);
  return Math.min(maxDelayMs, raw);
}

export class LockoutGuard {
  #store;
  #key;
  #opts;
  #state = emptyState();
  #loaded = false;

  constructor(store, options = {}) {
    this.#store = store;
    this.#opts = { ...LOCKOUT_DEFAULTS, ...options };
    this.#key = this.#opts.key;
  }

  async #load() {
    if (this.#loaded) return;
    this.#loaded = true;
    try {
      const raw = await this.#store.get(this.#key);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.#state = { failures: Math.max(0, Number(parsed?.failures) || 0), until: Math.max(0, Number(parsed?.until) || 0) };
      }
    } catch {
      // سجل تالف: نبدأ من الصفر بدل ما نقفل المستخدم خارج تطبيقه
      this.#state = emptyState();
    }
  }

  async #persist() {
    try {
      await this.#store.set(this.#key, JSON.stringify(this.#state));
    } catch {
      // فشل الكتابة لا يجب أن يمنع المحاولة؛ الأسوأ أن يفقد العدّاد فقط
    }
  }

  /** الحالة الحالية: هل المحاولة مسموحة الآن؟ وكم بقي من المهلة؟ */
  async status(now = Date.now()) {
    await this.#load();
    const waitMs = Math.max(0, this.#state.until - now);
    return { blocked: waitMs > 0, waitMs, failures: this.#state.failures, until: this.#state.until };
  }

  /** تُسجّل محاولة خاطئة وتُرجع الحالة بعدها. */
  async registerFailure(now = Date.now()) {
    await this.#load();
    this.#state.failures += 1;
    const delay = delayForFailures(this.#state.failures, this.#opts);
    if (delay > 0) this.#state.until = now + delay;
    await this.#persist();
    return this.status(now);
  }

  /** محاولة ناجحة: تصفير العدّاد والمهلة. */
  async registerSuccess() {
    await this.#load();
    this.#state = emptyState();
    await this.#persist();
    return this.status();
  }
}

export function formatWait(ms) {
  const total = Math.max(0, Math.ceil(Number(ms) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m <= 0) return `${s} ثانية`;
  if (s === 0) return `${m} دقيقة`;
  return `${m} دقيقة و${s} ثانية`;
}
