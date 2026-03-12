/**
 * Upload view: user selects a file, we encrypt it in the browser, then save the ciphertext
 * (locally to localStorage or, when deployed, to S3 via a presigned POST from our API).
 * We then show a download link whose fragment contains object id, key, nonce, and filename —
 * key and nonce never leave the client. Loading states (encrypting, saving) are shown for at
 * least MIN_LOADING_DELAY_MS so each phase is visible.
 */
import { useState, useCallback } from "react";
import { encrypt, generateKey, generateNonce, generateObjectId } from "../modules/crypto";
import { build } from "../modules/fragment";
import { saveCiphertext } from "../modules/storage";
import { MAX_FILE_BYTES, EXPIRY_HOURS, MIN_LOADING_DELAY_MS } from "../constants";

const ENCRYPTING_LABEL = "Encrypting…";
const SAVING_LABEL = "Saving…";
const ERROR_TOO_LARGE = "File is too large.";
const ERROR_UPLOAD_FAILED = "Upload failed.";
const MAX_MB = Math.round(MAX_FILE_BYTES / (1024 * 1024));

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error("Read failed"));
    reader.readAsArrayBuffer(file);
  });
}

export function UploadView() {
  const [phase, setPhase] = useState<"idle" | "encrypting" | "saving" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [downloadLink, setDownloadLink] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState(false);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      if (file.size > MAX_FILE_BYTES) {
        setError(ERROR_TOO_LARGE);
        setPhase("error");
        e.target.value = "";
        return;
      }

      setError(null);
      setPhase("encrypting");
      const encryptStart = Date.now();

      try {
        const objectId = generateObjectId();
        const key = generateKey();
        const nonce = generateNonce();

        const plaintext = await readFileAsArrayBuffer(file);
        const encryptElapsed = Date.now() - encryptStart;
        if (encryptElapsed < MIN_LOADING_DELAY_MS) {
          await new Promise((r) => setTimeout(r, MIN_LOADING_DELAY_MS - encryptElapsed));
        }

        const ciphertext = await encrypt(plaintext, key, nonce);

        setPhase("saving");
        const saveStart = Date.now();

        await saveCiphertext(objectId, ciphertext);

        const saveElapsed = Date.now() - saveStart;
        if (saveElapsed < MIN_LOADING_DELAY_MS) {
          await new Promise((r) => setTimeout(r, MIN_LOADING_DELAY_MS - saveElapsed));
        }

        const fragment = build({ id: objectId, key, nonce, name: file.name });
        const link = `${window.location.origin}${window.location.pathname}#${fragment}`;
        setDownloadLink(link);
        setPhase("done");
      } catch {
        setError(ERROR_UPLOAD_FAILED);
        setPhase("error");
      }

      e.target.value = "";
    },
    []
  );

  const handleCopy = useCallback(async () => {
    if (!downloadLink) return;
    try {
      await navigator.clipboard.writeText(downloadLink);
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    } catch {
      setCopyFeedback(false);
    }
  }, [downloadLink]);

  return (
    <div>
      <h1>ghostdrop 👻</h1>
      <p className="subtitle">Upload — max {MAX_MB} MB, expires in {EXPIRY_HOURS} hours.</p>

      {(phase === "idle" || phase === "error") && (
        <input
          type="file"
          onChange={handleFileChange}
          aria-label="Choose file to upload"
        />
      )}

      {(phase === "encrypting" || phase === "saving") && (
        <div aria-busy="true" aria-label={phase === "encrypting" ? ENCRYPTING_LABEL : SAVING_LABEL}>
          <p>{phase === "encrypting" ? ENCRYPTING_LABEL : SAVING_LABEL}</p>
        </div>
      )}

      {phase === "done" && downloadLink && (
        <div>
          <p>Your download link:</p>
          <input
            type="text"
            readOnly
            value={downloadLink}
            aria-label="Download link"
            style={{ width: "100%", maxWidth: "40em", display: "block", marginBottom: "0.5rem" }}
          />
          <button type="button" onClick={handleCopy}>
            {copyFeedback ? "Copied!" : "Copy link"}
          </button>
        </div>
      )}

      {phase === "error" && error && (
        <div role="alert">
          <p>{error}</p>
        </div>
      )}
    </div>
  );
}
