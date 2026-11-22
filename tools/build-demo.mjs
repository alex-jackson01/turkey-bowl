// Builds demo/turkey-bowl-demo.html: the whole app in one file with a simulated server, for trying it in Claude.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = await build({
  entryPoints: [path.join(root, "demo/main.jsx")], bundle: true, minify: true, write: false,
  jsx: "automatic", target: "es2020", format: "iife",
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const css = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Turkey Bowl (demo)</title>
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>`;
const dest = path.join(root, "demo/turkey-bowl-demo.html");
fs.writeFileSync(dest, html);
console.log(`Wrote ${dest} (${Math.round(html.length / 1024)} KB)`);
