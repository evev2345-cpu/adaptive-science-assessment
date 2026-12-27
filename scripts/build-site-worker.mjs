import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, mkdirSync, writeFileSync, cpSync } from "node:fs";
import { join, relative } from "node:path";

const root = "dist";
const files = {};
const mime = (name) => name.endsWith(".html") ? "text/html; charset=utf-8"
  : name.endsWith(".js") ? "text/javascript; charset=utf-8"
  : name.endsWith(".css") ? "text/css; charset=utf-8"
  : name.endsWith(".woff2") ? "font/woff2"
  : name.endsWith(".svg") ? "image/svg+xml"
  : "application/octet-stream";
function collect(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (relative(root, path) !== "server") collect(path);
    } else {
      files["/" + relative(root, path).replaceAll("\\", "/")] = [mime(path), readFileSync(path).toString("base64")];
    }
  }
}
collect(root);
mkdirSync(join(root, "server"), { recursive: true });
execFileSync("./node_modules/.bin/rolldown", ["server/siteWorker.ts", "--format", "esm", "--platform", "browser", "--minify", "--file", join(root, "server", "index.js")], { stdio: "inherit" });
const entry = join(root, "server", "index.js");
const source = readFileSync(entry, "utf8");
const placeholder = /["'`]__SCIENCE_LAB_ASSET_MAP__["'`]/;
if (!placeholder.test(source)) throw new Error("Site asset placeholder missing");
writeFileSync(entry, source.replace(placeholder, JSON.stringify(files)));
cpSync("drizzle", join(root, "drizzle"), { recursive: true });
console.log(`Site Worker: ${Object.keys(files).length} assets, ${readFileSync(entry).length} bytes`);
