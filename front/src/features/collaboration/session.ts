import { openSocket, type Member } from "./socket";
import { connectionConfig } from "./ice";
import { sharedBody } from "./document";
import * as Y from "yjs";

type Roster = {
  id: string;
  session: string;
  relay: boolean;
  websocket: boolean;
  stun?: string;
  peers: Record<string, string>;
  messages?: { from: string; type: "offer" | "answer"; sdp: string }[] | null;
};
type Link = {
  started: number;
  pc: RTCPeerConnection;
  name: string;
  channel?: RTCDataChannel;
  cursor?: number;
};
export type Revision = { issue: number; version: number };
export function connect(
  revision: Revision,
  field: HTMLTextAreaElement,
  notice: (status: string) => void,
  closed: (reason: string) => void,
) {
  const validator = new Worker(new URL("./validate.worker.ts", import.meta.url), {
    type: "module",
  });
  const body = sharedBody(field.value);
  const peers = new Map<string, Link>();
  let socket: ReturnType<typeof openSocket> | undefined;
  let session = "",
    running = true,
    composing = false,
    applying = false;
  let timer = 0,
    cursorTimer = 0;
  const queue: Uint8Array[] = [];
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const fallback = "共同編集を終了しました。入力内容はこの画面で確認して保存できます。";
  async function signal(action: "turn"): Promise<{ iceServers: RTCIceServer[] }>;
  async function signal(action: string, to?: string, sdp?: string): Promise<Roster>;
  async function signal(action: string, to?: string, sdp?: string) {
    const response = await fetch("/api/collaboration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...revision,
        session,
        action,
        to,
        sdp,
        relayCapable: true,
        socketCapable: true,
      }),
      keepalive: action === "leave",
      signal:
        action === "leave"
          ? undefined
          : AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    });
    if (!response.ok) throw Error("signal");
    return response.json();
  }
  function stop(reason = "") {
    if (!running) return;
    running = false;
    clearTimeout(timer);
    clearTimeout(cursorTimer);
    validator.terminate();
    clearTimeout(validationTimer);
    controller.abort();
    socket?.close();
    for (const link of peers.values()) link.pc.close();
    peers.clear();
    if (session) void signal("leave").catch(() => {});
    body.doc.destroy();
    closed(reason);
  }
  function show(people?: Iterable<Member>) {
    if (!running) return;
    const members = [];
    for (const link of people ??
      [...peers.values()].filter((p) => p.channel?.readyState === "open")) {
      const prefix = field.value.slice(0, link.cursor);
      members.push(
        link.name +
          (link.cursor === undefined
            ? ""
            : "（" +
              prefix.split("\n").length +
              "行 " +
              (prefix.length - prefix.lastIndexOf("\n")) +
              "列）"),
      );
    }
    notice(members.length ? "共同編集中 · " + members.join("、") : "参加者を待っています");
  }
  function send(channel: RTCDataChannel | WebSocket, data: Uint8Array | string) {
    if (channel.readyState !== "open" && channel.readyState !== WebSocket.OPEN) return;
    try {
      if (data.length > 49152 || channel.bufferedAmount > 262144) throw Error("size");
      if (typeof data === "string") channel.send(data);
      else channel.send(data.slice().buffer);
    } catch {
      stop(fallback);
    }
  }
  body.doc.on("update", (data: Uint8Array, origin: unknown) => {
    if (origin !== "local") return;
    const ws = socket?.channel();
    if (ws) send(ws, data);
    for (const link of peers.values()) if (link.channel) send(link.channel, data);
  });
  function cursor() {
    if (cursorTimer || !running) return;
    cursorTimer = window.setTimeout(() => {
      cursorTimer = 0;
      const position = String(field.selectionStart);
      const ws = socket?.channel();
      if (ws) send(ws, position);
      for (const link of peers.values()) if (link.channel) send(link.channel, position);
    }, 180);
  }
  function input() {
    if (applying || composing || !running) return;
    if (field.value.includes("attachment:") || field.value.length > 100000) {
      stop("未保存の画像や長い本文は共有できないため、共同編集を終了しました。");
      return;
    }
    body.edit(field.value);
    cursor();
  }
  function apply(data: Uint8Array) {
    const relative = (index: number) => Y.createRelativePositionFromTypeIndex(body.text, index);
    const start = relative(field.selectionStart),
      end = relative(field.selectionEnd);
    body.receive(data);
    const next = body.text.toString();
    if (next === field.value) return;
    if (next.includes("attachment:")) throw Error("attachment");
    const absolute = (pos: Y.RelativePosition) =>
      Y.createAbsolutePositionFromRelativePosition(pos, body.doc)?.index ?? next.length;
    applying = true;
    const scroll = field.scrollTop;
    field.value = next;
    field.setSelectionRange(absolute(start), absolute(end));
    field.scrollTop = scroll;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    applying = false;
  }
  field.addEventListener("input", input, options);
  field.addEventListener("selectionchange", cursor, options);
  field.addEventListener(
    "compositionstart",
    () => {
      composing = true;
    },
    options,
  );
  field.addEventListener(
    "compositionend",
    () => {
      composing = false;
      input();
      try {
        if (running) for (const data of queue.splice(0)) apply(data);
      } catch {
        stop(fallback);
      }
    },
    options,
  );
  window.addEventListener("pagehide", () => stop(), options);
  let pending = 0,
    validationTimer = 0;
  validator.onerror = () => stop(fallback);
  validator.onmessage = ({ data }) => {
    if (!running) return;
    if (!--pending) {
      clearTimeout(validationTimer);
      validationTimer = 0;
    }
    try {
      if (!(data instanceof Uint8Array)) throw Error("update");
      if (composing) {
        if (queue.length >= 100) throw Error("queue");
        queue.push(data);
      } else apply(data);
    } catch {
      stop(fallback);
    }
  };
  function validate(data: ArrayBuffer) {
    if (++pending > 100) throw Error("queue");
    if (!validationTimer) validationTimer = window.setTimeout(() => stop(fallback), 5000);
    validator.postMessage(data, [data]);
  }
  function bind(link: Link, ch: RTCDataChannel) {
    if (link.channel || ch.label !== "body") {
      ch.close();
      return;
    }
    link.channel = ch;
    ch.binaryType = "arraybuffer";
    ch.onopen = () => {
      if (running) {
        send(ch, body.changes());
        show();
        cursor();
      }
    };
    ch.onclose = () => {
      if (running && link.pc.signalingState !== "closed") {
        link.pc.close();
        show();
      }
    };
    let since = Date.now(),
      count = 0,
      total = 0;
    ch.onmessage = ({ data }) => {
      if (!running || link.pc.connectionState === "closed") return;
      try {
        if (Date.now() - since >= 1000) {
          since = Date.now();
          count = 0;
        }
        if (++count > 100) throw Error("rate");
        if (typeof data === "string") {
          if (!/^\d{1,6}$/.test(data)) throw Error("cursor");
          link.cursor = Number(data);
          show();
          return;
        }
        if (
          !(data instanceof ArrayBuffer) ||
          data.byteLength > 49152 ||
          (total += data.byteLength) > 4194304
        )
          throw Error("size");
        validate(data);
      } catch {
        stop(fallback);
      }
    };
  }
  async function describe(pc: RTCPeerConnection, to: string) {
    await pc.setLocalDescription();
    if (pc.iceGatheringState !== "complete") {
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(resolve, 4000);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === "complete") {
            clearTimeout(timeout);
            resolve();
          }
        };
      });
    }
    if (!running || pc.signalingState === "closed") return;
    const d = pc.localDescription!;
    await signal(d.type, to, d.sdp);
  }
  const config = connectionConfig(async () => (await signal("turn")).iceServers);
  let aloneSince = Date.now();
  async function poll() {
    try {
      const roster = await signal(session ? "poll" : "join");
      session = roster.session;
      if (!running) {
        void signal("leave").catch(() => {});
        return;
      }
      if (roster.websocket) {
        const hasPeers = Object.keys(roster.peers).length > 0;
        if (hasPeers) {
          aloneSince = Date.now();
          socket ??= openSocket(session, {
            show,
            validate,
            sync(ws) {
              send(ws, body.changes());
              cursor();
            },
            retry() {
              notice("共同編集に再接続しています…");
            },
            fail() {
              stop(fallback);
            },
          });
        } else {
          socket?.close();
          socket = undefined;
          show();
          if (Date.now() - aloneSince > 120000) {
            stop("ほかの参加者がいないため待機を終了しました。");
            return;
          }
        }
        timer = window.setTimeout(poll, hasPeers ? 15000 : 3000);
        return;
      }
      for (const [id, link] of peers)
        if (!roster.peers[id]) {
          link.pc.close();
          peers.delete(id);
        }
      for (const [id, name] of Object.entries(roster.peers)) {
        if (peers.has(id)) continue;
        const settings = await config(roster.relay, roster.stun);
        if (!running) return;
        const pc = new RTCPeerConnection(settings);
        const link = { pc, name, started: Date.now() };
        peers.set(id, link);
        pc.onconnectionstatechange = () => {
          if (pc.connectionState === "failed") stop(fallback);
        };
        if (roster.id < id) {
          bind(link, pc.createDataChannel("body"));
          void describe(pc, id).catch(() => stop(fallback));
        } else pc.ondatachannel = (e) => bind(link, e.channel);
      }
      for (const msg of roster.messages ?? []) {
        const link = peers.get(msg.from);
        if (!link) continue;
        await link.pc.setRemoteDescription({ type: msg.type, sdp: msg.sdp });
        if (msg.type === "offer") await describe(link.pc, msg.from);
      }
      if (!running) return;
      // Bound fast polling when a network prevents a direct connection.
      if (
        [...peers.values()].some(
          (l) => l.channel?.readyState !== "open" && Date.now() - l.started > 30000,
        )
      ) {
        stop(fallback);
        return;
      }
      if (peers.size) aloneSince = Date.now();
      if (Date.now() - aloneSince > 120000) {
        stop("ほかの参加者がいないため待機を終了しました。");
        return;
      }
      show();
      timer = window.setTimeout(
        poll,
        [...peers.values()].some((l) => l.channel?.readyState !== "open")
          ? 1200
          : peers.size
            ? 15000
            : 3000,
      );
    } catch {
      stop(
        session
          ? fallback
          : "参加できませんでした。保存版やほかのタブの参加状況を確認してください。",
      );
    }
  }
  void poll();
  return stop;
}
