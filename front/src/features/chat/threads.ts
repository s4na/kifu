import type { Config } from "../../generated/bindings";
import type { Message } from "./stream";

export type Summary = { id: string; title: string; updated: number; count: number };
export type Thread = { id: string; messages: Message[]; saved: number };

export function newThread(): Thread {
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
  return { id, messages: [], saved: 0 };
}

// The history picker reads only summaries, never every generated surface.
export function threadStore(config: Pick<Config, "mode" | "workspace" | "me">) {
  const owner = JSON.stringify([config.mode, config.workspace, config.me ?? null]);
  let database: Promise<IDBDatabase> | undefined;
  function open() {
    return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("kifu-chat", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("threads").createIndex("owner", "owner");
        request.result.createObjectStore("messages");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }));
  }

  async function run<T>(
    mode: IDBTransactionMode,
    start: (rows: IDBObjectStore, messages: IDBObjectStore) => IDBRequest<T>,
  ) {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(["threads", "messages"], mode);
      const request = start(tx.objectStore("threads"), tx.objectStore("messages"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  return {
    async list(): Promise<Summary[]> {
      const rows = await run<Summary[]>("readonly", (rows) => rows.index("owner").getAll(owner));
      return rows.sort((a, b) => b.updated - a.updated);
    },
    async load(id: string): Promise<Thread> {
      const messages = await run<Message[] | undefined>("readonly", (_, store) =>
        store.get([owner, id]),
      );
      if (!messages) throw new Error("スレッドが見つかりません。");
      return { id, messages, saved: messages.length / 2 };
    },
    async save(thread: Thread) {
      const { id, messages } = thread;
      const key = [owner, id];
      const count = messages.length / 2;
      await run("readwrite", (rows, store) => {
        const read = rows.get(key);
        read.onsuccess = () => {
          // Never overwrite a newer reply or resurrect a deletion from another tab.
          if ((read.result?.count ?? 0) !== thread.saved) {
            rows.transaction.abort();
            return;
          }
          rows.put(
            { owner, id, count, updated: Date.now(), title: messages[0].text.slice(0, 160) },
            key,
          );
          store.put(messages, key);
        };
        return read;
      });
      thread.saved = count;
    },
    async remove(row: Summary) {
      const key = [owner, row.id];
      await run("readwrite", (rows, store) => {
        const read = rows.get(key);
        read.onsuccess = () => {
          if (read.result && read.result.count !== row.count) {
            rows.transaction.abort();
            return;
          }
          rows.delete(key);
          store.delete(key);
        };
        return read;
      });
    },
  };
}
