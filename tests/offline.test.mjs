// The app has to open with no network at all. Everything the page loads must
// be in the service worker's shell list, or the first offline restart breaks.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const sw = read("sw.js");
const shell = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/"\.\/([^"]*)"/g)].map((m) => m[1]);

test("every script module is cached for offline use", () => {
  const modules = readdirSync(new URL("../js/", import.meta.url)).filter((name) => name.endsWith(".js"));
  for (const name of modules) assert.ok(shell.includes(`js/${name}`), `js/${name} missing from sw.js`);
});

test("every local file index.html loads is cached, and every cached file exists", () => {
  const html = read("index.html");
  const refs = [...html.matchAll(/(?:src|href)="\.?\/?([^"#:]+)"/g)].map((m) => m[1]).filter((ref) => ref && !ref.startsWith("http"));
  for (const ref of refs) assert.ok(shell.includes(ref), `${ref} missing from sw.js`);
  for (const path of shell) {
    if (path === "") continue;
    assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), `${path} does not exist`);
  }
});

test("imports between modules point at files that are cached", () => {
  for (const name of readdirSync(new URL("../js/", import.meta.url)).filter((n) => n.endsWith(".js"))) {
    const source = read(`js/${name}`);
    for (const m of source.matchAll(/from "\.\/([^"]+)"/g)) {
      assert.ok(shell.includes(`js/${m[1]}`), `${name} imports ${m[1]}, which is not cached`);
    }
  }
});

test("the cache name was bumped for this release", () => {
  assert.match(sw, /const CACHE = "clearline-shell-v4"/);
});
