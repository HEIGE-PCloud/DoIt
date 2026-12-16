import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { posix } from "node:path";

type Files = Record<string, { integrity: string; path: string; cdn?: string; publish?: string[] }>;
type Dependency = { package?: string; files?: Files; version: string; pinned?: boolean };

async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response;
}

async function update(directory: string, dependency: Dependency) {
  if (dependency.pinned) return;
  const name = dependency.package ?? directory;
  const metadata = await download(`https://data.jsdelivr.com/v1/package/npm/${name}`);
  const { versions } = await metadata.json() as { versions: string[] };
  // Major releases (and minor releases before 1.0) may change browser APIs.
  const [major, minor] = dependency.version.split(".");
  const line = major === "0" ? `0.${minor}.` : `${major}.`;
  const version = versions.find(v => v.startsWith(line) && /^\d+\.\d+\.\d+$/.test(v));
  if (!version || version.localeCompare(dependency.version, "en", { numeric: true }) <= 0) return;

  console.log(`${name}: ${dependency.version} -> ${version}`);
  const current = dependency.files;
  if (!current) {
    dependency.version = version;
    return;
  }
  const files: Files = {};
  async function pin(local: string, path: string) {
    const response = await download(`https://cdn.jsdelivr.net/npm/${name}@${version}/${path}`);
    const data = Buffer.from(await response.arrayBuffer());
    const digest = createHash("sha256").update(data).digest("base64");
    files[local] = { ...current[local], path, integrity: `sha256-${digest}` };
    return data;
  }

  // Rebuild CSS companion directories. Script-loaded files are explicitly listed.
  const prefixes = Object.entries(current)
    .flatMap(([local, file]) => local.endsWith(".css") ? file.publish ?? [] : []);
  for (const [local, { path, publish }] of Object.entries(current)) {
    if (prefixes.some(prefix => local.startsWith(prefix))) continue;
    const data = await pin(local, path);
    if (!publish || !local.endsWith(".css")) continue;
    const css = data.toString();
    const refs = [...css.matchAll(/url\(["']?([^"'?#)]+)[^)]*\)/g)];
    if (!refs.length || refs.length !== css.match(/url\(/g)?.length) {
      throw new Error(`Review changed asset references in ${path}`);
    }
    for (const [, ref] of refs) {
      const target = posix.join(posix.dirname(local), ref);
      if (!publish.some(prefix => target.startsWith(prefix))) {
        throw new Error(`Unexpected reference ${ref} in ${path}`);
      }
      if (!files[target]) await pin(target, posix.join(posix.dirname(path), ref));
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
