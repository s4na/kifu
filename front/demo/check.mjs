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
