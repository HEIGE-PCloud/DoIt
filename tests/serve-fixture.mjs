import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "doit-ui-"));
const site = join(work, "site");
const output = join(work, "public");
const host = "127.0.0.1";
const port = Number(process.argv[2]);

process.on("exit", () => rmSync(work, { recursive: true, force: true }));
process.once("SIGTERM", () => process.exit(0));
process.once("SIGINT", () => process.exit(0));

cpSync(new URL("./fixtures/site/", import.meta.url), site, { recursive: true });
if (process.env.DOIT_BROWSER_ASSETS) {
  // Create writable directories so teardown can remove the read-only Nix files.
  const lib = process.env.DOIT_BROWSER_ASSETS;
  for (const file of readdirSync(lib, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue;
    const path = join(file.parentPath, file.name);
    const target = join(site, "assets/lib", relative(lib, path));
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(path, target);
  }
}
const build = spawnSync(
  "hugo",
  [
    "--panicOnWarning",
    "--clock", "2025-01-10T00:00:00Z",
    "--source", site,
    "--themesDir", dirname(resolve(repo)),
    "--theme", basename(resolve(repo)),
    "--destination", output,
    "--cacheDir", join(work, "cache"),
    "--baseURL", `http://${host}:${port}/`,
  ],
  { stdio: "inherit" },
);
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

const contentTypes = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
};

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, `http://${host}:${port}`);
  const path = resolve(output, `.${pathname}`, ...(pathname.endsWith("/") ? ["index.html"] : []));

  if (!path.startsWith(output + sep)) {
    response.writeHead(404).end();
    return;
  }

  try {
    const content = await readFile(path);
    const type = contentTypes[extname(path)] ?? "application/octet-stream";
    response.writeHead(200, { "Content-Type": type }).end(content);
  } catch (error) {
    response.writeHead(["ENOENT", "EISDIR", "ENOTDIR"].includes(error.code) ? 404 : 500).end();
  }
}).listen(port, host);
