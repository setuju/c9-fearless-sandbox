import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createSandboxServer } from "../src/server.mjs";

test("smoke test: /methodology route returns HTTP 200 and contains Wilson Score Interval", async () => {
  const server = createSandboxServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;

  try {
    const res = await fetch(`http://127.0.0.1:${port}/methodology`);
    assert.equal(res.status, 200, "Expected HTTP 200 for /methodology");
    const text = await res.text();
    assert.match(text, /Wilson Score Interval/i, "Expected text 'Wilson Score Interval' in /methodology content");
  } finally {
    server.close();
  }
});
