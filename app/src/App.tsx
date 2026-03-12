/**
 * Root component: fragment-based routing. No path library — the app has two "pages" determined
 * by the URL hash (the part after #). Empty hash → upload view. Valid fragment (object id, key,
 * nonce, filename) → download view. Invalid or malformed fragment → error view. The download
 * link is self-contained: everything needed to decrypt lives in the fragment, which the server
 * never sees.
 */
import { useEffect, useState } from "react";
import { parse } from "./modules/fragment";
import { UploadView } from "./components/UploadView";
import { DownloadView } from "./components/DownloadView";
import { ErrorView } from "./components/ErrorView";
import "./App.css";

function getHash(): string {
  const h = window.location.hash;
  return h.startsWith("#") ? h.slice(1) : h;
}

function App() {
  const [hash, setHash] = useState(() => getHash());

  useEffect(() => {
    const onHashChange = () => setHash(getHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const isEmpty = hash === "";
  const parsed = isEmpty ? { ok: false as const } : parse(hash);

  if (isEmpty) {
    return <UploadView />;
  }
  if (parsed.ok) {
    return <DownloadView parsed={parsed} />;
  }
  return <ErrorView />;
}

export default App;
