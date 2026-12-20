import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(here, "../dist");
const targetDir = path.resolve(here, "../../extension/vendor/core");

fs.mkdirSync(targetDir, { recursive: true });

const files = fs.readdirSync(distDir).filter((file) => file.endsWith(".js"));
if (files.length === 0) {
  throw new Error("No .js files in " + distDir + ". Run npm run build first.");
}

for (const file of files) {
  const src = path.join(distDir, file);
  const dest = path.join(targetDir, file);
  fs.copyFileSync(src, dest);
  console.log("Synced " + file + " -> " + dest);
}
