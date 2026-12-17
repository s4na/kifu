import { openStorage } from "../src/app/storage";
import "./generated/wasm_exec.js";
import wasm from "./generated/kifu.bin?url";
import initSqlJs from "sql.js";
import sqlite from "sql.js/dist/sql-wasm-browser.wasm?url";

// Pages may serve large WASM files uncompressed. Stream the compressed
// build into the compiler without keeping another full copy in memory.
async function moduleResponse() {
  const response = await fetch(wasm);
  if (!response.ok) throw new Error("アプリを読み込めませんでした。");
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip")), {
    headers: { "Content-Type": "application/wasm" },
  });
}

async function start() {
  const go = new globalThis.Go();
  const [{ instance }, SQL, storage] = await Promise.all([
    WebAssembly.instantiateStreaming(moduleResponse(), go.importObject),
    initSqlJs({ locateFile: () => sqlite }),
    openStorage(true),
  ]);
  void go.run(instance);
  return { SQL, storage };
}

// Keep the read, Go handler and write in one transaction so concurrent tabs
// cannot overwrite each other's snapshots. Acknowledge only after commit.
let generation;
function run({ SQL, storage }, { method, path, body, reset }) {
  return new Promise((resolve, reject) => {
    const tx = storage.transaction(reset ? ["workspace", "drafts"] : "workspace", "readwrite");
    const store = tx.objectStore("workspace");
    const read = store.get("demo");
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error);
    read.onsuccess = () => {
      try {
        const saved = read.result;
        if (generation && generation !== saved?.generation)
          throw new Error("別のタブでデモが初期化されました。ページを再読み込みしてください。");
        if (reset) {
          store.delete("demo");
          tx.objectStore("drafts").clear();
          result = { status: 204 };
          return;
        }
        generation = saved?.generation ?? crypto.randomUUID();
        const db = new SQL.Database(saved?.bytes);
        globalThis.kifuDB = db;
        try {
          result = globalThis.kifuRequest(method, path, body, !saved);
          if (result.error) throw new Error(result.error);
          if (!saved || db.exec("SELECT total_changes()")[0].values[0][0] > 0)
            store.put({ generation, bytes: db.export() }, "demo");
        } finally {
          db.close();
          delete globalThis.kifuDB;
        }
      } catch (error) {
        reject(error);
        tx.abort();
      }
    };
  });
}
const ready = start();
self.onmessage = async ({ data, ports }) => {
  try {
    ports[0].postMessage(await run(await ready, data));
  } catch (error) {
    ports[0].postMessage({ error: String(error) });
  }
};
