/**
 * Shared constants — single source of truth. Import where needed; do not duplicate.
 * No React dependency.
 *
 * Where do these values come from?
 * The Makefile at repo root defines them (e.g. max file size 100 MB, expiry 24 hours) and passes
 * them into the app as environment variables (VITE_MAX_FILE_BYTES, VITE_MIN_LOADING_DELAY_MS,
 * VITE_EXPIRY_HOURS) when you run "make local" or "make publish". That way the same limits apply
 * in the UI and on the backend (Lambdas) without hardcoding in multiple places.
 *
 * Run the app via "make local" or "make publish" so env is set. If any are unset or invalid,
 * this module throws.
 *
 * Used in: upload flow (size check), upload view (limit text), download view (loading delay),
 * UX (loading spinners min display time), expiry message.
 */

function requireEnvNumber(key: string): number {
  const v = import.meta.env[key];
  if (v === undefined || v === "") {
    throw new Error(`Missing required env: ${key}. Run from repo root with make local or make publish.`);
  }
  const n = Number(v);
  if (!Number.isFinite(n)) {
    throw new Error(`Invalid env ${key}: expected a number, got "${v}".`);
  }
  return n;
}

/** Minimum time (ms) each loading spinner/state is shown so phases are visible. */
export const MIN_LOADING_DELAY_MS = requireEnvNumber("VITE_MIN_LOADING_DELAY_MS");

/** Max file size in bytes. Enforce before reading file; derive "Max upload N MB" for UI. */
export const MAX_FILE_BYTES = requireEnvNumber("VITE_MAX_FILE_BYTES");

/** File expiry in hours (for display: "File expires in N hours"). */
export const EXPIRY_HOURS = requireEnvNumber("VITE_EXPIRY_HOURS");
