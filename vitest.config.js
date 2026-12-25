import { defineConfig } from "vitest/config";

// Unit tests only. Kept apart from vite.config.js so the React Router plugin
// and dev-server settings don't load during tests.
export default defineConfig({
  // Components use the automatic JSX runtime (no `import React`), as in the app build.
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    include: ["app/**/*.test.js"],
  },
});
