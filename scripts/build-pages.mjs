import { mkdir, copyFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { presetStores, presetWebsiteId } from "../src/lib/store-presets.ts";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const output = resolve(root, "dist-pages");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ["index.html", "install.html", "styles.css", "app.js"]) {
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
if (process.platform === "win32") {
  execFileSync("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    `Compress-Archive -Path '${resolve(root, "extension", "*")}' -DestinationPath '${resolve(output, "website-qa-extension.zip")}' -Force`,
  ], { stdio: "inherit" });
} else {
  execFileSync("zip", ["-jr", resolve(output, "website-qa-extension.zip"), resolve(root, "extension")], { stdio: "inherit" });
}
console.log(`Built GitHub Pages site with ${presetStores.length} stores and an extension ZIP.`);
