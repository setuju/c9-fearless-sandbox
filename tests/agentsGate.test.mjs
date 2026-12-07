import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

const testsDir = new URL("./", import.meta.url);
const countDeclaredTests = async (files) => {
  let total = 0;
  for (const file of files) {
    total += ((await readFile(new URL(file, testsDir), "utf8")).match(/^test\(/gm) ?? []).length;
  }
  return total;
};

test("AGENTS.md verification gate states the current npm test and test:vercel counts", async () => {
  const agents = await readFile(new URL("../.junie/AGENTS.md", import.meta.url), "utf8");
  const suiteFiles = (await readdir(testsDir)).filter((file) => file.endsWith(".test.mjs"));
  const expected = {
    unit: await countDeclaredTests(suiteFiles),
    vercel: await countDeclaredTests(["vercel.test.mjs"]),
  };
  const stated = {
    unitCommand: Number(agents.match(/\| Unit tests \((\d+)\) \| `npm test` \|/)?.[1]),
    unitGate: Number(agents.match(/`npm test` → must report \*\*(\d+) pass, 0 fail\*\*/)?.[1]),
    vercelCommand: Number(agents.match(/\| Vercel suite \((\d+)\) \| `npm run test:vercel` \|/)?.[1]),
    vercelGate: Number(agents.match(/`npm run test:vercel` → must report \*\*(\d+) pass, 0 fail\*\*/)?.[1]),
  };
  const hint = "update the counts in .junie/AGENTS.md (Local commands table and Verification gate)";
  assert.equal(stated.unitCommand, expected.unit, `Local commands table should say Unit tests (${expected.unit}); ${hint}`);
  assert.equal(stated.unitGate, expected.unit, `Verification gate should say ${expected.unit} pass for npm test; ${hint}`);
  assert.equal(stated.vercelCommand, expected.vercel, `Local commands table should say Vercel suite (${expected.vercel}); ${hint}`);
  assert.equal(stated.vercelGate, expected.vercel, `Verification gate should say ${expected.vercel} pass for npm run test:vercel; ${hint}`);
});
