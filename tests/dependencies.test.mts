import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const content = "console.log(42);";
const integrity = "sha256-" + createHash("sha256").update(content).digest("base64");

for (const scenario of [
  { name: "download", remote: content },
  { name: "missing", error: "missing dependency" },
  { name: "tampered download", remote: "unexpected", error: "integrity mismatch" },
  { name: "local first", local: content },
  { name: "tampered local", local: "unexpected", remote: content, error: "integrity mismatch" },
]) {
  test(scenario.name, async t => {
    const root = await mkdtemp(join(tmpdir(), "doit-assets-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const requests: string[] = [];
    const server = createServer((req, res) => {
      requests.push(req.url!);
      res.writeHead(scenario.remote ? 200 : 404, { "Content-Type": "text/javascript" });
      res.end(scenario.remote);
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => { server.close(); });
    const address = server.address();
    assert(address && typeof address !== "string");

    for (const dir of ["assets/lib/example", "assets/data", "layouts/_partials"]) {
      await mkdir(join(root, dir), { recursive: true });
    }
    await writeFile(join(root, "hugo.toml"), `
[params.dependencies]
npmBase = "http://127.0.0.1:${address.port}/"
[security.http]
urls = ["^http://127[.]0[.]0[.]1:${address.port}/"]
`);
    const partial = "layouts/_partials/dependency.html";
    await copyFile(new URL("../" + partial, import.meta.url), join(root, partial));
    await writeFile(join(root, "layouts/home.html"),
      '{{ with partial "dependency.html" "lib/example/test.js" }}{{ .RelPermalink }}{{ end }}');
    const files = { "test.js": { path: "dist/test.js", integrity } };
    await writeFile(join(root, "assets/data/dependencies.json"),
      JSON.stringify({ example: { version: "1.0.0", files } }));
    if (scenario.local) await writeFile(join(root, "assets/lib/example/test.js"), scenario.local);

    const build = promisify(execFile)("hugo", ["--cacheDir", join(root, "cache")], { cwd: root });
    const output = join(root, "public/lib/example/test.js");
    const expected = scenario.error;
    if (expected) {
      await assert.rejects(build, (err: Error & { stdout: string; stderr: string }) =>
        (err.stdout + err.stderr).includes(expected));
      assert(!existsSync(output));
    } else {
      await build;
      assert.equal(await readFile(output, "utf8"), content);
    }
    assert.deepEqual(requests, scenario.local ? [] : ["/example@1.0.0/dist/test.js"]);
  });
}
