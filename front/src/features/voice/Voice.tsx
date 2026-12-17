import { localDictation } from "./local";
import captureURL from "./capture.js?url&no-inline";
import { dictation } from "./dictation";
import {
  connectVoice,
  browserDictation,
  availability,
  voiceFailed,
  activeField,
  canUseFloating,
} from "./availability";
import ui from "../../design/components.module.css";
import voice from "./Voice.module.css";
import { ConflictError, message } from "../../api/client";
import { parseCall, type Call, type Plan } from "./call";
import { createSignal, onCleanup } from "solid-js";
import { Action, Icon } from "../../design/ui";

type Recording = {
  local?: Awaited<ReturnType<typeof localDictation>>;
  controller: AbortController;
  stream: MediaStream | null;
  context: AudioContext | null;
  recorder: MediaRecorder | null;
  finish?: (commit: boolean) => void;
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

type Change = Extract<Plan, { kind: "change" }>;
export function Voice(props: {
  label: string;
  command?: (call: Call) => Plan | Promise<Plan>;
  disabled?: boolean;
  changed?: () => void;
  onConflict?: (error: ConflictError) => void;
}) {
  const needsCheck = () =>
    !browserDictation && (!availability().ready || (!!props.command && !canUseFloating()));
  const [standalone, setStandalone] = createSignal(false);
  const [isCommand, setIsCommand] = createSignal(!!props.command);
  const [proposal, setProposal] = createSignal<Change>();
  const [transcript, setTranscript] = createSignal("");
  const [phase, setPhase] = createSignal<
      | ""
      | "connecting"
      | "offer"
      | "loading"
      | "permission"
      | "record"
      | "busy"
      | "review"
      | "confirm"
      | "applying"
      | "error"
    >(""),
    [error, setError] = createSignal("");
  let popup: HTMLDialogElement,
    preview!: HTMLTextAreaElement,
    target: Field | undefined,
    session: Recording | null = null,
    applying = false;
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
  onCleanup(cleanup);
  function cancel() {
    if (applying) return;
    setProposal(undefined);
    setTranscript("");
    cleanup();
    popup.close();
    setPhase("");
    target?.focus();
  }
  function fail(s: Recording, message: string) {
    if (session !== s) return;
    cleanup();
    voiceFailed();
    setError(message);
    setPhase("error");
  }
  async function request(s: Recording, body: Int16Array<ArrayBuffer>, command = false) {
    const response = await fetch(command ? "/api/voice?mode=command" : "/api/voice", {
      method: "POST",
      headers: { "Content-Type": "audio/pcm" },
      body,
      signal: s.controller.signal,
    });
    if (!response.ok) throw new Error(await response.text());
    const result = await response.json();
    if (typeof result.text !== "string" || !result.text.trim())
      throw new Error(result.error || "音声を聞き取れませんでした。");
    return result as { text: string; call: unknown };
  }
  async function runCommand(s: Recording, blob: Blob) {
    if (session !== s || !props.command) return;
    s.stream?.getTracks().forEach((track) => track.stop());
    clearTimeout(s.limit);
    clearInterval(s.timer);
    setPhase("busy");
    try {
      const result = await request(s, await pcm(blob), true);
      if (session !== s) return;
      setTranscript(result.text);
      const plan = await props.command(parseCall(result.call));
      if (session !== s) return;
      if (plan.kind === "display") {
        cancel();
        plan.show();
        return;
      }
      cleanup();
      setProposal(plan);
      setPhase("confirm");
    } catch (e) {
      fail(s, message(e));
    }
  }
  async function startDictation(s: Recording, context: AudioContext, stream: MediaStream) {
    await context.audioWorklet.addModule(captureURL);
    if (session !== s) return;
    const node = new AudioWorkletNode(context, "kifu-capture", { numberOfOutputs: 0 });
    let commit = false;
    const queue = dictation(
      s.local ?? (async (audio) => (await request(s, audio)).text),
      (text) => {
        if (session !== s) return;
        preview.value += text;
        preview.scrollTop = preview.scrollHeight;
      },
      (error) => fail(s, message(error)),
      context.sampleRate,
      // Tiny can hallucinate text for short fragments cut off mid-phrase.
      s.local ? 15 : 3,
    );
    node.onprocessorerror = () => fail(s, "録音に失敗しました。");
    node.port.onmessage = async ({ data }: MessageEvent<Int16Array | null>) => {
      if (session !== s) return;
      if (data) return queue.push(data);
      stream.getTracks().forEach((track) => track.stop());
      await queue.finish();
      if (session !== s) return;
      if (!preview.value.trim()) return fail(s, "音声を聞き取れませんでした。");
      cleanup();
      if (commit) return accept();
      setPhase("review");
      requestAnimationFrame(() => {
        if (phase() === "review") {
          preview.focus();
          if (standalone()) preview.select();
        }
      });
    };
    s.finish = (insert) => {
      if (phase() !== "record") return;
      clearTimeout(s.limit);
      commit = insert;
      setPhase("busy");
      node.port.postMessage("stop");
    };
    context.createMediaStreamSource(stream).connect(node);
    setPhase("record");
    s.limit = window.setTimeout(stop, 60000);
    requestAnimationFrame(() => {
      if (session === s) preview.focus();
    });
  }
  async function apply() {
    const plan = proposal();
    if (!plan || applying || phase() !== "confirm") return;
    applying = true;
    setProposal(undefined);
    setPhase("applying");
    try {
      await plan.apply();
    } catch (e) {
      if (e instanceof ConflictError) props.onConflict?.(e);
      setError(message(e));
      setPhase("error");
      return;
    } finally {
      applying = false;
    }
    cancel();
    props.changed?.();
  }
  function stop() {
    if (session?.finish) return session.finish(false);
    if (session?.recorder?.state === "recording") session.recorder.stop();
  }
  async function start(e: MouseEvent & { currentTarget: HTMLButtonElement }) {
    if (session || props.disabled || availability().unsupported) return;
    if (props.command) {
      target = activeField();
    } else {
      const field = e.currentTarget.parentElement?.querySelector<Field>(
        "input[type=text],textarea",
      );
      if (!field) return;
      target = field;
    }
    setStandalone(browserDictation && !target);
    setIsCommand(!browserDictation && !!props.command && !target);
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
    if (browserDictation) {
      setPhase("offer");
      popup.showModal();
      return;
    }
    setPhase("connecting");
    popup.showModal();
    const status = await connectVoice();
    if (session !== s) return;
    if (
      !status.ready ||
      (props.command && !target && !status.command) ||
      document.hidden ||
      !document.hasFocus()
    ) {
      cleanup();
      setError(
        status.error ||
          (status.ready && !status.command && !target
            ? "音声操作は利用できません。入力欄で音声入力をお試しください。"
            : "録音を開始できません。もう一度マイクを押してください。"),
      );
      setPhase("error");
      return;
    }
    await record(s);
  }
  async function enableLocal() {
    const s = session;
    if (!s || phase() !== "offer") return;
    setPhase("loading");
    try {
      s.local = await localDictation(s.controller.signal);
    } catch {
      return fail(
        s,
        "Whisper を読み込めませんでした。通信環境とブラウザの空き容量を確認してください。",
      );
    }
    if (session !== s) return;
    if (document.hidden || !document.hasFocus()) return fail(s, "もう一度マイクを押してください。");
    await record(s);
  }
  async function record(s: Recording) {
    setPhase("permission");
    try {
      s.context = new AudioContext(isCommand() ? {} : { sampleRate: s.local ? 16000 : 24000 });
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (session !== s) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      s.stream = stream;
      if (!isCommand()) return await startDictation(s, s.context, stream);
      const analyser = s.context.createAnalyser();
      s.context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let lastSound = 0;
      s.recorder = new MediaRecorder(stream);
      s.recorder.ondataavailable = (e) => runCommand(s, e.data);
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
    if (!target || !preview.value.trim()) return;
    target.setRangeText(preview.value, target.selectionStart ?? 0, target.selectionEnd ?? 0, "end");
    target.dispatchEvent(new Event("input", { bubbles: true }));
    cancel();
  }
  return (
    <>
      <button
        type="button"
        data-floating={props.command ? "" : undefined}
        class={props.command ? voice.command : voice.microphone}
        disabled={props.disabled || availability().unsupported}
        aria-description={needsCheck() ? "接続を確認し、利用できれば録音を開始します" : undefined}
        aria-label={props.command ? props.label : props.label + "を音声入力"}
        title={
          availability().unsupported
            ? availability().error
            : browserDictation
              ? "ブラウザで音声入力"
              : needsCheck()
                ? "Codex への接続を確認して録音"
                : props.command
                  ? "入力欄に音声入力 / 音声で操作"
                  : props.label + "を音声入力"
        }
        onPointerDown={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
        onClick={start}
      >
        <Icon name="mic" size={props.command ? 20 : 16} />
        {needsCheck() && !availability().unsupported && (
          <span class={voice.badge} aria-hidden="true">
            ?
          </span>
        )}
      </button>
      <dialog
        ref={(el) => {
          popup = el;
        }}
        data-voice=""
        class={voice.voice}
        aria-label={isCommand() ? "音声操作" : "音声入力"}
        onCancel={(e) => {
          e.preventDefault();
          cancel();
        }}
      >
        <h2>
          <Icon name="mic" size={20} /> {isCommand() ? "音声操作" : "音声入力"}
        </h2>
        <p role="status">
          {
            {
              "": "",
              connecting: "Codex への接続を確認しています…",
              offer:
                "Codex に接続されていません。ブラウザ版の音声入力をダウンロードして使いますか？ 日本語の文字起こしに Whisper Tiny を使います。初回とキャッシュが消えたときは約 70 MB のダウンロードが必要です。",
              loading: "Whisper Tiny を準備しています。準備ができると録音が始まります…",
              permission: "マイクを準備しています…",
              record: !isCommand()
                ? "録音中です。話した内容が順に表示されます。"
                : "録音中です。話し終わると録音が自動で止まります。",
              busy: isCommand()
                ? "Codex で操作を読み取り中…"
                : browserDictation
                  ? "ブラウザで文字起こし中…"
                  : "Codex で文字起こし中…",
              confirm: "対象と変更内容を確認してください。",
              applying: "変更を保存しています…",
              review: standalone()
                ? "文字起こしをコピーしてお使いください。"
                : "内容を確認し、Enter キーで入力欄に反映してください。",
              error: error(),
            }[phase()]
          }
        </p>
        {transcript() && <p class={voice.transcript}>「{transcript()}」</p>}
        {proposal() && (
          <div class={voice.proposal}>
            <strong>{proposal()!.title}</strong>
            {proposal()!.details.map((detail) => (
              <div>{detail}</div>
            ))}
          </div>
        )}
        <textarea
          aria-label="文字起こし"
          ref={(el) => {
            preview = el;
          }}
          rows={4}
          placeholder="話し始めると、ここに文字が表示されます"
          readonly={phase() !== "review"}
          hidden={
            isCommand() ||
            !(
              ["record", "busy", "review"].includes(phase()) ||
              (phase() === "error" && !!preview?.value)
            )
          }
          onKeyDown={(e) => {
            if (!standalone() && e.key === "Enter" && !e.isComposing && !e.shiftKey) {
              e.preventDefault();
              if (phase() === "record") session?.finish?.(true);
              else if (phase() === "review" || phase() === "error") accept();
            }
          }}
        />
        {(phase() === "permission" || phase() === "record") && isCommand() && (
          <p>表示と検索はすぐに実行されます。変更する場合は、先に内容が表示されます。</p>
        )}
        <small>
          録音は最長60秒です。
          {browserDictation
            ? "音声はブラウザ内で処理され、外部には送信されません。"
            : (isCommand() ? "録音後に" : "録音中から順に") + "音声が Codex に送信されます。"}
        </small>
        <div class={ui.bar}>
          <Action disabled={phase() === "applying"} onClick={cancel}>
            {standalone() && phase() === "review" ? "閉じる" : "キャンセル"}
          </Action>
          {phase() === "offer" && (
            <Action variant="primary" onClick={enableLocal}>
              ダウンロードして使う
            </Action>
          )}
          {phase() === "confirm" && (
            <Action variant="primary" onClick={apply}>
              実行する
            </Action>
          )}
          {phase() === "record" && (
            <Action variant={isCommand() ? "primary" : undefined} onClick={stop}>
              録音を停止
            </Action>
          )}
          {phase() === "record" && !isCommand() && !standalone() && (
            <Action variant="primary" onClick={() => session?.finish?.(true)}>
              確定
            </Action>
          )}
          {!standalone() &&
            (phase() === "review" || (phase() === "error" && !isCommand() && !!preview?.value)) && (
              <Action variant="primary" onClick={accept}>
                確定
              </Action>
            )}
        </div>
      </dialog>
    </>
  );
}
