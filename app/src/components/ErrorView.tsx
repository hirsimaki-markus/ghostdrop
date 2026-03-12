/** Shown when the URL has a fragment that is missing, empty, or invalid (e.g. bad or missing id/key/nonce/name). */
export function ErrorView() {
  return (
    <div role="alert">
      <p>Invalid or missing link</p>
    </div>
  );
}
