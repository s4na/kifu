import ui from "../../design/components.module.css";
import voice from "./Voice.module.css";
import { createSignal } from "solid-js";
import { Action, Icon } from "../../design/ui";

type Recording = {
  controller: AbortController;
  stream: MediaStream | null;
  context: AudioContext | null;
  recorder: MediaRecorder | null;
  limit: number;
  timer: number;
};
type Field = HTMLInputElement | HTMLTextAreaElement;
// Decode browser-specific containers locally and send mono PCM16 only.
async function pcm(blob: Blob) {
  const audio = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(
    await blob.arrayBuffer(),
  );
  const samples = audio.getChannelData(0).subarray(0, 60 * 24000);
  return Int16Array.from(samples, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767));
}

export function Voice(props: { label: string }) {
  const [phase, setPhase] = createSignal<
      "" | "permission" | "record" | "busy" | "review" | "error"
    >(""),
    [error, setError] = createSignal("");
  let popup: HTMLDialogElement,
    preview: HTMLTextAreaElement,
    target: Field,
    session: Recording | null = null;
  function cleanup() {
    if (!session) return;
    const s = session;
    session = null;
    clearTimeout(s.limit);
    clearInterval(s.timer);
    s.controller.abort();
    s.stream?.getTracks().forEach((track) => track.stop());
    s.context?.close();
  }
  function cancel() {
    cleanup();
    popup.close();
    setPhase("");
    target?.focus();
  }
  function fail(s: Recording, message: string) {
    if (session !== s) return;
    cleanup();
    setError(message);
    setPhase("error");
  }
  async function transcribe(s: Recording, blob: Blob) {
    if (session !== s) return;
    s.stream?.getTracks().forEach((track) => track.stop());
    clearTimeout(s.limit);
    clearInterval(s.timer);
    setPhase("busy");
    try {
      const body = await pcm(blob);
      if (session !== s) return;
      const response = await fetch("/api/voice", {
        method: "POST",
        headers: { "Content-Type": "audio/pcm" },
        body,
        signal: s.controller.signal,
      });
      if (session !== s) return;
      if (!response.ok) return fail(s, await response.text());
      const result = await response.json();
      if (session !== s) return;
      if (!result.text) return fail(s, result.error || "音声を聞き取れませんでした。");
      cleanup();
      setPhase("review");
      preview.value = result.text;
      requestAnimationFrame(() => preview.focus());
    } catch {
      fail(s, "文字起こしに失敗しました。");
    }
  }
  function stop() {
    if (session?.recorder?.state === "recording") session.recorder.stop();
  }
  async function start(e: MouseEvent & { currentTarget: HTMLButtonElement }) {
    const field = e.currentTarget.parentElement?.querySelector<Field>("input[type=text],textarea");
    if (!field) return;
    target = field;
    const s: Recording = {
      controller: new AbortController(),
      stream: null,
      context: null,
      recorder: null,
      limit: 0,
      timer: 0,
    };
    session = s;
    preview.value = "";
    setError("");
    setPhase("permission");
    popup.showModal();
    try {
      s.context = new AudioContext();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (session !== s) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      s.stream = stream;
      const analyser = s.context.createAnalyser();
      s.context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let lastSound = 0;
      s.recorder = new MediaRecorder(stream);
      s.recorder.ondataavailable = (e) => transcribe(s, e.data);
      s.recorder.onerror = () => fail(s, "録音に失敗しました。");
      s.recorder.start();
      setPhase("record");
      s.limit = window.setTimeout(stop, 60000);
      s.timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        if (samples.some((x) => Math.abs(x) > 0.035)) lastSound = Date.now();
        if (lastSound && Date.now() - lastSound > 1600) stop();
      }, 100);
    } catch {
      fail(s, "マイクを使えません。ブラウザでマイクの使用が許可されているか確認してください。");
    }
  }
  function accept() {
    if (!preview.value.trim()) return;
    target.setRangeText(preview.value, target.selectionStart ?? 0, target.selectionEnd ?? 0, "end");
    target.dispatchEvent(new Event("input", { bubbles: true }));
    cancel();
  }
  return (
    <>
      <Action
        icon="mic"
        class={voice.microphone}
        label={props.label + "を音声入力"}
        onClick={start}
      />
      <dialog
        ref={(el) => {
          popup = el;
        }}
        class={voice.voice}
        aria-label="音声入力"
        onCancel={(e) => {
          e.preventDefault();
          cancel();
        }}
      >
        <h2>
          <Icon name="mic" size={20} /> 音声入力
        </h2>
        <p role="status">
          {
            {
              "": "",
              permission: "マイクを準備しています…",
              record: "録音中です。話し終わると録音が自動で止まります。",
              busy: "Codex で文字起こし中…",
              review: "内容を確認し、Enter キーで入力欄に反映してください。",
              error: error(),
            }[phase()]
          }
        </p>
        <textarea
          aria-label="文字起こし"
          ref={(el) => {
            preview = el;
          }}
          rows={4}
          hidden={phase() !== "review"}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.isComposing && !e.shiftKey) {
              e.preventDefault();
              accept();
            }
          }}
        />
        <small>録音は最長60秒です。録音後に音声が Codex に送信されます。</small>
        <div class={ui.bar}>
          <Action onClick={cancel}>キャンセル</Action>
          {phase() === "record" && (
            <Action variant="primary" onClick={stop}>
              録音を停止
            </Action>
          )}
          {phase() === "review" && (
            <Action variant="primary" onClick={accept}>
              入力欄に反映
            </Action>
          )}
        </div>
      </dialog>
    </>
  );
}
