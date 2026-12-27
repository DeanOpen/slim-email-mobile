import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@core": fileURLToPath(new URL("./vendor/comail/src", import.meta.url)),
      "@kit": fileURLToPath(new URL("./vendor/comail/src/components/kit", import.meta.url)),
    },
    dedupe: ["i18next", "react", "react-i18next"],
  },
  test: { environment: "node", include: ["src/**/*.test.ts", "test/**/*.test.ts"] },
});
