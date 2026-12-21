import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.spec.ts",
  use: {
    baseURL: "http://127.0.0.1:5178",
    launchOptions: {
      executablePath:
        process.env.CHROMIUM_PATH ??
        (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    },
  },
  webServer: {
    env: { OLLAMA_LOCAL_PORT: "11499" },
    command:
      "npm run dev -- --host 127.0.0.1 --port 5178 --strictPort --bypass-lock",
    url: "http://127.0.0.1:5178",
  },
});
