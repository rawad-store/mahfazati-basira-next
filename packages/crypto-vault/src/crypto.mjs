// Pure Web Crypto helpers (works in modern browsers & Node.js 18+)
const webCrypto = globalThis.crypto?.subtle ? globalThis.crypto : (await import('node:crypto')).webcrypto;
const subtle = webCrypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const MAX_PAYLOAD_BYTES = 10 * 1024 * 1024; // 10 MB safety cap (matches v296)
export const MIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_PBKDF2_ITERATIONS = 5_000_000;
export const DEFAULT_PBKDF2_ITERATIONS = 600_000; // OWASP recommendation for PBKDF2-HMAC-SHA256

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function safeJsonParse(raw) {
  if (typeof raw !== 'string') {
    throw new TypeError('INVALID_JSON_INPUT');
  }
  const cleaned = raw.replace(/^\uFEFF/, '').trim();
  if (cleaned.length > MAX_PAYLOAD_BYTES) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  return JSON.parse(cleaned, (key, value) => (FORBIDDEN_KEYS.has(key) ? undefined : value));
}

export function clampIterations(iter) {
  const n = Number(iter);
  if (!Number.isFinite(n)) return DEFAULT_PBKDF2_ITERATIONS;
  const rounded = Math.round(n);
  if (rounded < MIN_PBKDF2_ITERATIONS || rounded > MAX_PBKDF2_ITERATIONS) {
    return DEFAULT_PBKDF2_ITERATIONS;
  }
  return rounded;
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function base64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function sha256Hex(text) {
  const buf = await subtle.digest('SHA-256', enc.encode(String(text)));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function deriveAesKey(passphrase, saltBytes, iterations = DEFAULT_PBKDF2_ITERATIONS) {
  if (typeof passphrase !== 'string' || passphrase.length < 8) {
    throw new Error('PASSPHRASE_TOO_SHORT');
  }
  const safeIter = clampIterations(iterations);
  const baseKey = await subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: safeIter, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptEnvelope(payloadObject, passphrase, options = {}) {
  const iterations = clampIterations(options.iterations ?? DEFAULT_PBKDF2_ITERATIONS);
  const salt = webCrypto.getRandomValues(new Uint8Array(16));
  const iv = webCrypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, iterations);

  const plaintext = JSON.stringify(payloadObject);
  const digest = await sha256Hex(plaintext);
  const aad = enc.encode('mb-vault-v3');

  const cipherBuf = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
    key,
    enc.encode(plaintext)
  );

  return {
    format: 'mb-encrypted-vault',
    schemaVersion: 3,
    kdf: 'PBKDF2-SHA256',
    iter: iterations,
    cipher: 'AES-256-GCM',
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    sha256: digest,
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    createdAt: new Date().toISOString()
  };
}

export async function decryptEnvelope(envelope, passphrase) {
  if (!envelope || typeof envelope !== 'object') {
    throw new Error('INVALID_ENVELOPE');
  }
  if (envelope.format !== 'mb-encrypted-vault' || envelope.cipher !== 'AES-256-GCM') {
    throw new Error('UNSUPPORTED_ENVELOPE_FORMAT');
  }
  if (!envelope.salt || !envelope.iv || !envelope.ciphertext || !envelope.sha256) {
    throw new Error('ENVELOPE_MISSING_FIELDS');
  }

  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  if (salt.length < 16) throw new Error('ENVELOPE_INVALID_SALT');
  if (iv.length !== 12) throw new Error('ENVELOPE_INVALID_IV');
  if (ciphertext.length < 16) throw new Error('ENVELOPE_INVALID_CIPHERTEXT');
  const key = await deriveAesKey(passphrase, salt, envelope.iter);
  const aad = enc.encode('mb-vault-v3');

  let plainBuf;
  try {
    plainBuf = await subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
      key,
      ciphertext
    );
  } catch {
    throw new Error('DECRYPTION_FAILED');
  }

  const plaintext = dec.decode(plainBuf);
  const actualDigest = await sha256Hex(plaintext);
  if (actualDigest !== envelope.sha256) {
    throw new Error('INTEGRITY_MISMATCH');
  }
  return safeJsonParse(plaintext);
}
