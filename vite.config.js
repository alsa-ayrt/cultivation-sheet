import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
export default defineConfig({
  base: "./",
  server: { cors: { origin: "https://www.owlbear.rodeo" } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        background: fileURLToPath(new URL("./background.html", import.meta.url)),
        combatOverlay: fileURLToPath(new URL("./combat-overlay.html", import.meta.url)),
        initiativeWindow: fileURLToPath(new URL("./initiative-window.html", import.meta.url)),
        initiativePrompt: fileURLToPath(new URL("./initiative-prompt.html", import.meta.url))
      }
    }
  }
});
