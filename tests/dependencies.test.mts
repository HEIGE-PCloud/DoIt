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

test("CDN URLs follow the manifest, site settings and legacy presets", async t => {
  const root = await mkdtemp(join(tmpdir(), "doit-cdn-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "layouts/_partials"), { recursive: true });
  await mkdir(join(root, "assets/data/cdn"), { recursive: true });
  for (const file of ["layouts/_partials/cdn.html", "assets/data/dependencies.json"]) {
    await copyFile(new URL("../" + file, import.meta.url), join(root, file));
  }
  await writeFile(join(root, "layouts/home.html"),
    '{{ $cdn := partial "cdn.html" site.Params.cdn }}{{ $cdn.echartsJS }}|{{ $cdn.walineCSS }}');
  await writeFile(join(root, "assets/data/cdn/custom.yml"),
    "prefix:\n  libFiles: https://custom.example/\nlibFiles:\n  echartsJS: custom.js\n");
  const lock = JSON.parse(await readFile(join(root, "assets/data/dependencies.json"), "utf8"));
  const chart = `echarts@${lock.echarts.version}/${lock.echarts.files["echarts.min.js"].path}`;
  const css = `@waline/client@${lock.waline.version}/dist/waline.css`;
  async function render(config: string) {
    await writeFile(join(root, "hugo.toml"), "[params.cdn]\n" + config);
    await promisify(execFile)("hugo", [], { cwd: root });
    return (await readFile(join(root, "public/index.html"), "utf8")).trim();
  }
  assert.equal(await render('baseURL = ""'), "|");
  assert.equal(await render('baseURL = "https://mirror.example/npm/"'),
    `https://mirror.example/npm/${chart}|https://mirror.example/npm/${css}`);
  assert.equal(await render('data = "jsdelivr.yml"'),
    `https://cdn.jsdelivr.net/npm/${chart}|https://cdn.jsdelivr.net/npm/${css}`);
  assert.equal(await render('baseURL = "https://cdn.example"\nechartsJS = "https://other.example/a.js"'),
    `https://other.example/a.js|https://cdn.example/${css}`);
  assert.equal(await render('data = "custom.yml"'), "https://custom.example/custom.js|");
  await writeFile(join(root, "layouts/home.html"),
    '{{ index (partial "cdn.html" site.Params.cdn) "emoji-datasource-google" }}');
  const emoji = `emoji-datasource-google@${lock["emoji-datasource-google"].version}/img/google/64/`;
  assert.equal(await render('baseURL = ""'), `https://cdn.jsdelivr.net/npm/${emoji}`);
  assert.equal(await render('baseURL = "https://mirror.example/npm/"'), `https://mirror.example/npm/${emoji}`);
});

test("a manifest prefix publishes only the requested companion directory", async t => {
  const root = await mkdtemp(join(tmpdir(), "doit-companions-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of ["layouts/_partials", "assets/data", "assets/lib/demo/images"]) {
    await mkdir(join(root, dir), { recursive: true });
  }
  const partial = "layouts/_partials/dependency.html";
  await copyFile(new URL("../" + partial, import.meta.url), join(root, partial));
  await writeFile(join(root, "hugo.toml"), '[security.http]\nurls = ["none"]');
  await writeFile(join(root, "layouts/home.html"),
    '{{ with partialCached "dependency.html" "lib/demo/main.css" "lib/demo/main.css" }}{{ .RelPermalink }}{{ end }}');
  const files = {
    "main.css": { integrity, publish: ["images/"] },
    "images/icon.svg": { integrity },
    "unused.js": { integrity },
  };
  for (const file of Object.keys(files)) await writeFile(join(root, "assets/lib/demo", file), content);
  await writeFile(join(root, "assets/data/dependencies.json"), JSON.stringify({ demo: { files } }));
  await promisify(execFile)("hugo", [], { cwd: root });
  assert.equal(await readFile(join(root, "public/lib/demo/images/icon.svg"), "utf8"), content);
  assert(!existsSync(join(root, "public/lib/demo/unused.js")));
});
