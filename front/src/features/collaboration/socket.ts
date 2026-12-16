export type Member = { name: string; cursor?: number };
type Events = {
  show(people: Iterable<Member>): void;
  validate(data: ArrayBuffer): void;
  sync(ws: WebSocket): void;
  retry(): void;
  fail(): void;
};

export function openSocket(session: string, events: Events) {
  const members = new Map<string, Member>();
  let socket: WebSocket | undefined;
  let stopped = false,
    ready = false,
    attempts = 0,
    timer = 0;
  function dial() {
    if (stopped) return;
    const url = new URL("/api/collaboration/socket", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(url);
    socket = ws;
    ws.binaryType = "arraybuffer";
    timer = window.setTimeout(() => ws.close(), 10000);
    ws.onopen = () => {
      if (!stopped) ws.send(session);
    };
    ws.onmessage = ({ data }) => {
      if (stopped) return;
      try {
        if (data instanceof ArrayBuffer) {
          if (!ready || !data.byteLength || data.byteLength > 49152) throw Error("update");
          events.validate(data);
          return;
        }
        const msg = JSON.parse(data);
        if (msg.peers) {
          window.clearTimeout(timer);
          ready = true;
          const previous = new Map(members);
          members.clear();
          for (const [id, name] of Object.entries<string>(msg.peers)) {
            members.set(id, { name, cursor: previous.get(id)?.cursor });
          }
          if (msg.sync && members.size) events.sync(ws);
        } else {
          const member = members.get(msg.from);
          if (!member || !/^\d{1,6}$/.test(msg.cursor)) throw Error("cursor");
          member.cursor = Number(msg.cursor);
        }
        events.show(members.values());
      } catch {
        events.fail();
      }
    };
    const started = Date.now();
    ws.onclose = () => {
      if (stopped) return;
      if (ready && Date.now() - started > 30000) attempts = 0;
      ready = false;
      members.clear();
      window.clearTimeout(timer);
      if (++attempts > 3) {
        events.fail();
        return;
      }
      events.retry();
      timer = window.setTimeout(dial, 1000 * attempts);
    };
  }
  dial();
  return {
    channel: () => (ready && members.size ? socket : undefined),
    close() {
      stopped = true;
      window.clearTimeout(timer);
      socket?.close();
    },
  };
}
