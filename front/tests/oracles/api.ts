import { readFile } from "node:fs/promises";
import initSqlJs from "sql.js";
import type { paths } from "../../src/generated/bindings";

const SQL = await initSqlJs();
const generated = new URL("../../demo/generated/", import.meta.url);
await import(new URL("wasm_exec.js", generated).href);
const runtime = globalThis as typeof globalThis & {
  Go: new () => {
    importObject: WebAssembly.Imports;
    run(instance: WebAssembly.Instance): Promise<void>;
  };
  kifuDB?: initSqlJs.Database;
  kifuRequest(
    method: string,
    path: string,
    body: string,
    reset: boolean,
  ): {
    status: number;
    body: string;
    error?: string;
  };
};
const go = new runtime.Go();
const bytes = await readFile(new URL("kifu.wasm", generated));
const { instance } = await WebAssembly.instantiate(bytes, go.importObject);
void go.run(instance);

// Go の BrowserHandler に渡す。デモの初期データや利用者の DB は読み込まない。
export function withDatabase(run: () => void) {
  const db = new SQL.Database();
  runtime.kifuDB = db;
  try {
    run();
  } finally {
    delete runtime.kifuDB;
    db.close();
  }
}

type Route = { [P in keyof paths]: paths[P] extends { post: object } ? P : never }[keyof paths];
type Input<P extends Route> = paths[P]["post"]["requestBody"]["content"]["application/json"];
type Output<P extends Route> = paths[P]["post"]["responses"][200]["content"]["application/json"];

export function request<P extends Route>(path: P, body: Input<P>) {
  const response = runtime.kifuRequest("POST", path, JSON.stringify(body), false);
  if (response.error) throw new Error(response.error);
  return response;
}

export function post<P extends Route>(path: P, body: Input<P>): Output<P> {
  const { status, body: text } = request(path, body);
  if (status !== 200) throw new Error(`${path} (${status}): ${text}`);
  return JSON.parse(text);
}

export function latestChange(id: number) {
  const change = post("/api/activity", { item_id: id }).activities?.[0];
  if (!change?.can_undo) throw new Error(`#${id} の変更を取り消せません`);
  return change.id;
}
