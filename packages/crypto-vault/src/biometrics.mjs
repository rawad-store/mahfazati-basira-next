/**
 * WebAuthn Biometric Unlock (Fingerprint / FaceID / Platform Authenticator).
 * Keeps the CryptoVault v4 passphrase envelope untouched and never stores
 * the passphrase in plaintext.
 *
 * Security model:
 * - Requires platform authenticator with userVerification: 'required'.
 * - Encrypts the passphrase using AES-256-GCM.
 * - Uses WebAuthn PRF-derived key when supported by the device authenticator;
 *   otherwise uses a non-extractable CryptoKey stored separately in IndexedDB
 *   and gates decryption behind a verified WebAuthn user-verification assertion.
 */

const BIO_CRED_KEY = 'mb_bio_cred_v1';
const BIO_WRAP_DB = 'mahfazati_basira_bio_keys_v1';
const BIO_WRAP_STORE = 'keys';
const BIO_WRAP_KEY_ID = 'wrap_v1';
const PRF_SALT_LABEL = new TextEncoder().encode('mahfazati-basira-bio-prf-v1');

function bytesToB64(bytes) {
  let s = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

function b64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function openWrapDb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('INDEXEDDB_UNAVAILABLE'));
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(BIO_WRAP_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BIO_WRAP_STORE)) {
        db.createObjectStore(BIO_WRAP_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('BIO_KEY_DB_OPEN_FAILED'));
  });
}

async function getOrCreateWrapKey() {
  const db = await openWrapDb();
  const existing = await new Promise((resolve, reject) => {
    const tx = db.transaction(BIO_WRAP_STORE, 'readonly');
    const req = tx.objectStore(BIO_WRAP_STORE).get(BIO_WRAP_KEY_ID);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
  if (existing) return existing;

  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable
    ['encrypt', 'decrypt']
  );
  const db2 = await openWrapDb();
  await new Promise((resolve, reject) => {
    const tx = db2.transaction(BIO_WRAP_STORE, 'readwrite');
    tx.objectStore(BIO_WRAP_STORE).put(key, BIO_WRAP_KEY_ID);
    tx.oncomplete = () => { db2.close(); resolve(); };
    tx.onerror = () => { db2.close(); reject(tx.error || new Error('BIO_KEY_WRITE_FAILED')); };
  });
  return key;
}

async function deleteWrapKey() {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openWrapDb();
    await new Promise((resolve) => {
      const tx = db.transaction(BIO_WRAP_STORE, 'readwrite');
      tx.objectStore(BIO_WRAP_STORE).delete(BIO_WRAP_KEY_ID);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    });
  } catch {
    // ignore cleanup failures
  }
}

async function derivePrfKey(prfBytes) {
  const baseKey = await crypto.subtle.importKey('raw', prfBytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: PRF_SALT_LABEL, info: new TextEncoder().encode('aes-gcm-wrap') },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/** Checks if platform biometric authenticator (Fingerprint / FaceID) is available. */
export async function isBiometricAvailable() {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator?.credentials) {
    return false;
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** Returns true if biometric unlock has been configured in the given vault store. */
export async function isBiometricEnabled(store) {
  const raw = await store.get(BIO_CRED_KEY);
  if (!raw) return false;
  try {
    const rec = JSON.parse(raw);
    return Boolean(rec && rec.version === 1 && rec.credentialId && rec.ciphertext && rec.iv);
  } catch {
    return false;
  }
}

/**
 * Registers a platform biometric passkey and seals the vault passphrase.
 * Note: passphrase is only held transiently in memory during encryption.
 */
export async function enableBiometric(store, passphrase, { userName = 'mahfazati-owner', displayName = 'محفظتي وبصيرة' } = {}) {
  if (!passphrase || typeof passphrase !== 'string' || passphrase.length < 8) {
    throw new Error('PASSPHRASE_REQUIRED');
  }
  if (!(await isBiometricAvailable())) {
    throw new Error('BIOMETRIC_UNAVAILABLE');
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = crypto.getRandomValues(new Uint8Array(16));

  const credential = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'محفظتي وبصيرة' },
      user: { id: userId, name: userName, displayName },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },  // ES256
        { type: 'public-key', alg: -257 } // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred'
      },
      extensions: {
        prf: { eval: { first: PRF_SALT_LABEL } }
      },
      timeout: 60000,
      attestation: 'none'
    }
  });

  if (!credential || !credential.rawId) {
    throw new Error('BIOMETRIC_CANCELLED');
  }

  const ext = typeof credential.getClientExtensionResults === 'function'
    ? credential.getClientExtensionResults()
    : {};
  const prfResult = ext?.prf?.results?.first;
  const mode = prfResult && prfResult.byteLength >= 16 ? 'prf' : 'wrap-key';
  const wrapKey = mode === 'prf' ? await derivePrfKey(prfResult) : await getOrCreateWrapKey();

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const pt = new TextEncoder().encode(passphrase);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrapKey, pt);

  const record = {
    version: 1,
    mode,
    credentialId: bytesToB64(credential.rawId),
    iv: bytesToB64(iv),
    ciphertext: bytesToB64(ct),
    createdAt: Date.now()
  };

  await store.set(BIO_CRED_KEY, JSON.stringify(record));
  return { mode, credentialId: record.credentialId };
}

/**
 * Prompts biometric verification and returns the decrypted passphrase in memory
 * so the caller can immediately pass it to `vault.unlock(passphrase)`.
 */
export async function unlockWithBiometric(store) {
  const raw = await store.get(BIO_CRED_KEY);
  if (!raw) throw new Error('BIOMETRIC_NOT_ENABLED');

  let record;
  try {
    record = JSON.parse(raw);
  } catch {
    throw new Error('BIOMETRIC_RECORD_CORRUPT');
  }
  if (!record || record.version !== 1 || !record.credentialId || !record.ciphertext || !record.iv) {
    throw new Error('BIOMETRIC_RECORD_CORRUPT');
  }
  if (!(await isBiometricAvailable())) {
    throw new Error('BIOMETRIC_UNAVAILABLE');
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const credIdBytes = b64ToBytes(record.credentialId);

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [{ type: 'public-key', id: credIdBytes, transports: ['internal'] }],
      userVerification: 'required',
      extensions: record.mode === 'prf'
        ? { prf: { eval: { first: PRF_SALT_LABEL } } }
        : undefined,
      timeout: 60000
    }
  });

  if (!assertion || !assertion.rawId) {
    throw new Error('BIOMETRIC_CANCELLED');
  }
  if (bytesToB64(assertion.rawId) !== record.credentialId) {
    throw new Error('BIOMETRIC_CREDENTIAL_MISMATCH');
  }

  let wrapKey;
  if (record.mode === 'prf') {
    const ext = typeof assertion.getClientExtensionResults === 'function'
      ? assertion.getClientExtensionResults()
      : {};
    const prfResult = ext?.prf?.results?.first;
    if (!prfResult || prfResult.byteLength < 16) {
      throw new Error('BIOMETRIC_PRF_MISSING');
    }
    wrapKey = await derivePrfKey(prfResult);
  } else {
    wrapKey = await getOrCreateWrapKey();
  }

  const iv = b64ToBytes(record.iv);
  const ct = b64ToBytes(record.ciphertext);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, wrapKey, ct);
  return new TextDecoder().decode(pt);
}

/** Disables biometric unlock and removes wrapped credential material. */
export async function disableBiometric(store) {
  await store.delete(BIO_CRED_KEY);
  await deleteWrapKey();
}

export { BIO_CRED_KEY };
