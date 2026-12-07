import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { loadDataset } from "../src/data.mjs";
import { createSandboxServer } from "../src/server.mjs";

const legalPages = ["how-to-use", "license", "privacy", "terms", "credits", "contact"];
const appPages = ["index", "simulator", "teams", "replay", "scenario", "story"];
const readPublicFile = (name) => readFile(new URL(`../public/${name}`, import.meta.url), "utf8");

let server;
let baseUrl;

before(async () => {
  const dataset = await loadDataset(new URL("../src/fixture-multi.json", import.meta.url));
  server = createSandboxServer(dataset);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("all six legal pages return HTTP 200 on clean and .html routes", async () => {
  for (const page of legalPages) {
    const source = await readPublicFile(`${page}.html`);
    for (const path of [`/${page}`, `/${page}.html`]) {
      const response = await fetch(`${baseUrl}${path}`);
      assert.equal(response.status, 200, `${path} should return 200`);
      assert.match(response.headers.get("content-type"), /^text\/html/);
      assert.equal(await response.text(), source);
    }
  }
});

test("legal page routes are registered for the local server and Vercel", async () => {
  const [serverSource, vercel] = await Promise.all([
    readFile(new URL("../src/server.mjs", import.meta.url), "utf8"),
    readFile(new URL("../vercel.json", import.meta.url), "utf8"),
  ]);
  const { rewrites } = JSON.parse(vercel);
  for (const page of legalPages) {
    assert.ok(serverSource.includes(`["/${page}", ["${page}.html"`), `server should route /${page}`);
    assert.ok(serverSource.includes(`["/${page}.html", ["${page}.html"`), `server should route /${page}.html`);
    assert.ok(rewrites.some(({ source, destination }) => source === `/${page}` && destination === `/${page}.html`), `vercel.json should rewrite /${page}`);
  }
});

test("legal pages share one navbar and footer layout", async () => {
  const sources = await Promise.all(legalPages.map((page) => readPublicFile(`${page}.html`)));
  const block = (source, pattern) => {
    const match = source.match(pattern);
    assert.ok(match, `layout block ${pattern} should exist`);
    return match[0].replaceAll(' aria-current="page"', "");
  };
  const headers = sources.map((source) => block(source, /<header class="topbar">[\s\S]*?<\/header>/));
  const navs = sources.map((source) => block(source, /<nav class="top-nav"[\s\S]*?<\/nav>/));
  const footers = sources.map((source) => block(source, /<footer class="site-footer">[\s\S]*?<\/footer>/));
  for (const blocks of [headers, navs, footers]) assert.equal(new Set(blocks).size, 1);
  for (const route of ["/", "/simulator", "/teams", "/replay", "/scenario", "/story"]) {
    assert.ok(navs[0].includes(`href="${route}" class="nav-link"`), `navbar should link ${route}`);
  }
  for (const [index, page] of legalPages.entries()) {
    assert.ok(sources[index].includes(`<a href="/${page}" aria-current="page">`), `${page} should mark itself current`);
    assert.equal(sources[index].match(/aria-current="page"/g).length, 1);
    assert.match(sources[index], /<link rel="stylesheet" href="\/styles\.css">/);
    assert.doesNotMatch(sources[index], /<script|\sstyle=/, "legal pages must stay within the no-inline CSP");
  }
});

test("privacy and license pages carry the required statements", async () => {
  const [privacy, license, repositoryLegal] = await Promise.all([
    readPublicFile("privacy.html"),
    readPublicFile("license.html"),
    readFile(new URL("../LEGAL.md", import.meta.url), "utf8"),
  ]);
  assert.ok(privacy.includes("All GRID file processing happens locally in your browser. No files are uploaded."));
  assert.match(license, /MIT License/);
  assert.match(license, /Permission is hereby granted, free of charge, to any person obtaining a copy/);
  assert.match(license, /THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND/);
  assert.match(license, /Riot Games/);
  assert.match(license, /Data Dragon/);
  assert.match(license, /not endorsed by Riot Games/);
  assert.match(license, /GRID eSports GmbH/);
  assert.match(license, /Cloud9 Esports, Inc\./);
  assert.match(license, /<strong>not<\/strong> covered by the MIT License/);
  assert.match(repositoryLegal, /not endorsed by Riot Games/);
});

test("every app page footer links to all six legal pages", async () => {
  for (const page of appPages) {
    const source = await readPublicFile(`${page}.html`);
    const footer = source.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? "";
    assert.match(footer, /<nav class="legal-links" aria-label="Legal and information">/, `${page}.html footer should include legal links`);
    for (const legalPage of legalPages) {
      assert.ok(footer.includes(`<a href="/${legalPage}">`), `${page}.html footer should link /${legalPage}`);
    }
  }
});
