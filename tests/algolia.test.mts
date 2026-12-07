import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { updateAlgoliaIndex } from "../scripts/update-algolia-index.mts";

const indexPath = "/1/indexes/test%20index";
const apiKey = "mock-admin-key";

type Request = { method: string | undefined; path: string | undefined; body: unknown };
type Reply = [status: number, body: unknown];

async function mockAlgolia(t: TestContext, input: string, reply: (request: Request) => Reply) {
  const dir = await mkdtemp(join(tmpdir(), "doit-algolia-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "index.json");
  await writeFile(file, input);
  const env = {
    ALGOLIA_APP_ID: "testApp",
    ALGOLIA_ADMIN_KEY: apiKey,
    ALGOLIA_INDEX_NAME: "test index",
    ALGOLIA_INDEX_FILE: file,
  };

  const requests: Request[] = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString();
    const request = { method: req.method, path: req.url, body: raw ? JSON.parse(raw) : undefined };
    requests.push(request);

    if (req.headers["x-algolia-application-id"] !== env.ALGOLIA_APP_ID ||
        req.headers["x-algolia-api-key"] !== apiKey) {
      res.writeHead(403).end();
      return;
    }
    const [status, body] = reply(request);
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  assert(address && typeof address === "object");
  return { requests, run: () => updateAlgoliaIndex(env, `http://127.0.0.1:${address.port}`) };
}

test("synchronizes paginated records and waits for upserts before deleting", async (t) => {
  const added = { objectID: "new", title: "New" };
  const edited = { objectID: "edit", title: "Updated" };
  const unchanged = { objectID: "keep", metadata: { a: 1, b: 2 } };
  let batches = 0;
  let polls = 0;
  const mock = await mockAlgolia(t, JSON.stringify([added, edited, unchanged]), ({ path, body }) => {
    switch (path) {
      case `${indexPath}/browse`:
        if ((body as { cursor?: string }).cursor) {
          return [200, { hits: [{ objectID: "stale" }] }];
        }
        return [200, {
          hits: [
            { objectID: "edit", title: "Old", oldAttribute: true },
            { metadata: { b: 2, a: 1 }, objectID: "keep" },
          ],
          cursor: "next-page",
        }];
      case `${indexPath}/batch`:
        return [200, { taskID: ++batches }];
      case `${indexPath}/task/1`:
        return [200, { status: polls++ === 0 ? "notPublished" : "published" }];
      case `${indexPath}/task/2`:
        return [200, { status: "published" }];
      default:
        return [404, {}];
    }
  });

  assert.deepEqual(await mock.run(), { upserted: 2, removed: 1 });
  assert.deepEqual(mock.requests, [
    { method: "POST", path: `${indexPath}/browse`, body: { attributesToRetrieve: ["*"] } },
    { method: "POST", path: `${indexPath}/browse`, body: { cursor: "next-page" } },
    {
      method: "POST",
      path: `${indexPath}/batch`,
      body: { requests: [added, edited].map((record) => ({ action: "addObject", body: record })) },
    },
    { method: "GET", path: `${indexPath}/task/1`, body: undefined },
    { method: "GET", path: `${indexPath}/task/1`, body: undefined },
    {
      method: "POST",
      path: `${indexPath}/batch`,
      body: { requests: [{ action: "deleteObject", body: { objectID: "stale" } }] },
    },
    { method: "GET", path: `${indexPath}/task/2`, body: undefined },
  ]);
});

test("skips writes when content already matches, including legacy numeric IDs", async (t) => {
  const mock = await mockAlgolia(t, '[{"objectID":123}]', () => [200, { hits: [{ objectID: "123" }] }]);
  assert.deepEqual(await mock.run(), { upserted: 0, removed: 0 });
  assert.equal(mock.requests.length, 1);
});

test("limits each write batch to 1,000 records", async (t) => {
  const input = Array.from({ length: 1_001 }, (_, i) => ({ objectID: String(i) }));
  const batchLengths: number[] = [];
  const mock = await mockAlgolia(t, JSON.stringify(input), ({ path, body }) => {
    if (path === `${indexPath}/browse`) return [200, { hits: [] }];
    if (path === `${indexPath}/batch`) {
      batchLengths.push((body as { requests: unknown[] }).requests.length);
      return [200, { taskID: batchLengths.length }];
    }
    return [200, { status: "published" }];
  });
  assert.deepEqual(await mock.run(), { upserted: 1_001, removed: 0 });
  assert.deepEqual(batchLengths, [1_000, 1]);
});

test("validates the entire input before contacting Algolia", async (t) => {
  for (const [input, error] of [
    ["not JSON", /invalid JSON/],
    ["{}", /must be an array/],
    ['[{"objectID":"valid"},null]', /record 2 must be an object/],
    ['[{"objectID":"valid"},{}]', /record 2 needs a non-empty objectID/],
    ['[{"objectID":"7"},{"objectID":7}]', /duplicate objectID at record 2/],
  ] as const) {
    const mock = await mockAlgolia(t, input, () => [200, { hits: [] }]);
    await assert.rejects(mock.run(), error);
    assert.deepEqual(mock.requests, []);
  }
});

test("rejects a failed browse before writing", async (t) => {
  const mock = await mockAlgolia(t, "[]", () => [403, { message: apiKey }]);
  await assert.rejects(mock.run(), { message: "Algolia browse request failed (HTTP 403)." });
  assert.equal(mock.requests.length, 1);
});

test("stops after a malformed browse page", async (t) => {
  const mock = await mockAlgolia(t, "[]", ({ body }) => body && "cursor" in Object(body)
    ? [200, { cursor: "next-page" }]
    : [200, { hits: [{ objectID: "stale" }], cursor: "next-page" }]);
  await assert.rejects(mock.run(), /browse response must be an array/);
  assert.equal(mock.requests.length, 2);
});

test("fails on a rejected batch without leaking credentials or submitting deletions", async (t) => {
  const mock = await mockAlgolia(t, '[{"objectID":"new"}]', ({ path }) => path === `${indexPath}/browse`
    ? [200, { hits: [{ objectID: "stale" }] }]
    : [429, { message: apiKey }]);
  await assert.rejects(mock.run(), { message: "Algolia batch request failed (HTTP 429)." });
  assert.equal(mock.requests.length, 2);
});

test("fails when checking a submitted batch fails", async (t) => {
  const mock = await mockAlgolia(t, '[{"objectID":"new"}]', ({ path }) => {
    if (path === `${indexPath}/browse`) return [200, { hits: [{ objectID: "stale" }] }];
    if (path === `${indexPath}/batch`) return [200, { taskID: 1 }];
    return [500, { message: apiKey }];
  });
  await assert.rejects(mock.run(), { message: "Algolia task request failed (HTTP 500)." });
  assert.equal(mock.requests.length, 3);
});
