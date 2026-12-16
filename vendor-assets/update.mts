import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

type Files = Record<string, { integrity: string; path: string }>;
type Dependency = { files: Files; version: string };

async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
}

async function update(name: string, dependency: Dependency) {
  const metadata = await download(`https://data.jsdelivr.com/v1/package/npm/${name}`);
  const { tags } = await metadata.json();
  const version = tags.latest;
  if (version === dependency.version) return;

  console.log(`${name}: ${dependency.version} -> ${version}`);
  const files: Files = {};
  async function pin(local: string, path: string) {
    const response = await download(`https://cdn.jsdelivr.net/npm/${name}@${version}/${path}`);
    const data = Buffer.from(await response.arrayBuffer());
    const digest = createHash("sha256").update(data).digest("base64");
    files[local] = { integrity: `sha256-${digest}`, path };
    return data;
  }

  for (const [local, { path }] of Object.entries(dependency.files)) {
    // Rebuild the font list from the new KaTeX stylesheet.
    if (name === "katex" && local.startsWith("fonts/")) continue;
    const data = await pin(local, path);
    if (name === "katex" && local === "katex.min.css") {
      const css = data.toString();
      const fonts = [...css.matchAll(/url\(["']?(fonts\/[\w.-]+)["']?\)/g)];
      if (!fonts.length || fonts.length !== css.match(/url\(/g)?.length) {
        throw new Error("Review changed KaTeX font references");
      }
      for (const [, font] of fonts) await pin(font, `dist/${font}`);
    }
  }

  dependency.files = Object.fromEntries(Object.keys(files).sort().map(key => [key, files[key]]));
  dependency.version = version;
}

const path = new URL("../assets/data/dependencies.json", import.meta.url);
const original = await readFile(path, "utf8");
const manifest: Record<string, Dependency> = JSON.parse(original);
for (const [name, dependency] of Object.entries(manifest)) await update(name, dependency);
const updated = JSON.stringify(manifest, null, 2) + "\n";
if (updated !== original) await writeFile(path, updated);
