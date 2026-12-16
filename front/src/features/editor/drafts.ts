import { createSignal } from "solid-js";
import type { Attachments } from "../body/attachments";
import type { Draft } from "../../app/workspace";

type LocalDraft = {
  id: string;
  issue: string;
  updated: number;
  version?: number;
  title: string;
  body: string;
  images: [string, File][];
};

let connection: Promise<IDBDatabase> | undefined;
function database() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("kifu-drafts", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("drafts", { keyPath: "id" }).createIndex("issue", "issue");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

export async function transaction<T>(run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction("drafts", "readwrite");
    const req = run(tx.objectStore("drafts"));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}

export function useDrafts(item: Draft, mode: string, attachments: Attachments, resumeId?: string) {
  const issue = mode + ":" + (item.id ?? "new");
  const id = resumeId ?? crypto.randomUUID();
  const [previous, setPrevious] = createSignal<LocalDraft[]>([]);
  const [status, setStatus] = createSignal("");
  let restored: LocalDraft | undefined;
  function removeIfUnchanged(store: IDBObjectStore, row: LocalDraft) {
    const read = store.get(row.id);
    read.onsuccess = () => {
      if (read.result?.updated === row.updated) store.delete(row.id);
    };
    return read;
  }
  let revision = resumeId ? 1 : 0;
  function failed() {
    setStatus("下書きを保存できません。閉じる前に本文をコピーしてください。");
  }
  if (item.kind === "issue") {
    transaction<LocalDraft[]>((store) => store.index("issue").getAll(issue))
      .then((rows) =>
        setPrevious(rows.filter((row) => row.id !== id).sort((a, b) => b.updated - a.updated)),
      )
      .catch(failed);
  }
  function save(form: HTMLFormElement) {
    if (item.kind !== "issue") return;
    const title = form.querySelector<HTMLInputElement>("#item-title")!.value;
    const body = form.querySelector<HTMLTextAreaElement>("#body")!.value;
    const current = ++revision;
    const draft: LocalDraft = {
      title,
      body,
      id,
      issue,
      updated: Date.now(),
      version: item.version,
      images: attachments.files(body),
    };
    setStatus("下書きを保存中…");
    const original = restored;
    transaction((store) => {
      if (original) removeIfUnchanged(store, original);
      return store.put(draft);
    })
      .then(() => {
        if (original === restored) restored = undefined;
        if (current === revision) setStatus("タイトルと本文を下書き保存しました");
      })
      .catch(failed);
  }
  function remove(entry: LocalDraft) {
    return transaction((store) => removeIfUnchanged(store, entry))
      .then(() => setPrevious((rows) => rows.filter((row) => row.id !== entry.id)))
      .catch(failed);
  }
  function recover(row: LocalDraft, form: HTMLFormElement) {
    const title = form.querySelector<HTMLInputElement>("#item-title")!;
    const body = form.querySelector<HTMLTextAreaElement>("#body")!;
    if (
      (row.version !== item.version || revision > 0) &&
      !window.confirm(
        "現在のタイトルと本文を下書きで置き換えますか？ 保存するまでは元のイシューに反映されません。",
      )
    )
      return;
    attachments.restore(row.images);
    title.value = row.title;
    body.value = row.body;
    restored = row;
    setPrevious((rows) => rows.filter((d) => d.id !== row.id));
    body.dispatchEvent(new Event("input", { bubbles: true }));
    body.focus();
  }
  function clear() {
    if (!revision) return;
    revision++;
    void transaction((store) => store.delete(id)).catch(failed);
  }
  return { id, previous, status, save, recover, remove, clear };
}
