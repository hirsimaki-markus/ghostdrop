/**
 * Storage adapter for ciphertext: save by object id, get by object id.
 *
 * Two modes (no config file — we only check the VITE_API_BASE env var set at build/run time):
 *
 * 1. Local (make local): VITE_API_BASE is unset. Ciphertext is stored in the browser (localStorage).
 *    Good for trying the app without deploying to AWS. Use small test files.
 *
 * 2. Remote (make publish): VITE_API_BASE points at our API Gateway. Save flow: we POST to
 *    /upload-url with objectId and size; the backend (Lambda) returns a "presigned POST" URL and
 *    form fields. We then POST the ciphertext directly to S3 using that URL — S3 accepts it
 *    without our API seeing the file. Get flow: we POST to /download-url with objectId (and size);
 *    the backend returns a "presigned GET" URL; we GET the ciphertext from S3. Presigned URLs
 *    are temporary, signed links that grant one-time access to S3 without exposing credentials.
 *
 * No key, nonce, or fragment are ever stored or logged; only object ID and ciphertext.
 */

const STORAGE_PREFIX = "ghostdrop:";

const apiBase = import.meta.env.VITE_API_BASE as string | undefined;
const useRemote = typeof apiBase === "string" && apiBase.trim() !== "";

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function storageKey(objectId: string): string {
  return STORAGE_PREFIX + objectId;
}

// --- Local adapter ---

function localSave(objectId: string, blob: ArrayBuffer): void {
  localStorage.setItem(storageKey(objectId), bufferToBase64(blob));
}

function localGet(objectId: string): Promise<ArrayBuffer | null> {
  const value = localStorage.getItem(storageKey(objectId));
  if (value === null) return Promise.resolve(null);
  try {
    return Promise.resolve(base64ToBuffer(value));
  } catch {
    return Promise.resolve(null);
  }
}

// --- Remote adapter (API + presigned URLs) ---
// Our API (API Gateway) exposes /upload-url and /download-url. Those routes call Lambdas that
// generate short-lived "presigned" URLs for S3: the browser then talks to S3 directly with that
// URL, so the file never passes through our API. S3 enforces size and path via the signed policy.

const UPLOAD_FILE_FIELD = "file";

async function remoteSave(objectId: string, blob: ArrayBuffer): Promise<void> {
  const base = apiBase!.replace(/\/$/, "");
  // Step 1: Ask our API for a presigned POST URL (and form fields S3 expects).
  const res = await fetch(`${base}/upload-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ size: blob.byteLength, objectId }),
  });
  if (!res.ok) throw new Error("Upload failed");
  const data = (await res.json()) as {
    postUrl?: string;
    formFields?: Record<string, string>;
    expiresIn?: number;
  };
  const postUrl = data.postUrl;
  const formFields = data.formFields;
  if (!postUrl || !formFields || typeof formFields !== "object")
    throw new Error("Upload failed");

  // Step 2: POST the ciphertext to S3 using the presigned URL. formFields include S3 policy
  // and signature; we add our file under the agreed field name. S3 validates the request.
  const formData = new FormData();
  for (const [k, v] of Object.entries(formFields)) {
    formData.append(k, v);
  }
  formData.append(UPLOAD_FILE_FIELD, new Blob([blob]));

  const postRes = await fetch(postUrl, {
    method: "POST",
    body: formData,
  });
  if (!postRes.ok) throw new Error("Upload failed");
}

async function remoteGet(objectId: string): Promise<ArrayBuffer | null> {
  const base = apiBase!.replace(/\/$/, "");
  // Ask API for a presigned GET URL for this object, then fetch the ciphertext from S3.
  const res = await fetch(`${base}/download-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ objectId }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { downloadUrl?: string };
  const downloadUrl = data.downloadUrl;
  if (!downloadUrl) return null;
  const getRes = await fetch(downloadUrl);
  if (!getRes.ok) return null;
  return getRes.arrayBuffer();
}

// --- Public API (same contract for both adapters) ---

/**
 * Save ciphertext under the given object id.
 * Local: sync to localStorage. Remote: POST upload-url, then POST form to presigned POST URL.
 */
export function saveCiphertext(objectId: string, blob: ArrayBuffer): Promise<void> {
  if (useRemote) return remoteSave(objectId, blob);
  localSave(objectId, blob);
  return Promise.resolve();
}

/**
 * Load ciphertext for the given object id.
 * Returns null if not found (e.g. link expired, storage cleared, or remote 404).
 */
export function getCiphertext(objectId: string): Promise<ArrayBuffer | null> {
  if (useRemote) return remoteGet(objectId);
  return localGet(objectId);
}
