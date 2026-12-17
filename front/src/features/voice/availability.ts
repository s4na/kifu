import { createSignal } from "solid-js";

type Status = { unsupported?: boolean; ready?: boolean; command?: boolean; error?: string };
const [availability, setAvailability] = createSignal<Status>({});
export { availability };
export function activeField() {
  const field = document.activeElement;
  if (
    (field instanceof HTMLTextAreaElement ||
      (field instanceof HTMLInputElement && ["text", "search"].includes(field.type))) &&
    !field.disabled &&
    !field.readOnly
  )
    return field;
}
const [focused, setFocused] = createSignal(false);
export const canUseFloating = () => availability().command || focused();

const denied = () => permission?.state === "denied";
let pending: Promise<Status> | undefined,
  timer = 0,
  permission: PermissionStatus | undefined;

export let browserDictation = false;

export function voiceFailed() {
  if (browserDictation) return;
  setAvailability({ error: "音声入力の接続を再確認しています" });
  void checkVoice();
}
function checkVoice() {
  if (pending) return;
  if (document.querySelector("dialog[data-voice][open]")) {
    clearTimeout(timer);
    timer = window.setTimeout(checkVoice, 5000);
    return;
  }
  void probe(false);
}

export function connectVoice() {
  return probe(true);
}

function probe(manual: boolean) {
  if (pending) return pending;
  clearTimeout(timer);
  pending = readStatus(manual).then((status) => {
    setAvailability(status);
    pending = undefined;
    if (!document.hidden) timer = window.setTimeout(checkVoice, status.ready ? 60000 : 10000);
    return status;
  });
  return pending;
}

async function readStatus(manual: boolean): Promise<Status> {
  if (denied()) return { error: "ブラウザでマイクの使用を許可してください。" };
  if (document.hidden || !navigator.onLine) return { error: "音声入力はオフラインです。" };
  try {
    const response = await fetch("/api/voice/status", {
      method: "POST",
      headers: manual ? { "Cache-Control": "no-cache" } : undefined,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error();
    const result: Status = await response.json();
    if (document.hidden || denied() || !navigator.onLine)
      return { error: "マイクまたは接続を確認してください。" };
    return result;
  } catch {
    return { error: "Codex に接続できません。接続を確認して、もう一度マイクを押してください。" };
  }
}

export function monitorVoice(browserOnly = false) {
  browserDictation = browserOnly;
  if (
    !navigator.mediaDevices?.getUserMedia ||
    (!browserOnly && !window.MediaRecorder) ||
    !window.AudioContext ||
    (browserOnly
      ? !window.AudioWorkletNode || !window.Worker || !window.WebAssembly
      : !window.OfflineAudioContext)
  ) {
    setAvailability({ unsupported: true, error: "このブラウザでは音声入力を利用できません" });
    return;
  }
  if (browserOnly) return;
  const track = () => setFocused(!!activeField());
  document.addEventListener("focusin", track);
  document.addEventListener("focusout", () => queueMicrotask(track));
  track();
  void checkVoice();
  navigator.permissions
    ?.query({ name: "microphone" })
    .then((p) => {
      permission = p;
      p.onchange = checkVoice;
      if (p.state === "denied") checkVoice();
    })
    .catch(() => {
      /* Some browsers only expose permission on first recording. */
    });
  for (const event of ["online", "offline", "focus", "pageshow"])
    window.addEventListener(event, checkVoice);
  document.addEventListener("visibilitychange", checkVoice);
}
