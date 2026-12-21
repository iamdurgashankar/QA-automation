import { mkdir, copyFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { presetStores, presetWebsiteId } from "../src/lib/store-presets.ts";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const output = resolve(root, "dist-pages");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ["index.html", "styles.css", "app.js"]) {
  await copyFile(resolve(root, "pages", file), resolve(output, file));
}
await writeFile(
  resolve(output, "websites.json"),
  JSON.stringify([{
    id: presetWebsiteId,
    name: "Regional stores",
    regions: presetStores.map((store) => ({ ...store, id: store.code, websiteId: presetWebsiteId })),
  }]),
);
await writeFile(resolve(output, ".nojekyll"), "");
console.log(`Built GitHub Pages site with ${presetStores.length} stores.`);
