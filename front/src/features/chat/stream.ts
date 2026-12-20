import { blockStream, type Block } from "../../interactive/blocks.ts";

export type Message = { role: "user" | "assistant"; text: string };

// Keep whole question/answer pairs. The wire limit includes JSON escaping.
export function requestBody(history: Message[], text: string) {
  const messages = [...history.slice(-20), { role: "user", text }];
  for (;;) {
    const body = JSON.stringify({ messages });
    if (new TextEncoder().encode(body).length <= 256 * 1024) return body;
    if (messages.length === 1) throw new Error("メッセージを短くしてください。");
    messages.splice(0, 2);
  }
}

// Transport records and generated UI lines can both span arbitrary UTF-8 chunks.
export async function readReply(response: Response, append: (blocks: Block[]) => void) {
  if (!response.ok) throw new Error((await response.text()).trim() || "チャットに接続できません。");
  if (!response.body) throw new Error("回答を受け取れませんでした。");
  const read = blockStream();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let reply = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error("回答の途中で接続が切れました。");
      const lines = (pending + chunk.value).split("\n");
      pending = lines.pop()!;
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.error) throw new Error(event.error);
        if (event.done === true) {
          const last = read("", true);
          if (last.length) append(last);
          return reply;
        }
        if (typeof event.delta !== "string") throw new Error("回答の形式を読み取れません。");
        const blocks = read(event.delta);
        reply += event.delta;
        if (blocks.length) append(blocks);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}
