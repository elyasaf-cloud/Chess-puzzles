// Builds the website into dist/:
//   1. bundles src/main.js and src/styles/main.css, with a content hash in the file names
//   2. copies public/ unchanged
//   3. points index.html at the hashed names
//
// Why hashes: main-AB12CD34.js gets a new name whenever its content changes, so browsers
// can cache it "forever" and still pick up a new release immediately.
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import * as esbuild from "esbuild";

// Resolve paths from this file, so the build works from any directory.
process.chdir(import.meta.dirname);

const entryPoints = ["src/main.js", "src/styles/main.css"];

await rm("dist", { recursive: true, force: true });
await cp("public", "dist", { recursive: true });

const result = await esbuild.build({
  entryPoints,
  outdir: "dist/assets",
  entryNames: "[name]-[hash]",
  bundle: true,
  minify: true,
  sourcemap: true,
  format: "esm",
  target: "es2022",
  metafile: true, // lists which output file came from which entry point
  logLevel: "info",
});

let html = await readFile("dist/index.html", "utf8");

for (const [outputFile, { entryPoint }] of Object.entries(result.metafile.outputs)) {
  if (!entryPoint) continue; // source maps have no entry point

  // "src/main.js" is written as "/assets/main.js" in public/index.html.
  const placeholder = `/assets/${path.basename(entryPoint)}`;
  if (!html.includes(placeholder)) {
    throw new Error(`public/index.html does not reference ${placeholder}`);
  }
  html = html.replaceAll(placeholder, `/assets/${path.basename(outputFile)}`);
}

await writeFile("dist/index.html", html);
