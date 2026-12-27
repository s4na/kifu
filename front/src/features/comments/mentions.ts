import type { Config } from "../../generated/bindings";
import { searchKey } from "../people/search.ts";

type Target = { id: string; name: string; detail: string; user?: boolean };
export function mentionTargets(directory: Config["directory"]) {
  const targets = new Map<string, Target>();
  for (const team of directory?.teams ?? [])
    targets.set("@{team:" + team.id + "}", { id: team.id, name: team.name, detail: "チーム" });
  for (const group of directory?.groups ?? [])
    targets.set("@{group:" + group.id + "}", {
      id: group.id,
      name: group.name,
      detail: "グループ",
    });
  for (const user of directory?.users ?? [])
    targets.set("@{user:" + user.id + "}", {
      id: user.id,
      name: user.nickname,
      detail: user.email || user.id,
      user: true,
    });
  return targets;
}

export function mentionQuery(text: string, cursor: number) {
  const match = /(?:^|\s)@([^\s@{}]*)$/.exec(text.slice(0, cursor));
  return match && { term: searchKey(match[1]), start: cursor - match[1].length - 1, end: cursor };
}

export function withRecipients(tokens: string[], text: string) {
  return tokens.length ? tokens.join(" ") + "\n" + text : text;
}

// The detail page restores a draft from the same plain text sent to the server.
export function readDraft(text: string, targets: ReadonlyMap<string, Target>) {
  const end = text.indexOf("\n");
  if (end > 0) {
    const tokens = text.slice(0, end).split(" ");
    if (tokens.every((t) => targets.has(t))) return { tokens, body: text.slice(end + 1) };
  }
  return { tokens: [], body: text };
}

export function mentionParts(text: string, targets: ReadonlyMap<string, Target>) {
  if (!targets.size || !text.includes("@{")) return [text];
  return text
    .split(/(@\{(?:user|group|team):[a-zA-Z0-9_.:-]{1,128}\})/)
    .filter(Boolean)
    .map((part) => targets.get(part) ?? part);
}
