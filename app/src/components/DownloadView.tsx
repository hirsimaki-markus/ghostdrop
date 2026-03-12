/**
 * Download view: shown when the URL has a valid fragment (id, key, nonce, name). We fetch the
 * ciphertext (from localStorage when local, or from S3 via a presigned GET when deployed),
 * decrypt it in the browser with the key/nonce from the fragment, then trigger a file download.
 * Key and nonce are never sent to the server; they exist only in the link fragment.
 */
import { useEffect, useState } from "react";
import { decrypt } from "../modules/crypto";
import { getCiphertext } from "../modules/storage";
import { MIN_LOADING_DELAY_MS } from "../constants";
import type { ParsedFragment } from "../modules/fragment";

type ParsedOk = Extract<ParsedFragment, { ok: true }>;

const DECRYPTING_LABEL = "Decrypting…";
const DOWNLOADING_LABEL = "Downloading…";
const ERROR_EXPIRED = "Download failed or link expired";
const ERROR_INVALID = "Download failed or link is invalid";

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function DownloadView({ parsed }: { parsed: ParsedOk }) {
  const [phase, setPhase] = useState<"decrypting" | "downloading" | "done" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      setPhase("decrypting");
      const decryptStart = Date.now();

      const ciphertext = await getCiphertext(parsed.id);
      if (cancelled) return;
      if (ciphertext === null) {
        setError(ERROR_EXPIRED);
        setPhase(null);
        return;
      }

      const decryptElapsed = Date.now() - decryptStart;
      if (decryptElapsed < MIN_LOADING_DELAY_MS) {
        await new Promise((r) => setTimeout(r, MIN_LOADING_DELAY_MS - decryptElapsed));
      }
      if (cancelled) return;

      let plaintext: ArrayBuffer;
      try {
        plaintext = await decrypt(ciphertext, parsed.key, parsed.nonce);
      } catch {
        setError(ERROR_INVALID);
        setPhase(null);
        return;
      }
      if (cancelled) return;

      setPhase("downloading");
      const downloadStart = Date.now();

      const blob = new Blob([plaintext]);
      triggerDownload(blob, parsed.name);

      const downloadElapsed = Date.now() - downloadStart;
      if (downloadElapsed < MIN_LOADING_DELAY_MS) {
        await new Promise((r) => setTimeout(r, MIN_LOADING_DELAY_MS - downloadElapsed));
      }
      if (cancelled) return;

      setSuccess(true);
      setPhase("done");
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [parsed.id, parsed.key, parsed.nonce, parsed.name]);

  if (error) {
    return (
      <div role="alert">
        <p>{error}</p>
      </div>
    );
  }

  if (success) {
    return (
      <div>
        <p>File saved.</p>
      </div>
    );
  }

  const label =
    phase === "decrypting"
      ? DECRYPTING_LABEL
      : phase === "downloading"
        ? DOWNLOADING_LABEL
        : DECRYPTING_LABEL;

  return (
    <div aria-busy="true" aria-label={label} className="loading-with-label">
      <span className="loading-spinner" aria-hidden />
      <p>{label}</p>
    </div>
  );
}
