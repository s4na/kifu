import { createSignal } from "solid-js";

type Status = { ready?: boolean; command?: boolean; error?: string };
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
let pending = false,
  timer = 0,
  permission: PermissionStatus | undefined;

export function voiceFailed() {
  setAvailability({ error: "音声入力の接続を再確認しています" });
  void checkVoice();
}
async function checkVoice() {
  if (pending) return;
  clearTimeout(timer);
  if (availability().ready && document.querySelector("dialog[data-voice][open]")) {
    timer = window.setTimeout(checkVoice, 5000);
    return;
  }
  if (document.hidden || !navigator.onLine || permission?.state === "denied") {
    setAvailability({
      error:
        permission?.state === "denied"
          ? "マイクの使用を許可してください"
          : "音声入力はオフラインです",
    });
    return;
  }
  pending = true;
  try {
    const response = await fetch("/api/voice/status", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error();
    const result: Status = await response.json();
    if (denied() || !navigator.onLine)
      setAvailability({ error: "マイクまたは接続を確認してください" });
    else setAvailability(result);
  } catch {
    setAvailability({ error: "音声入力に接続できません。自動で再試行します" });
  } finally {
    pending = false;
    timer = window.setTimeout(checkVoice, availability().ready ? 60000 : 10000);
  }
}

export function monitorVoice() {
  if (
    !navigator.mediaDevices?.getUserMedia ||
    !window.MediaRecorder ||
    !window.AudioContext ||
    !window.OfflineAudioContext
  ) {
    setAvailability({ error: "このブラウザでは音声入力を利用できません" });
    return;
  }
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
