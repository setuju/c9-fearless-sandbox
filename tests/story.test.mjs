import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

const readProjectFile = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("the published workflow guide exactly matches the repository AGENTS.md", async () => {
  const [repositoryGuide, publishedGuide] = await Promise.all([
    readProjectFile("../.junie/AGENTS.md"),
    readProjectFile("../public/story-guidelines.txt"),
  ]);
  assert.equal(publishedGuide, repositoryGuide.replace(/\n$/, ""));
});

test("the story describes the workflow and labels historical evidence honestly", async () => {
  const html = await readProjectFile("../public/story.html");
  assert.match(html, /Built with JetBrains AI: <span>The Story of Sky's The Limit\.<\/span>/);
  for (const section of ["The System Prompt", "Architecture, before and after", "The AI workflow loop", "Evidence, with dates left out"]) {
    assert.ok(html.includes(section), `story page should include ${section}`);
  }
  for (const route of ["/teams", "/replay", "/scenario"]) assert.ok(html.includes(`href="${route}"`));
  assert.match(html, /composite of recorded project tasks/);
  assert.match(html, /historical records from completed tasks/);
  assert.match(html, /145 passed, 1 failed/);
  assert.match(html, /154 unit tests and 11 Vercel tests passing/);
});

class TestNode {
  constructor() {
    this.children = [];
    this.className = "";
    this.value = "";
  }

  append(...children) {
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this.children = children;
  }

  set textContent(value) {
    this.children = [];
    this.value = String(value);
  }

  get textContent() {
    return this.children.length ? this.children.map((child) => child.textContent).join("") : this.value;
  }
}

function runStoryClient(source) {
  const nodes = new Map([
    ["#story-guide-output", new TestNode()],
    ["#story-guide-status", new TestNode()],
  ]);
  runInNewContext(source.script, {
    document: {
      querySelector: (selector) => nodes.get(selector),
      createElement: () => new TestNode(),
      createTextNode: (text) => ({ textContent: String(text) }),
    },
    fetch: async (url) => ({ ok: url === "/story-guidelines.txt", text: async () => source.guide }),
  });
  return new Promise((resolve) => setImmediate(() => resolve(nodes)));
}

test("guide highlighting uses text nodes and preserves all source text", async () => {
  const [script, guide] = await Promise.all([
    readProjectFile("../public/story.js"),
    readProjectFile("../public/story-guidelines.txt"),
  ]);
  const nodes = await runStoryClient({ script, guide });
  assert.equal(nodes.get("#story-guide-output").textContent, guide);
  assert.match(nodes.get("#story-guide-status").textContent, /Loaded 68 source lines/);
  assert.match(script, /createTextNode/);
  assert.doesNotMatch(script, /\.innerHTML\s*=/);
});

test("untrusted-looking guide text stays literal while code tokens receive highlighting", async () => {
  const script = await readProjectFile("../public/story.js");
  const guide = "## <img src=x onerror=alert(1)>\n- Run `npm test`";
  const nodes = await runStoryClient({ script, guide });
  const output = nodes.get("#story-guide-output");
  assert.equal(output.textContent, guide);
  const classes = [];
  const collectClasses = (node) => {
    if (node.className) classes.push(node.className);
    for (const child of node.children ?? []) collectClasses(child);
  };
  collectClasses(output);
  assert.ok(classes.includes("story-code-token"));
  assert.ok(classes.includes("story-markdown-token"));
});