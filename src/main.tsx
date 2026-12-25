import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { getRouter } from "./router";
import "./styles.css";
import { applyTheme, getInitialTheme } from "./lib/theme";

// Auto-recuperação segura para ChunkLoadError após novo deploy no GitHub Pages
const VITE_RELOAD_GUARD_KEY = "desafios-vite-preload-reload-at";
if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    try {
      const lastReloadAt = Number(window.sessionStorage.getItem(VITE_RELOAD_GUARD_KEY) || "0");
      const now = Date.now();
      if (!Number.isFinite(lastReloadAt) || now - lastReloadAt > 15_000) {
        event.preventDefault();
        window.sessionStorage.setItem(VITE_RELOAD_GUARD_KEY, String(now));
        window.location.reload();
      }
    } catch {
      /* ignore */
    }
  });
}

applyTheme(getInitialTheme());

const router = getRouter();

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
