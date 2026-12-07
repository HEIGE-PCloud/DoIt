import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";

type IndexRecord = Record<string, unknown> & { objectID: string };
type Operation = { action: "addObject" | "deleteObject"; body: IndexRecord };

const batchSize = 1_000;
const requestTimeout = 15_000;
const taskTimeout = 120_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordsByID(value: unknown, source: string): Map<string, IndexRecord> {
  if (!Array.isArray(value)) {
    throw new Error(`${source} must be an array of records.`);
  }

  const records = new Map<string, IndexRecord>();
  for (const [position, record] of value.entries()) {
    if (!isObject(record)) {
      throw new Error(`${source} record ${position + 1} must be an object.`);
    }
    const objectID = typeof record.objectID === "number" && Number.isSafeInteger(record.objectID)
      ? String(record.objectID)
      : record.objectID;
    if (typeof objectID !== "string" || objectID.trim() === "") {
      throw new Error(`${source} record ${position + 1} needs a non-empty objectID.`);
    }
    if (records.has(objectID)) {
      throw new Error(`${source} has a duplicate objectID at record ${position + 1}.`);
    }
    records.set(objectID, { ...record, objectID });
  }
  return records;
}

function requiredEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value?.trim()) {
    throw new Error(`${name} is required.`);
  }
  return value;
}

export async function updateAlgoliaIndex(env: NodeJS.ProcessEnv, testOrigin?: string) {
  const appID = requiredEnv(env, "ALGOLIA_APP_ID");
  const apiKey = requiredEnv(env, "ALGOLIA_ADMIN_KEY");
  const indexName = requiredEnv(env, "ALGOLIA_INDEX_NAME");
  const file = requiredEnv(env, "ALGOLIA_INDEX_FILE");
  if (!/^[a-z0-9]+$/i.test(appID)) {
    throw new Error("ALGOLIA_APP_ID must be alphanumeric.");
  }

  const content = await readFile(file, "utf8").catch(() => {
    throw new Error("Could not read the Algolia index file.");
  });
  let input: unknown;
  try {
    input = JSON.parse(content);
  } catch {
    throw new Error("Algolia index file contains invalid JSON.");
  }
  const desired = recordsByID(input, "Algolia index file");

  const origin = testOrigin ?? `https://${appID}.algolia.net`;
  const indexURL = `${origin}/1/indexes/${encodeURIComponent(indexName)}`;
  const headers = {
    "content-type": "application/json",
    "x-algolia-application-id": appID,
    "x-algolia-api-key": apiKey,
  };

  async function request(path: string, body?: object): Promise<Record<string, unknown>> {
    const operation = path.split("/")[0];
    const response = await fetch(`${indexURL}/${path}`, {
      method: body ? "POST" : "GET",
      body: body && JSON.stringify(body),
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(requestTimeout),
    }).catch(() => {
      throw new Error(`Algolia ${operation} request failed.`);
    });

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`Algolia ${operation} request failed (HTTP ${response.status}).`);
    }
    const data: unknown = await response.json().catch(() => undefined);
    if (!isObject(data)) {
      throw new Error(`Algolia ${operation} response is invalid.`);
    }
    return data;
  }

  const existing = new Map<string, IndexRecord>();
  const cursors = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await request("browse", cursor ? { cursor } : { attributesToRetrieve: ["*"] });
    for (const [objectID, record] of recordsByID(page.hits, "Algolia browse response")) {
      if (existing.has(objectID)) {
        throw new Error("Algolia browse returned a duplicate objectID across pages.");
      }
      existing.set(objectID, record);
    }
    cursor = undefined;
    if (page.cursor !== undefined) {
      if (typeof page.cursor !== "string" || !page.cursor || cursors.has(page.cursor)) {
        throw new Error("Algolia browse returned an invalid cursor.");
      }
      cursor = page.cursor;
      cursors.add(cursor);
    }
  } while (cursor);

  const upserts: Operation[] = [];
  const removals: Operation[] = [];
  for (const [objectID, record] of desired) {
    if (!isDeepStrictEqual(record, existing.get(objectID))) {
      upserts.push({ action: "addObject", body: record });
    }
  }
  for (const objectID of existing.keys()) {
    if (!desired.has(objectID)) {
      removals.push({ action: "deleteObject", body: { objectID } });
    }
  }

  async function applyBatches(operations: Operation[]) {
    for (let offset = 0; offset < operations.length; offset += batchSize) {
      const requests = operations.slice(offset, offset + batchSize);
      const { taskID } = await request("batch", { requests });
      if (!Number.isSafeInteger(taskID)) {
        throw new Error("Algolia batch response is missing a valid task ID.");
      }

      const deadline = performance.now() + taskTimeout;
      while (true) {
        const { status } = await request(`task/${taskID}`);
        if (status === "published") break;
        if (status !== "notPublished") {
          throw new Error("Algolia returned an unexpected task status.");
        }
        if (performance.now() >= deadline) {
          throw new Error("Timed out waiting for Algolia to publish a batch.");
        }
        await delay(250);
      }
    }
  }

  // Finish publishing replacements before removing stale records.
  await applyBatches(upserts);
  await applyBatches(removals);
  return { upserted: upserts.length, removed: removals.length };
}

if (import.meta.main) {
  try {
    const { upserted, removed } = await updateAlgoliaIndex(process.env);
    console.log(`Algolia index synchronized (${upserted} added or updated, ${removed} removed).`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Algolia index synchronization failed.");
    process.exitCode = 1;
  }
}
