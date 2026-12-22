// Exercise the JS-only SQL driver and the Go application before publication.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import initSqlJs from "sql.js";
import "./generated/wasm_exec.js";

const SQL = await initSqlJs();
const go = new globalThis.Go();
const bytes = await readFile(new URL("./generated/kifu.wasm", import.meta.url));
const { instance } = await WebAssembly.instantiate(bytes, go.importObject);
void go.run(instance);

let snapshot;
function request(path, body) {
  const db = new SQL.Database(snapshot);
  globalThis.kifuDB = db;
  try {
    const result = globalThis.kifuRequest(
      body ? "POST" : "GET",
      path,
      JSON.stringify(body ?? {}),
      !snapshot,
    );
    assert.equal(result.status, 200, result.error ?? result.body);
    snapshot = db.export();
    return body ? JSON.parse(result.body) : result.body;
  } finally {
    db.close();
  }
}

assert.match(request("/"), /"screen":"dashboard"/);
const title = "Demo issue";
const { id, version } = request("/api/save", { kind: "issue", title });
request("/api/move", { id, version, status: "done" });
const { items } = request("/api/browse", { mode: "list", query: "demo issue", sort: "title" });
assert.ok(items.some((item) => item.id === id && item.status === "done"));

// SSR and subsequent /api/browse requests must use identical scopes.
function documentAt(path) {
  return JSON.parse(
    request(path).match(/<script type="application\/json" id="page">([^<]+)<\/script>/)[1],
  );
}
// Reopen a pre-upgrade browser database with stale dates and visitor edits.
const saved = new SQL.Database(snapshot);
saved.run("DROP TABLE IF EXISTS demo_day; UPDATE items SET due='2000-01-01' WHERE id=7");
snapshot = saved.export();
saved.close();
const reopened = documentAt("/");
const today = new Date();
const localDay = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
  .toISOString()
  .slice(0, 10);
assert.equal(reopened.items.find((row) => row.id === 7).due, localDay);
assert.ok(reopened.items.some((row) => row.id === id && row.status === "done"));

const project = request("/api/save", { kind: "project", title: "Demo project" });
const children = ["First", "Second", "Third"].map(
  (title) => request("/api/save", { kind: "issue", title, parent_id: project.id }).id,
);
const path = "/projects/" + project.id;
const { scope, query } = documentAt(path).current;
assert.equal(scope, "project:" + project.id);
request("/api/reorder", { scope, id: children[0], target: children[2], after: true });
const moved = [children[1], children[2], children[0]];
assert.deepEqual(documentAt(path).issues, moved);
assert.deepEqual(
  request("/api/browse", { scope, mode: "list", query }).items.map((row) => row.id),
  moved,
);
assert.deepEqual(
  request("/api/browse", { scope: "issues", mode: "list", query }).items.map((row) => row.id),
  children,
);
