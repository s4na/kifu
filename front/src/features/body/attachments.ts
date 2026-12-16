export const formats = ["image/png", "image/jpeg", "image/webp", "image/gif"];
type Attachment = { file: File; preview: string; saved?: string };

export function createAttachments() {
  const pending = new Map<string, Attachment>();
  const controller = new AbortController();
  return {
    add(files: File[]) {
      if (files.some((f) => !formats.includes(f.type) || f.size > 10 * 1024 * 1024))
        throw new Error("10 MiB 以下の PNG・JPEG・GIF・WebP を選んでください。");
      return files
        .map((file) => {
          const key = "attachment:" + crypto.randomUUID();
          pending.set(key, { file, preview: URL.createObjectURL(file) });
          return "![画像](" + key + ")";
        })
        .join("\n");
    },
    files(body: string): [string, File][] {
      return [...pending]
        .filter(([key]) => body.includes(key))
        .map(([key, entry]) => [key, entry.file]);
    },
    restore(files: [string, File][]) {
      for (const [key, file] of files) {
        if (!pending.has(key)) pending.set(key, { file, preview: URL.createObjectURL(file) });
      }
    },
    preview(key: string) {
      return pending.get(key)?.preview;
    },
    async persist(body: string) {
      for (const [key, entry] of pending) {
        if (!body.includes(key)) continue;
        if (!entry.saved) {
          const response = await fetch("/api/images/issues", {
            method: "POST",
            body: entry.file,
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(await response.text());
          const { url }: { url: string } = await response.json();
          entry.saved = url;
        }
        body = body.replaceAll(key, entry.saved);
      }
      return body;
    },
    dispose() {
      controller.abort();
      for (const entry of pending.values()) URL.revokeObjectURL(entry.preview);
    },
  };
}
export type Attachments = ReturnType<typeof createAttachments>;
