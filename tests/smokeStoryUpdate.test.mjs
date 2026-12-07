import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("story documents humanized evidence, the replay scrubber, and event filters", async () => {
  const story = await readFile(new URL("../public/story.html", import.meta.url), "utf8");

  assert.match(story, /Humanizing Machine Data/);
  assert.match(story, /formatMistakeEvidence/);
  assert.match(story, /The YouTube-Style Scrubber/);
  assert.match(story, /mm:ss/);
  assert.match(story, /Filter Events/);
  assert.match(story, /timeline-scrubber/);
});