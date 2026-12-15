import functions from "./skill/functions.json" with { type: "json" };
import type { Review } from "../../generated/bindings";

export type Call = { name: keyof typeof functions; args: Record<string, string> };
export type Plan =
  | { kind: "display"; show: () => void }
  | { kind: "change"; title: string; details: string[]; apply: () => Promise<unknown> };

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function parseCall(value: unknown): Call {
  const invalid = new Error("操作を特定できません。対象と操作を一つずつ話してください。");
  if (!object(value) || Object.keys(value).length !== 2) throw invalid;
  const { name, args } = value;
  if (typeof name !== "string" || !Object.hasOwn(functions, name) || !object(args)) throw invalid;
  const key = name as Call["name"];
  const { required, optional } = functions[key];
  const fields = [...required, ...optional];
  const result: Record<string, string> = {};
  for (const [field, input] of Object.entries(args)) {
    if (!fields.includes(field)) throw invalid;
    if (input === null) continue;
    if (typeof input !== "string") throw invalid;
    result[field] = input.trim();
  }
  for (const field of required) {
    if (!Object.hasOwn(result, field) || (!result[field] && field !== "query")) throw invalid;
  }
  return { name: key, args: result };
}

export function pick<T>(ref: string, rows: T[], title: (row: T) => string, current?: T): T {
  let match: T | undefined;
  if (ref === "current") match = current;
  else if (/^@[1-9]\d*$/.test(ref)) match = rows[Number(ref.slice(1)) - 1];
  else {
    const matches = rows.filter((row) =>
      /^#[1-9]\d*$/.test(ref) && object(row) && "id" in row
        ? "#" + row.id === ref
        : title(row) === ref,
    );
    if (matches.length > 1) throw new Error("同じ名前が複数あります。番号で指定してください。");
    match = matches[0];
  }
  if (match === undefined) throw new Error("対象が見つかりません。名前や番号を確認してください。");
  return match;
}

export function option<K extends string>(options: Record<K, string>, value: string) {
  if (!Object.hasOwn(options, value))
    throw new Error("指定できない値です。内容を確認してください。");
  return value as K;
}

export function reviewAnswer(row: Review, args: Call["args"]) {
  if (row.answered_at) throw new Error("この確認事項にはすでに回答があります。");
  let answer = args.answer;
  const decisions = { approve: "承認", return: "差し戻し" };
  if (row.kind === "choice") answer = pick(answer, row.options ?? [], (s) => s);
  const label = row.kind === "approval" ? decisions[option(decisions, answer)] : answer;
  return { label, body: { id: row.id, answer, reason: args.reason } };
}
