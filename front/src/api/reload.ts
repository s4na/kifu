// The server can disappear briefly while Docker rebinds the same port.
export function watchReload(beforeReload = () => {}) {
  let generation = "";
  const editing = () =>
    Boolean(
      document.querySelector(
        "dialog:modal, [data-detail-editor]:focus-within, [data-detail-editor][data-edited], dialog[open]:focus-within, [data-view-options] input, [data-dragging]",
      ),
    );
  function notifyEdit() {
    if (editing()) {
      void fetch("/api/reload", { method: "POST" }).catch(() => {});
    }
  }
  document.addEventListener("focusin", notifyEdit);
  async function poll() {
    try {
      const response = await fetch("/api/reload", {
        method: editing() ? "POST" : "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      });
      if (response.status === 204 || response.status === 404) {
        document.removeEventListener("focusin", notifyEdit);
        return;
      }
      if (response.ok) {
        const state = await response.json();
        generation ||= state.generation;
        if (generation !== state.generation && !editing()) {
          beforeReload();
          location.reload();
          return;
        }
      }
    } catch {
      // Retry after a restart or a temporary loss of connectivity.
    }
    window.setTimeout(poll, 1500);
  }
  void poll();
}
