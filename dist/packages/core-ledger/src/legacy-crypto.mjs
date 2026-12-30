/**
 * النسخ المشفّرة القديمة (v296 وما قبلها) — الغلاف:
 * { mahfazati_enc: 1, alg: 'AES-GCM-256', kdf: 'PBKDF2-SHA256', it, salt, iv, ct }
 * المفتاح: PBKDF2-SHA256 بكلمة السر والملح، والتشفير AES-GCM مع AAD ثابت.
 * النص الواضح: JSON للمحفظة كما كانت تُصدَّر من التطبيق القديم.
 */

const AAD_TEXT = 'mahfazati-backup-v1';
const MIN_ITER = 100000;
const MAX_ITER = 5000000;

const enc = new TextEncoder();
const dec = new TextDecoder();

function toBytes(b64) {
  const bin = atob(String(b64));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toBase64(bytes) {
  let s = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 8192) s += String.fromCharCode.apply(null, arr.subarray(i, i + 8192));
  return btoa(s);
}

/** أرقام عربية/فارسية في كلمة السر تُطبَّع كما كان يفعل التطبيق القديم. */
export function normalizeLegacyPassphrase(pw) {
  return String(pw)
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 1776));
}

export function isLegacyEncrypted(obj) {
  return !!obj && typeof obj === 'object' && obj.mahfazati_enc === 1
    && typeof obj.salt === 'string' && typeof obj.iv === 'string' && typeof obj.ct === 'string';
}

async function deriveKey(passphrase, salt, iterations) {
  const subtle = globalThis.crypto.subtle;
  const base = await subtle.importKey('raw', enc.encode(normalizeLegacyPassphrase(passphrase)), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
}

/** يفك غلافًا قديمًا ويعيد الكائن المفكوك. يرفض الغلاف المشوّه برسالة واضحة. */
export async function decryptLegacyBackup(envelope, passphrase) {
  if (!isLegacyEncrypted(envelope)) throw new Error('NOT_LEGACY_ENVELOPE');
  const iterations = Number(envelope.it);
  if (!Number.isFinite(iterations) || iterations < MIN_ITER || iterations > MAX_ITER) {
    throw new Error('BAD_ITERATIONS');
  }
  if (typeof passphrase !== 'string' || !passphrase) throw new Error('PASSPHRASE_REQUIRED');
  let plain;
  try {
    const key = await deriveKey(passphrase, toBytes(envelope.salt), iterations);
    const buf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toBytes(envelope.iv), additionalData: enc.encode(AAD_TEXT) },
      key,
      toBytes(envelope.ct)
    );
    plain = dec.decode(buf);
  } catch {
    throw new Error('DECRYPT_FAILED');
  }
  try {
    return JSON.parse(plain, (k, v) => (['__proto__', 'constructor', 'prototype'].includes(k) ? undefined : v));
  } catch {
    throw new Error('DECRYPTED_NOT_JSON');
  }
}

/** يُستخدم في الاختبارات فقط: يبني غلافًا قديمًا صالحًا من كائن. */
export async function encryptLegacyForTest(payloadObject, passphrase, { iterations = MIN_ITER } = {}) {
  const subtle = globalThis.crypto.subtle;
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const base = await subtle.importKey('raw', enc.encode(normalizeLegacyPassphrase(passphrase)), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(AAD_TEXT) }, key, enc.encode(JSON.stringify(payloadObject)));
  return { mahfazati_enc: 1, alg: 'AES-GCM-256', kdf: 'PBKDF2-SHA256', it: iterations, salt: toBase64(salt), iv: toBase64(iv), ct: toBase64(ct) };
}
