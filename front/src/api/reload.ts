// The server can disappear briefly while Docker rebinds the same port.
export function watchReload(changed?: (version: string) => void) {
  let generation = "";
  const editing = () =>
    Boolean(
      document.querySelector(
        "dialog:modal, [data-sharing], [data-detail-editor]:focus-within, [data-edited], [data-mode=chat] textarea:valid, dialog[open]:focus-within, [data-view-options] input, [data-dragging]",
      ),
    );
  function notifyEdit() {
    if (editing()) {
      void fetch("/api/reload", { method: "POST" }).catch(() => {});
    }
  }
  document.addEventListener("focusin", notifyEdit);
  let stopped = false;
  async function poll() {
    if (stopped) return;
    try {
      const response = await fetch(changed ? "/api/reload?data" : "/api/reload", {
        method: editing() && location.protocol === "http:" ? "POST" : "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      });
      if (stopped) return;
      if (response.status === 204 || response.status === 404) {
        document.removeEventListener("focusin", notifyEdit);
        return;
      }
      if (response.ok) {
        const state = await response.json();
        generation ||= state.generation;
        if (generation !== state.generation && !editing()) {
          location.reload();
          return;
        }
        if (state.dataVersion) changed?.(state.dataVersion);
      }
    } catch {
      // Retry after a restart or a temporary loss of connectivity.
    }
    window.setTimeout(poll, 1000);
  }
  void poll();
  return () => {
    stopped = true;
    document.removeEventListener("focusin", notifyEdit);
  };
}
