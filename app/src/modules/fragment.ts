/**
 * Fragment parse/build for download links. No React dependency.
 *
 * Why the URL fragment (#...) for key and nonce? The fragment is never sent to the server — the
 * browser keeps it client-side. So the decryption key and nonce stay in the link without being
 * transmitted to our API or S3. Only the object ID (and size) are sent when requesting a
 * presigned download URL.
 *
 * Format: #id=<uuid>&key=<base64url>&nonce=<base64url>&name=<base64url>
 * RFC 4648 base64url, no padding. Do not log hash or parsed values.
 */

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const KEY_BYTES = 32;
const NONCE_BYTES = 12;

export type ParsedFragment =
  | { ok: true; id: string; key: ArrayBuffer; nonce: ArrayBuffer; name: string }
  | { ok: false };

export type FragmentParams = {
  id: string;
  key: ArrayBuffer;
  nonce: ArrayBuffer;
  name: string;
};

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64EncodeBytes(bytes: Uint8Array): string {
  let result = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    result += BASE64_ALPHABET[a >> 2];
    result += BASE64_ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)];
    result += b !== undefined ? BASE64_ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)] : "=";
    result += c !== undefined ? BASE64_ALPHABET[c & 63] : "=";
  }
  return result;
}

/** Base64url encode ArrayBuffer to string (no padding). RFC 4648. */
export function base64urlEncode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let base64: string;
  if (typeof btoa !== "undefined") {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]!);
    }
    base64 = btoa(binary);
  } else {
    base64 = base64EncodeBytes(bytes);
  }
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Base64url decode string to ArrayBuffer. */
export function base64urlDecode(str: string): ArrayBuffer {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4;
  const padded = pad ? base64 + "=".repeat(4 - pad) : base64;
  const binary = typeof atob !== "undefined" ? atob(padded) : atobPolyfill(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function atobPolyfill(base64: string): string {
  const chars = BASE64_ALPHABET;
  const lookup = new Uint8Array(128);
  for (let i = 0; i < chars.length; i++) {
    lookup[chars.charCodeAt(i)] = i;
  }
  const len = base64.replace(/=+$/, "").length;
  let output = "";
  for (let i = 0; i < len; i += 4) {
    const a = lookup[base64.charCodeAt(i)] ?? 0;
    const b = lookup[base64.charCodeAt(i + 1)] ?? 0;
    const c = lookup[base64.charCodeAt(i + 2)] ?? 0;
    const d = lookup[base64.charCodeAt(i + 3)] ?? 0;
    output += String.fromCharCode((a << 2) | (b >> 4));
    if (i + 2 < len) output += String.fromCharCode(((b & 15) << 4) | (c >> 2));
    if (i + 3 < len) output += String.fromCharCode(((c & 3) << 6) | d);
  }
  return output;
}

function parseQuery(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of s.split("&")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq);
    const value = part.slice(eq + 1);
    if (key && value !== undefined) {
      try {
        out[key] = decodeURIComponent(value);
      } catch {
        out[key] = value;
      }
    }
  }
  return out;
}

/**
 * Parse hash fragment. Returns { ok: true, id, key, nonce, name } or { ok: false }.
 * Do not log hash or parsed values.
 */
export function parse(hash: string): ParsedFragment {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw.trim()) return { ok: false };

  const params = parseQuery(raw);
  const id = params.id;
  const keyStr = params.key;
  const nonceStr = params.nonce;
  const nameStr = params.name;

  if (!id || !keyStr || !nonceStr || !nameStr) return { ok: false };
  if (!UUID_V4_REGEX.test(id)) return { ok: false };

  let keyBuf: ArrayBuffer;
  let nonceBuf: ArrayBuffer;
  let name: string;

  try {
    keyBuf = base64urlDecode(keyStr);
    nonceBuf = base64urlDecode(nonceStr);
    const nameBuf = base64urlDecode(nameStr);
    name = new TextDecoder().decode(nameBuf);
  } catch {
    return { ok: false };
  }

  if (keyBuf.byteLength !== KEY_BYTES || nonceBuf.byteLength !== NONCE_BYTES) {
    return { ok: false };
  }
  if (!name.length) return { ok: false };

  return {
    ok: true,
    id,
    key: keyBuf,
    nonce: nonceBuf,
    name,
  };
}

/**
 * Build fragment string (no leading #) from params.
 * Key, nonce, and name are base64url-encoded.
 */
export function build(params: FragmentParams): string {
  const key = base64urlEncode(params.key);
  const nonce = base64urlEncode(params.nonce);
  const nameBytes = new TextEncoder().encode(params.name);
  const name = base64urlEncode(nameBytes.buffer);
  return `id=${encodeURIComponent(params.id)}&key=${encodeURIComponent(key)}&nonce=${encodeURIComponent(nonce)}&name=${encodeURIComponent(name)}`;
}
