import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";
import fs from "node:fs";
import path from "node:path";

// Related: https://github.com/remix-run/remix/issues/2835#issuecomment-1144102176
// Replace the HOST env var with SHOPIFY_APP_URL so that it doesn't break the Vite server.
// The CLI will eventually stop passing in HOST,
// so we can remove this workaround after the next major release.
if (
  process.env.HOST &&
  (!process.env.SHOPIFY_APP_URL ||
    process.env.SHOPIFY_APP_URL === process.env.HOST)
) {
  process.env.SHOPIFY_APP_URL = process.env.HOST;
  delete process.env.HOST;
}

// `shopify app dev` puts a proxy in front of Vite that sends every
// /extensions/... URL to the CLI's own extension server. In dev the browser
// would ask for /extensions/product-review/assets/tr-cards.js?raw, get a 404,
// and React Router would reload the whole page (blank screen in the admin).
// This serves the app's imports of extension files from other URLs instead:
// ?raw imports become virtual modules (/@id/...), ?url imports point to /@fs/...
// Dev only: the production build bundles the files as before.
const EXT_DIR = path.resolve("extensions") + path.sep;
const RAW_PREFIX = "\0tr-ext-raw:";
function extensionAssets() {
  return {
    name: "tr-extension-assets",
    enforce: "pre",
    apply: "serve",
    resolveId(source, importer) {
      const m = /^(.*)\?(raw|url)$/.exec(source);
      if (!m || !importer || !m[1].includes("extensions/")) return null;
      const file = path.resolve(path.dirname(importer.split("?")[0]), m[1]);
      if (!file.startsWith(EXT_DIR)) return null;
      // Ends in ".js" so Vite's CSS handling leaves a raw .css file alone.
      return RAW_PREFIX + (m[2] === "url" ? "url:" : "") + file.split(path.sep).join("/") + ".js";
    },
    load(id) {
      if (!id.startsWith(RAW_PREFIX)) return null;
      const rest = id.slice(RAW_PREFIX.length, -3);
      if (rest.startsWith("url:")) return `export default ${JSON.stringify("/@fs/" + rest.slice(4).replace(/^\//, ""))};`;
      this.addWatchFile(rest);
      return `export default ${JSON.stringify(fs.readFileSync(rest, "utf8"))};`;
    },
  };
}

const host = new URL(process.env.SHOPIFY_APP_URL || "http://localhost")
  .hostname;
let hmrConfig;

if (host === "localhost") {
  hmrConfig = {
    protocol: "ws",
    host: "localhost",
    port: 64999,
    clientPort: 64999,
  };
} else {
  hmrConfig = {
    protocol: "wss",
    host: host,
    port: parseInt(process.env.FRONTEND_PORT) || 8002,
    clientPort: 443,
  };
}

export default defineConfig({
  server: {
    allowedHosts: [host],
    cors: {
      preflightContinue: true,
    },
    port: Number(process.env.PORT || 3000),
    hmr: hmrConfig,
    fs: {
      // See https://vitejs.dev/config/server-options.html#server-fs-allow for more information
      // extensions/product-review/assets: ?url imports of storefront scripts
      // are served from there in dev (see extensionAssets above).
      allow: ["app", "node_modules", "extensions/product-review/assets"],
    },
  },
  plugins: [extensionAssets(), reactRouter(), tsconfigPaths()],
  build: {
    assetsInlineLimit: 0,
  },
  optimizeDeps: {
    include: ["@shopify/app-bridge-react"],
  },
});
