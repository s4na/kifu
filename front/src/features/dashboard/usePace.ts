import { createEffect, createMemo, createSignal } from "solid-js";
import type { Item } from "../../generated/bindings";
import type { PaceData, Period } from "./completion";

export function usePace(items: () => Item[], date: () => string, period: () => Period) {
  const [result, setResult] = createSignal<{ pace: PaceData; url: string }>();
  const [slow, setSlow] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  const [attempt, retry] = createSignal(0);
  // Project only once per data refresh. Never clone bodies or checklists into a worker.
  const completions = createMemo(() =>
    items()
      .filter((i) => i.kind === "issue" && i.status === "done" && i.completed_at)
      .map(({ id, kind, status, completed_at }) => ({ id, kind, status, completed_at })),
  );
  createEffect(
    () => ({ rows: completions(), date: date(), period: period(), attempt: attempt() }),
    (input) => {
      let worker: Worker | undefined;
      let url: string | undefined;
      let cancelled = false;
      setSlow(false);
      setFailed(false);
      setResult(undefined);
      const timer = window.setTimeout(() => setSlow(true), 180);
      function finish() {
        clearTimeout(timer);
        worker?.terminate();
        setSlow(false);
      }
      function fail() {
        if (cancelled) return;
        finish();
        setFailed(true);
      }
      try {
        worker = new Worker(new URL("./pace.worker.ts", import.meta.url), { type: "module" });
        worker.onerror = fail;
        worker.onmessageerror = fail;
        worker.onmessage = ({ data }: MessageEvent<{ pace: PaceData; image: Blob }>) => {
          if (cancelled) return;
          finish();
          url = URL.createObjectURL(data.image);
          setResult({ pace: data.pace, url });
        };
        worker.postMessage({ items: input.rows, date: input.date, period: input.period });
      } catch {
        fail();
      }
      return () => {
        cancelled = true;
        clearTimeout(timer);
        worker?.terminate();
        if (url) URL.revokeObjectURL(url);
      };
    },
  );
  return { result, slow, failed, retry: () => retry((n) => n + 1) };
}
