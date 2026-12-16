import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { posix } from "node:path";

type Files = Record<string, { integrity: string; path: string; cdn?: string; publish?: string }>;
type Dependency = { files?: Files; version: string };

async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
}

async function update(name: string, dependency: Dependency) {
  if (!dependency.files) return; // CDN-only mappings for vendored libraries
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
    files[local] = { ...dependency.files?.[local], integrity: `sha256-${digest}`, path };
    return data;
  }

  // Rebuild companion directories from the new stylesheets.
  const prefixes = Object.values(dependency.files).flatMap(file => file.publish ?? []);
  for (const [local, { path, publish }] of Object.entries(dependency.files)) {
    if (prefixes.some(prefix => local.startsWith(prefix))) continue;
    const data = await pin(local, path);
    if (publish) {
      const css = data.toString();
      const refs = [...css.matchAll(/url\(["']?([\w.-]+\/[\w.-]+)["']?\)/g)];
      if (!refs.length || refs.length !== css.match(/url\(/g)?.length ||
          refs.some(([, ref]) => !ref.startsWith(publish))) {
        throw new Error(`Review changed asset references in ${path}`);
      }
      for (const [, ref] of refs) await pin(ref, posix.join(posix.dirname(path), ref));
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
