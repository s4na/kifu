import { api, ConflictError, save, unwrap, update, loadItem } from "../../api/client";
import { kinds, modes, statuses } from "../../app/items";
import { withDecision } from "../reviews/decision";
import type { Workspace } from "../../app/workspace";
import type { Item, Review, SaveItem, ItemUpdate, ItemVersion } from "../../generated/bindings";
import { describe, type TreeItem } from "./hierarchy";
import { option, pick, reviewAnswer, type Call, type Change, type Plan } from "./call";

const display = (show: () => void): Plan => ({ kind: "display", show });
function change(
  title: string,
  details: string[],
  apply: Change["apply"],
  fields: string[] = [],
): Change {
  return { kind: "change", title, details, apply, fields };
}

// Only advance a version using the result of our own previous write.
function edit(
  { id, version, kind }: Item,
  title: string,
  details: string[],
  fields: string[],
  write: (version: number) => Promise<ItemVersion>,
): Change {
  const plan = change(
    title,
    details,
    async (versions) => {
      const saved = await write(versions?.get(id) ?? version);
      versions?.set(id, saved.version);
    },
    fields.map((field) => id + ":" + field),
  );
  return { ...plan, item: { id, version, kind } };
}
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
  const decision = draft?.get("decision");
  if (typeof decision === "string") body.reason = withDecision(body.reason ?? "", decision);
  return change(
    "回答を記録",
    [
      title,
      "確認 " + row.id + "　" + row.question,
      "回答　" + label,
      "理由　" + (body.reason || "なし"),
      "依頼者に通知される場合があります。",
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
    ["review:" + row.id],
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
  { args, newParent }: Call,
  resolve: (ref: string) => Promise<Item>,
  item?: Item,
): Promise<Plan> {
  const kind = item?.kind ?? option(kinds, args.kind);
  const data: SaveItem | ItemUpdate = item
    ? { id: item.id, version: item.version }
    : { kind, title: args.title };
  const details = item ? [describe(item)] : [];
  function detail(label: string, before: string | undefined, after: string) {
    details.push(label + "　" + (item ? (before || "なし") + " → " : "") + (after || "なし"));
  }
  if (args.title !== undefined) {
    if (!args.title) throw unsupported();
    data.title = args.title;
    detail("タイトル", item?.title, data.title);
  }
  let parent: TreeItem | undefined;
  if (args.parent !== undefined) {
    parent = args.parent === "0" ? undefined : (newParent ?? (await resolve(args.parent)));
    if (kind !== "project" && kind !== "issue") throw unsupported();
    if (
      parent &&
      ((item && parent.id === item.id) ||
        (kind === "project"
          ? parent.kind !== "initiative"
          : !["project", "issue"].includes(parent.kind)))
    )
      throw new Error("親に指定できない項目です。");
    const before = item?.parent_id ? await resolve("#" + item.parent_id) : undefined;
    detail("親", before ? describe(before) : "", parent ? describe(parent) : "");
  }
  function parentFields() {
    if (args.parent === undefined) return {};
    if (!parent) return { parent_id: 0 };
    if (!parent.id) throw new Error("作成した親の番号を確認できません。");
    return { parent_id: parent.id };
  }
  if (kind !== "issue" && ["status", "due", "body", "tags"].some((k) => k in args))
    throw unsupported();
  if (kind !== "view" && ("mode" in args || "query" in args)) throw unsupported();
  if (args.status !== undefined || (!item && kind === "issue")) {
    data.status = option(statuses, args.status ?? "backlog");
    detail("ステータス", item?.status && statuses[item.status], statuses[data.status]);
    if (item?.recurrence && item.status !== "done" && data.status === "done" && !item.archived_at)
      details.push("繰り返し設定により、次回のイシューが作成される場合があります。");
  }
  if (args.tags !== undefined) {
    data.tags = [...new Set(args.tags.split(/[\s,、，]+/u).filter(Boolean))].sort();
    detail("タグ", item?.tags?.join("、"), data.tags.join("、"));
  }
  if (args.due !== undefined) {
    const due = args.due;
    if (
      due &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(due) ||
        !Number.isFinite(Date.parse(due)) ||
        new Date(due).toISOString().slice(0, 10) !== due)
    )
      throw new Error("期限の日付を確認してください。");
    if (!due && item?.recurrence) throw new Error("繰り返すイシューの期限は削除できません。");
    data.due = due;
    detail("期限", item?.due, due);
  }
  if (args.body !== undefined) {
    data.body = args.body;
    detail("本文", item?.body, data.body);
  }
  if (args.mode !== undefined || (!item && kind === "view")) {
    data.mode = option(modes, args.mode ?? "list");
    detail("表示", item?.mode && modes[item.mode], modes[data.mode]);
  }
  if (args.query !== undefined) {
    data.query = args.query;
    detail("絞り込み", item?.query, data.query);
  }
  if ("kind" in data) {
    const child: TreeItem = { kind, title: data.title };
    const plan = change(kinds[kind] + "を追加", details, async () => {
      const saved = await save({ ...data, ...parentFields() });
      if (!Number.isSafeInteger(saved.id) || saved.id <= 0 || saved.kind !== kind)
        throw new Error("作成した項目の番号と種類を確認できません。");
      child.id = saved.id;
    });
    if (kind !== "view") plan.placement = { child, parent };
    return plan;
  }
  if (!item || details.length === 1) throw unsupported();
  const fields = Object.keys(args).filter((key) => key !== "target");
  const plan = edit(item, kinds[kind] + "を更新", details, fields, (version) =>
    update({ ...data, ...parentFields(), version }),
  );
  if (args.parent !== undefined) plan.placement = { child: item, parent };
  plan.newTitle = args.title;
  return plan;
}

function itemChange({ name, args }: Call, item: Item): Plan {
  const { id } = item;
  const target = describe(item);
  if (name === "archive_item" || name === "restore_item") {
    const archived = name === "archive_item";
    if (!!item.archived_at === archived) throw unsupported();
    const details = [target, archived ? "通常 → アーカイブ済み" : "アーカイブ済み → 通常"];
    if (!archived && item.archive_reason)
      details.push("アーカイブ理由　" + item.archive_reason + " → なし");
    const plan = change(
      archived ? "アーカイブ" : "復元",
      details,
      () => api.POST("/api/archive", { body: { id, archived } }).then(unwrap),
      [id + ":archived"],
    );
    return { ...plan, item: { id, version: item.version, kind: item.kind } };
  }
  if (name === "add_comment" && item.kind !== "view") {
    if (args.thread !== undefined && !/^#?[1-9]\d*$/.test(args.thread)) throw unsupported();
    const thread_id = args.thread === undefined ? undefined : Number(args.thread.replace(/^#/, ""));
    if (thread_id !== undefined && (!Number.isSafeInteger(thread_id) || thread_id <= 0))
      throw unsupported();
    const details = [target, args.body];
    if (thread_id || args.body.includes("@{"))
      details.push("返信先やメンション先に通知される場合があります。");
    return change(thread_id ? "コメント " + thread_id + " に返信" : "コメントを投稿", details, () =>
      api.POST("/api/comment", { body: { item_id: id, thread_id, body: args.body } }).then(unwrap),
    );
  }
  if (item.kind !== "issue") throw unsupported();
  const todos = item.todos ?? [];
  switch (name) {
    case "add_todo":
      return edit(item, "Todo を追加", [target, args.title], [], (version) =>
        update({ id, version, add_todo: args.title }),
      );
    case "check_todo": {
      const todo = pick(args.todo, todos, (t) => t.title);
      const index = todos.indexOf(todo);
      const done = option({ true: "完了", false: "未完了" }, args.done) === "true";
      const title = todo.title;
      return edit(
        item,
        "Todo を更新",
        [
          target,
          index + 1 + "件目　" + title,
          (todo.done ? "完了" : "未完了") + " → " + (done ? "完了" : "未完了"),
        ],
        ["todo:" + index],
        (version) =>
          api.POST("/api/check", { body: { id, version, index, title, done } }).then(unwrap),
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
export async function command(
  ws: Workspace,
  call: Call,
  current?: Item,
  reviews?: ReviewScreen,
): Promise<Plan> {
  const { name, args } = call;
  if (reviews && (name === "open_review" || name === "answer_review" || name === "list_reviews"))
    return reviewCommand(call, reviews);
  async function resolve(ref: string): Promise<Item> {
    if (/^@[1-9]\d*$/.test(ref)) {
      if (current || reviews || ws.dashboard || ws.initiativeId() || ws.mode() !== "list")
        throw new Error("順番はリスト表示で指定してください。");
      return pick(ref, ws.issues(), (i) => i.title);
    }
    if (ref === "current") {
      const scope = reviews
        ? undefined
        : ws
            .all()
            .find(
              (i) =>
                (i.kind === "project" || i.kind === "initiative") &&
                i.kind + ":" + i.id === ws.orderScope,
            );
      return pick(ref, [], (i: Item) => i.title, current ?? scope);
    }
    if (/^#[1-9]\d*$/.test(ref)) {
      const id = Number(ref.slice(1));
      if (!Number.isSafeInteger(id)) throw unsupported();
      if (current?.id === id) return current;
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
    (current || reviews) &&
    (name === "search" || name === "set_mode" || name === "open_item" || name === "open_review")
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
      return itemSave(call, resolve);
    default: {
      const item = await resolve(args.target);
      const target = item.id === current?.id ? current : item;
      if (name !== "update_item") return itemChange(call, target);
      // List summaries omit the body. Never present an omitted body as empty.
      const full =
        args.body !== undefined && target !== current && target.body === undefined
          ? await loadItem(target.id)
          : target;
      return itemSave(call, resolve, full);
    }
  }
}
