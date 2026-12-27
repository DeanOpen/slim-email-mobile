import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { redirects } from "./build/redirects.ts";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [redirects(), react(), tailwindcss()],
  resolve: {
    alias: {
      "@core": fileURLToPath(new URL("./vendor/comail/src", import.meta.url)),
      "@kit": fileURLToPath(new URL("./vendor/comail/src/components/kit", import.meta.url)),
    },
    // The shared code sits in a submodule: make sure both sides use one copy.
    dedupe: ["react", "react-dom", "@tanstack/react-query", "zustand", "i18next", "react-i18next", "motion", "lucide-react"],
  },
  define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(pkg.version) },
  clearScreen: false,
  server: { port: 1430, strictPort: true, host: "127.0.0.1" },
});
