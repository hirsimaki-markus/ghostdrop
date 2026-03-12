/**
 * App entry point. Renders the React app into #root. Run via "make local" (dev server) or
 * open a built dist/ from "make publish"; the Makefile sets env vars (VITE_*) so constants
 * and API base URL are correct.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
