/**
 * AES-GCM encrypt/decrypt and key/nonce generation. No React dependency.
 *
 * Why AES-GCM? It gives both encryption and authenticity (the "tag" detects tampering). The key
 * and nonce are generated per file and live only in the URL fragment of the download link — they
 * are never sent to the server, so the server cannot decrypt the file. End-to-end encryption
 * happens entirely in the browser.
 *
 * Key and nonce must never be logged; callers must not log them.
 * Matches spa-design.md §4: 256-bit key, 96-bit nonce, ciphertext+tag as single blob.
 */

const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const AES_GCM_TAG_LENGTH = 128;

const ALGORITHM = "AES-GCM" as const;

/**
 * Generate a 256-bit (32-byte) key using the Web Crypto API.
 * Return value must not be logged.
 */
export function generateKey(): ArrayBuffer {
  const bytes = new Uint8Array(KEY_BYTES);
  crypto.getRandomValues(bytes);
  return bytes.buffer;
}

/**
 * Generate a 96-bit (12-byte) nonce. Unique per file; must never be reused with the same key.
 * Return value must not be logged.
 */
export function generateNonce(): ArrayBuffer {
  const bytes = new Uint8Array(NONCE_BYTES);
  crypto.getRandomValues(bytes);
  return bytes.buffer;
}

/** Generate a UUID v4 for use as object id (e.g. storage key). */
export function generateObjectId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Import a raw key for AES-GCM encryption/decryption.
 */
async function importKey(keyBuffer: ArrayBuffer): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    keyBuffer,
    { name: ALGORITHM, length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Encrypt plaintext with AES-GCM (256-bit key, 96-bit nonce, 128-bit tag).
 * Returns ciphertext concatenated with the authentication tag (single blob).
 * Key and nonce must not be logged.
 */
export async function encrypt(
  plaintext: ArrayBuffer,
  key: ArrayBuffer,
  nonce: ArrayBuffer
): Promise<ArrayBuffer> {
  const cryptoKey = await importKey(key);
  return crypto.subtle.encrypt(
    {
      name: ALGORITHM,
      iv: nonce,
      tagLength: AES_GCM_TAG_LENGTH,
    },
    cryptoKey,
    plaintext
  );
}

/**
 * Decrypt ciphertext (ciphertext + tag blob) with AES-GCM.
 * Returns plaintext.
 *
 * All failure modes (wrong key, tampered data, wrong nonce, invalid key material,
 * truncated ciphertext, etc.) are intentionally normalized to a single thrown
 * message ("Decryption failed"). Callers must not expose the thrown error details
 * to the user. This avoids leaking decryption-failure information that could aid
 * attacks (e.g. padding oracles or distinguishing error types).
 * Key and nonce must not be logged.
 */
export async function decrypt(
  ciphertext: ArrayBuffer,
  key: ArrayBuffer,
  nonce: ArrayBuffer
): Promise<ArrayBuffer> {
  const cryptoKey = await importKey(key);
  try {
    return await crypto.subtle.decrypt(
      {
        name: ALGORITHM,
        iv: nonce,
        tagLength: AES_GCM_TAG_LENGTH,
      },
      cryptoKey,
      ciphertext
    );
  } catch {
    throw new Error("Decryption failed");
  }
}
