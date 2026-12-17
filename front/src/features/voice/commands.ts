import { api, ConflictError, save, unwrap, update, loadItem } from "../../api/client";
import { kinds, modes, statuses } from "../../app/items";
import type { Workspace } from "../../app/workspace";
import type { Item, Review, SaveItem, ItemUpdate } from "../../generated/bindings";
import { option, pick, reviewAnswer, type Call, type Plan } from "./call";

const display = (show: () => void): Plan => ({ kind: "display", show });
const change = (title: string, details: string[], apply: () => Promise<unknown>): Plan => ({
  kind: "change",
  title,
  details,
  apply,
});
const describe = (i: Item) => kinds[i.kind] + " " + i.id + "　" + i.title;
const question = (r: Review) => r.question;
const unsupported = () => new Error("この画面では実行できません。対象や操作を確認してください。");

type ReviewScreen = {
  rows: Review[];
  drafts: Map<number, FormData>;
  current?: Review;
  title: (id: number) => string;
  select: (r: Review) => void;
  saved: (r: Review) => void;
  conflict: (row: Review) => void;
  tab: (history: boolean) => void;
};

function answer(row: Review, args: Call["args"], title: string, screen?: ReviewScreen): Plan {
  if (row.choices) throw new Error("画面で実行指示を確認して、説明か実行を選んでください。");
  const draft = screen?.drafts.get(row.id);
  const { label, body } = reviewAnswer(row, args);
  const reason = String(draft?.get("reason") ?? "").trim();
  const choice = String(draft?.get("answer") ?? "").trim();
  if ((choice && choice !== body.answer) || (reason && body.reason && reason !== body.reason))
    throw new Error("入力中の回答や理由と異なります。回答欄で内容を確認してください。");
  if (reason) body.reason = reason;
  return change(
    "回答を記録",
    [
      title,
      "確認 " + row.id + "　" + row.question,
      "回答　" + label,
      "理由　" + (body.reason || "なし"),
    ],
    async () => {
      try {
        const result = await api.POST("/api/review/answer", { body }).then(unwrap);
        screen?.saved(result);
      } catch (error) {
        if (error instanceof ConflictError) screen?.conflict(row);
        throw error;
      }
    },
  );
}

function showHistory(state?: string) {
  return option({ pending: "未確認", answered: "回答履歴" }, state ?? "pending") === "answered";
}

export function reviewCommand({ name, args }: Call, screen: ReviewScreen): Plan {
  if (name === "list_reviews" && !args.target) {
    const history = showHistory(args.state);
    return display(() => screen.tab(history));
  }
  if (name !== "open_review" && name !== "answer_review") throw unsupported();
  const row = pick(args.target, screen.rows, question, screen.current);
  if (name === "open_review") return display(() => screen.select(row));
  return answer(row, args, screen.title(row.issue_id), screen);
}

async function itemSave(
  args: Call["args"],
  resolve: (ref: string) => Promise<Item>,
  item?: Item,
): Promise<Plan> {
  const kind = item?.kind ?? option(kinds, args.kind);
  const data: SaveItem | ItemUpdate = item
    ? { id: item.id, version: item.version }
    : { kind, title: args.title };
  const details = item ? [describe(item)] : [];
  if (args.title !== undefined) {
    if (!args.title) throw unsupported();
    data.title = args.title;
    details.push("タイトル　" + data.title);
  }
  if (args.parent !== undefined) {
    const parent = args.parent === "0" ? undefined : await resolve(args.parent);
    if (kind !== "project" && kind !== "issue") throw unsupported();
    data.parent_id = parent?.id ?? 0;
    details.push("親　" + (parent ? describe(parent) : "なし"));
  }
  if (kind !== "issue" && ["status", "due", "body", "tags"].some((k) => k in args))
    throw unsupported();
  if (kind !== "view" && ("mode" in args || "query" in args)) throw unsupported();
  if (args.status !== undefined || (!item && kind === "issue")) {
    data.status = option(statuses, args.status ?? "backlog");
    details.push("ステータス　" + statuses[data.status]);
  }
  if (args.tags !== undefined) {
    data.tags = args.tags.split(/[\s,、，]+/u).filter(Boolean);
    details.push("タグ　" + (data.tags.join("、") || "なし"));
  }
  if (args.due !== undefined) {
    data.due = args.due;
    details.push("期限　" + (data.due || "なし"));
  }
  if (args.body !== undefined) {
    data.body = args.body;
    details.push("本文　" + (data.body || "なし"));
  }
  if (args.mode !== undefined || (!item && kind === "view")) {
    data.mode = option(modes, args.mode ?? "list");
    details.push("表示　" + modes[data.mode]);
  }
  if (args.query !== undefined) {
    data.query = args.query;
    details.push("絞り込み　" + (data.query || "なし"));
  }
  if (item && details.length === 1) throw unsupported();
  return change(kinds[kind] + (item ? "を更新" : "を追加"), details, () =>
    "kind" in data ? save(data) : update(data),
  );
}

function itemChange({ name, args }: Call, item: Item): Plan {
  const { id, version } = item;
  const target = describe(item);
  if (name === "archive_item" || name === "restore_item") {
    const archived = name === "archive_item";
    if (!!item.archived_at === archived) throw unsupported();
    return change(archived ? "アーカイブ" : "復元", [target], () =>
      api.POST("/api/archive", { body: { id, archived } }).then(unwrap),
    );
  }
  if (name === "add_comment" && item.kind !== "view") {
    const thread_id = args.thread === undefined ? undefined : Number(args.thread.replace(/^#/, ""));
    if (thread_id !== undefined && (!Number.isSafeInteger(thread_id) || thread_id <= 0))
      throw unsupported();
    return change(
      thread_id ? "コメント " + thread_id + " に返信" : "コメントを投稿",
      [target, args.body],
      () =>
        api
          .POST("/api/comment", { body: { item_id: id, thread_id, body: args.body } })
          .then(unwrap),
    );
  }
  if (item.kind !== "issue") throw unsupported();
  const todos = item.todos ?? [];
  switch (name) {
    case "add_todo":
      return change("Todo を追加", [target, args.title], () =>
        update({ id, version, add_todo: args.title }),
      );
    case "check_todo": {
      const todo = pick(args.todo, todos, (t) => t.title);
      const index = todos.indexOf(todo);
      const done = option({ true: "完了", false: "未完了" }, args.done) === "true";
      return change(
        done ? "Todo を完了にする" : "Todo を未完了に戻す",
        [target, index + 1 + "件目　" + todo.title],
        () =>
          api
            .POST("/api/check", { body: { id, version, index, title: todo.title, done } })
            .then(unwrap),
      );
    }
    case "create_review": {
      const methods = { approval: "承認・差し戻し", choice: "選択式", text: "自由記述" };
      const kind = option(methods, args.kind);
      const options = args.options?.split("\n").filter((s) => s.trim());
      if (kind === "choice" ? !options || options.length < 2 : !!options) throw unsupported();
      const body = { issue_id: id, question: args.question, kind, options, body: args.body };
      return change(
        "確認を追加",
        [target, methods[kind], args.question, ...(options ?? []), args.body].filter(Boolean),
        () => api.POST("/api/review", { body }).then(unwrap),
      );
    }
    default:
      throw unsupported();
  }
}

// Only local code can choose a display action or create a deferred write.
export async function command(ws: Workspace, call: Call, current?: Item): Promise<Plan> {
  const { name, args } = call;
  async function resolve(ref: string): Promise<Item> {
    if (/^@[1-9]\d*$/.test(ref)) {
      if (current || ws.dashboard || ws.initiativeId() || ws.mode() !== "list")
        throw new Error("順番はリスト表示で指定してください。");
      return pick(ref, ws.issues(), (i) => i.title);
    }
    if (ref === "current") return pick(ref, [], (i: Item) => i.title, current);
    if (/^#[1-9]\d*$/.test(ref)) {
      const id = Number(ref.slice(1));
      if (!Number.isSafeInteger(id)) throw unsupported();
      const found = ws.all().find((i) => i.id === id);
      return found ?? loadItem(id);
    }
    const local = ws.all().filter((i) => i.title === ref);
    if (local.length > 1) throw new Error("同じ名前が複数あります。番号で指定してください。");
    const options = await api.POST("/api/lookup", { body: { title: ref } }).then(unwrap);
    return loadItem(pick(ref, options, (i) => i.title).id);
  }
  if (name === "list_reviews") {
    const target = args.target ? await resolve(args.target) : undefined;
    if (target && target.kind !== "issue") throw unsupported();
    const history = showHistory(args.state);
    return display(() => ws.openReviews(target?.id, history));
  }
  if (
    current &&
    (!args.target || name === "open_item" || name === "answer_review" || name === "open_review")
  )
    throw unsupported();
  switch (name) {
    case "search": {
      const query = [args.query, args.parent && "under:" + (await resolve(args.parent)).id]
        .filter(Boolean)
        .join(" ");
      const mode = option(modes, args.mode ?? "list");
      return display(() => ws.select(query ? "検索結果" : "すべてのイシュー", query, mode));
    }
    case "set_mode": {
      if (ws.initiativeId()) throw new Error("プロジェクトを開いてから表示を切り替えてください。");
      const mode = option(modes, args.mode);
      return display(() => ws.setMode(mode));
    }
    case "open_item": {
      const item = await resolve(args.target);
      return display(() =>
        item.kind === "view" && !item.archived_at ? ws.switchTab(String(item.id)) : ws.edit(item),
      );
    }
    case "open_review":
    case "answer_review": {
      if (/^@|^current$/.test(args.target))
        throw new Error("未確認の一覧を開くか、確認番号を指定してください。");
      const { reviews } = await api
        .POST("/api/reviews", { body: { state: "pending" } })
        .then(unwrap);
      const row = pick(args.target, reviews, question);
      if (name === "open_review") return display(() => ws.openReviews(row.issue_id, false, row.id));
      return answer(row, args, describe(await resolve("#" + row.issue_id)));
    }
    case "create_item":
      return itemSave(args, resolve);
    default: {
      const item = await resolve(args.target);
      if (current && item.id !== current.id) throw unsupported();
      const target = current ?? item;
      return name === "update_item" ? itemSave(args, resolve, target) : itemChange(call, target);
    }
  }
}
