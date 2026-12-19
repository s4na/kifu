import functions from "./skill/functions.json" with { type: "json" };
import {
  hierarchy,
  verifyHierarchy,
  type Branch,
  type Placement,
  type TreeItem,
} from "./hierarchy";
import type { Item, Review } from "../../generated/bindings";

export type Call = {
  name: keyof typeof functions;
  args: Record<string, string>;
  newParent?: TreeItem;
};
export type Change = {
  kind: "change";
  title: string;
  details: string[];
  fields: string[];
  placement?: Placement;
  newTitle?: string;
  item?: Pick<Item, "id" | "version" | "kind">;
  apply: (versions?: Map<number, number>) => Promise<unknown>;
};
type Display = { kind: "display"; show: () => void };
export type Plan = Display | Change;
export type Program = {
  kind: "program";
  steps: Change[];
  hierarchy: Branch[];
  code: string;
  apply: (progress: (completed: number) => void) => Promise<void>;
};

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function parseCall(value: unknown): Call {
  const invalid = new Error("操作を特定できません。対象と操作を具体的に話してください。");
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

// A program is a flat list of Kifu calls. Resolve all targets before exposing
// the approval button. Only local plans can read the UI or perform a write.
export async function prepareProgram(
  value: unknown,
  prepare: (call: Call) => Plan | Promise<Plan>,
  signal?: AbortSignal,
): Promise<Display | Program> {
  if (!Array.isArray(value) || !value.length)
    throw new Error("操作を特定できません。対象と操作を具体的に話してください。");
  const calls = value.map(parseCall);
  const steps: Change[] = [];
  const fields = new Set<string>();
  const versions = new Map<number, number>();
  for (const call of calls) {
    signal?.throwIfAborted();
    const { parent, target } = call.args;
    let newParent: TreeItem | undefined;
    if (parent?.startsWith("$")) {
      if (
        /^\$[1-9]\d*$/.test(parent) &&
        (call.name === "create_item" || call.name === "update_item")
      )
        newParent = steps[Number(parent.slice(1)) - 1]?.placement?.child;
      if (!newParent || newParent.id) throw new Error("先に作成する親を指定してください。");
    }
    if (target?.startsWith("$")) throw new Error("新規項目は親としてのみ指定できます。");
    const step = await prepare(newParent ? { ...call, newParent } : call);
    if (step.kind === "display") {
      if (calls.length !== 1) throw new Error("表示や検索は単独で指示してください。");
      return step;
    }
    for (const field of step.fields) {
      if (fields.has(field))
        throw new Error("同じ項目に対する変更が重複しています。変更する値を一つに絞ってください。");
      fields.add(field);
    }
    if (step.item) {
      const { id, version } = step.item;
      if (versions.has(id) && versions.get(id) !== version)
        throw new Error("確認中に対象が更新されました。もう一度お試しください。");
      versions.set(id, version);
    }
    if (step.placement && !step.placement.child.id)
      step.placement.child.ref = "$" + (steps.length + 1);
    steps.push(step);
  }
  const preview = await hierarchy(steps, { signal });
  let started = false;
  return {
    kind: "program",
    steps,
    hierarchy: preview,
    code: "[\n  " + calls.map((call) => JSON.stringify(call)).join(",\n  ") + "\n]",
    async apply(progress) {
      if (started) throw new Error("この操作はすでに実行されています。");
      started = true;
      await verifyHierarchy(steps, preview);
      for (const [index, step] of steps.entries()) {
        await step.apply(versions);
        progress(index + 1);
      }
    },
  };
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
