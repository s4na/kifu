// Pages stores the SQLite snapshot and drafts together so reset is atomic.
export function openStorage(pages: boolean) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(pages ? "kifu-pages" : "kifu-drafts", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("drafts", { keyPath: "id" }).createIndex("issue", "issue");
      if (pages) request.result.createObjectStore("workspace");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
