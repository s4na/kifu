import { browserURL, currentURL } from "../../app/route";
import { guardChanges } from "../../app/navigation";
import { Profile } from "../people/Profile";
import { issueLink, IssueText } from "../issues/IssueText";
import { createSignal, createMemo, For } from "solid-js";
import { api, message, unwrap, lookup } from "../../api/client";
import type { Config, ItemOption, Review } from "../../generated/bindings";
import { Check, Action } from "../../design/ui";
import { Decision, methods, RequestForm } from "./Forms";
import { staticHTML } from "./material";
import { Voice } from "../voice/Voice";
import type { Workspace } from "../../app/workspace";
import { command } from "../voice/commands";
import styles from "./Reviews.module.css";

const date = new Intl.DateTimeFormat("ja-JP", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function Reviews(props: {
  workspace: Workspace;
  config: Config;
  titles: ReadonlyMap<number, string>;
  platforms: NonNullable<Config["review_platforms"]>;
  issueId: number;
  history: boolean;
  selected?: number;
  close?: () => void;
  changed?: () => void;
}) {
  const source = (r: Review) => props.platforms.find((p) => p.id === r.platform);
  const sourceLabel = (r: Review) => (source(r)?.name ?? r.platform) + " · " + r.path;
  const sourceLink = (r: Review) => {
    const platform = source(r);
    if (!platform) return <span class={styles.source}>{sourceLabel(r)}</span>;
    return (
      <a
        class={styles.source}
        href={platform.base_url + r.path}
        target="_blank"
        rel="noopener noreferrer"
      >
        {sourceLabel(r)}
      </a>
    );
  };
  const [rows, setRows] = createSignal<Review[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [sending, setSending] = createSignal(false);
  const busy = () => loading() || sending();
  const [notice, setNotice] = createSignal("");
  const [error, setError] = createSignal("");
  const [mine, setMine] = createSignal(false);
  const [history, setHistory] = createSignal(props.history);
  const [selected, setSelected] = createSignal(props.selected);
  const [request, setRequest] = createSignal<Review | "new">();
  const pending = createMemo(() =>
    rows()
      .filter((r) => !r.answered_at)
      .sort((a, b) => a.id - b.id),
  );
  const answered = createMemo(() =>
    rows()
      .filter((r) => r.answered_at)
      .sort((a, b) => Date.parse(b.answered_at!) - Date.parse(a.answered_at!)),
  );
  const visible = () => (history() ? answered() : pending());
  let detail: HTMLElement | undefined;
  const current = createMemo(() =>
    selected() === undefined ? visible()[0] : visible().find((r) => r.id === selected()),
  );
  const groups = createMemo(() => {
    const result = new Map<number, Review[]>();
    for (const row of visible()) {
      const group = result.get(row.issue_id);
      if (group) group.push(row);
      else result.set(row.issue_id, [row]);
    }
    return result;
  });
  const [issues, setIssues] = createSignal(new Map<number, ItemOption>());
  function title(id: number) {
    const issue = issues().get(id);
    return (
      (issue?.title ?? "イシュー") +
      "（ID " +
      id +
      "）" +
      (issue?.archived_at ? "（アーカイブ）" : "")
    );
  }
  const drafts = new Map<number, FormData>();
  let requestDirty = false;
  if (!props.close) guardChanges(() => drafts.size > 0 || (!!request() && requestDirty));
  const [query, setQuery] = createSignal(
    currentURL().pathname.startsWith("/reviews")
      ? (new URLSearchParams(currentURL().search).get("q") ?? "")
      : "",
  );
  let input: HTMLInputElement | undefined;
  async function load(term = query(), search = false, personal = mine()) {
    setLoading(true);
    setError("");
    try {
      const result = await api
        .POST("/api/reviews", {
          body: {
            issue_id: props.issueId || undefined,
            state: "all",
            query: term,
            mine: personal || undefined,
          },
        })
        .then(unwrap);
      const ids = result.reviews.map((r) => r.issue_id);
      if (props.issueId) ids.push(props.issueId);
      const options = await lookup(ids).catch(() => {
        setError("イシュー名を取得できませんでした。");
        return [];
      });
      setIssues(new Map(options.map((i) => [i.id, i])));
      setMine(personal);
      setRows(result.reviews);
      setQuery(term);
      if (search) {
        select();
        const hasPending = result.reviews.some((r) => !r.answered_at);
        const hasAnswers = result.reviews.some((r) => r.answered_at);
        const show = hasPending !== hasAnswers ? hasAnswers : history();
        setHistory(show);
        reviewAddress(show ? "/reviews/history" : "/reviews", term);
      } else if (selected() !== undefined) {
        const row = result.reviews.find((r) => r.id === selected());
        if (row) setHistory(!!row.answered_at);
        else setError("指定した確認事項が見つかりません。");
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }
  queueMicrotask(() => void load());
  function reviewAddress(path: string, term = query()) {
    if (!currentURL().pathname.startsWith("/reviews")) return;
    const url = currentURL();
    url.pathname = path;
    if (term) url.searchParams.set("q", term);
    else url.searchParams.delete("q");
    window.history.replaceState(window.history.state, "", browserURL(url));
  }
  function select(row?: Review) {
    if (row) reviewAddress("/reviews/" + row.id);
    setNotice("");
    setSelected(row?.id);
    if (row) setHistory(!!row.answered_at);
  }
  function related(id: number) {
    const row = rows().find((r) => r.id === id);
    if (row) {
      select(row);
      return;
    }
    if (input) input.value = "";
    setSelected(id);
    setQuery("");
    load("", false, false);
  }
  function saved(row: Review) {
    reviewAddress(row.answered_at ? "/reviews" : "/reviews/" + row.id, "");
    if (!issues().has(row.issue_id)) {
      void lookup([row.issue_id])
        .then(([option]) => {
          if (option) setIssues((old) => new Map(old).set(option.id, option));
        })
        .catch(() => setError("イシュー名を取得できませんでした。"));
    }
    const explaining = !row.answered_at && !!row.messages?.length;
    if (explaining) {
      const draft = drafts.get(row.id) ?? new FormData();
      draft.delete("reason");
      draft.set("answer", row.messages!.at(-1)!.label);
      drafts.set(row.id, draft);
    } else drafts.delete(row.id);
    requestDirty = false;
    props.changed?.();
    setRequest(undefined);
    setRows((old) => [
      row,
      ...old
        .filter((r) => r.id !== row.id)
        .map((r) => (r.id === row.previous_id ? { ...r, next_id: row.id } : r)),
    ]);
    setHistory(false);
    setSelected(row.answered_at ? undefined : row.id);
    if (query() || (mine() && row.reviewer_id !== props.config.me)) {
      if (input) input.value = "";
      setQuery("");
      load("", false, mine() && row.reviewer_id === props.config.me);
    }
    setNotice(
      explaining
        ? "説明を依頼しました。選択はまだ確定していません。"
        : row.answered_at
          ? "回答を記録しました。"
          : "未確認に追加しました。",
    );
  }
  function conflict(row: Review) {
    drafts.delete(row.id);
    props.changed?.();
    setNotice("ほかの操作で回答されました。回答履歴を確認してください。");
    setHistory(true);
    setSelected(row.id);
    if (input) input.value = "";
    load("");
  }
  function tab(value: boolean) {
    reviewAddress(value ? "/reviews/history" : "/reviews");
    setHistory(value);
    select();
  }
  return (
    <>
      <header class={styles.head}>
        <h2>{props.issueId ? title(props.issueId) : "確認事項"}</h2>
        {!props.config.read_only && (
          <Voice
            label="音声で操作"
            disabled={busy()}
            changed={() => {
              props.workspace.refresh();
              props.workspace.refreshReviews();
              void load(query());
            }}
            command={(call) => {
              if (request() && requestDirty)
                throw new Error("編集中の確認事項を保存してから、もう一度お試しください。");
              return command(props.workspace, call, undefined, {
                rows: [...groups().values()].flat(),
                current: detail?.getClientRects().length ? current() : undefined,
                drafts,
                conflict,
                title,
                select,
                saved,
                tab,
              });
            }}
          />
        )}
        {!request() && (
          <>
            <Action
              disabled={busy()}
              onClick={() => load(input?.value.trim() ?? query(), input?.value.trim() !== query())}
              label="確認事項を更新"
            >
              更新
            </Action>
            {!props.config.read_only && (
              <Action
                disabled={busy()}
                variant="primary"
                icon="plus"
                onClick={() => setRequest("new")}
              >
                確認を追加
              </Action>
            )}
          </>
        )}
        {props.close && <Action label="閉じる" icon="close" onClick={props.close} />}
      </header>
      <div class={styles.status}>
        <span role="status">{loading() ? "読み込み中…" : notice()}</span>
        <span role="alert">{error()}</span>
      </div>
      {request() ? (
        <RequestForm
          config={props.config}
          platforms={props.platforms}
          title={title}
          issueId={props.issueId}
          previous={request() === "new" ? undefined : (request() as Review)}
          saved={saved}
          changed={() => {
            requestDirty = true;
          }}
          cancel={() => {
            requestDirty = false;
            setRequest(undefined);
          }}
        />
      ) : (
        <div
          class={styles.inbox}
          inert={busy()}
          data-detail={selected() && current() ? "true" : "false"}
        >
          <div class={styles.queue}>
            <form
              class={styles.search}
              onSubmit={(e) => {
                e.preventDefault();
                load(input?.value.trim() ?? "", true);
              }}
            >
              <input
                type="search"
                aria-label="確認事項を検索"
                ref={(el) => {
                  input = el;
                }}
                defaultValue={query()}
                placeholder="質問・回答・理由を検索"
                onInput={(e) => {
                  if (!e.currentTarget.value && query()) load("", true);
                }}
              />
              <Action type="submit">検索</Action>
              {props.config.me && (
                <label class={styles.mine}>
                  <Check
                    checked={mine()}
                    change={(checked) => {
                      void load(input?.value.trim() ?? "", true, checked);
                    }}
                  />
                  自分宛てのみ
                </label>
              )}
              <details>
                <summary>検索例</summary>
                <small>
                  例　platform:github　path:org/repo
                  <br />
                  state:answered　answered:2026-12
                </small>
              </details>
            </form>
            <nav>
              <Action aria-pressed={history() ? "false" : "true"} onClick={() => tab(false)}>
                未確認
              </Action>
              <Action aria-pressed={history() ? "true" : "false"} onClick={() => tab(true)}>
                回答履歴
              </Action>
            </nav>
            {Array.from(groups(), ([id, items]) => (
              <section>
                <h3>{title(id)}</h3>
                {items.map((r) => (
                  <Action
                    class={styles.entry}
                    aria-current={r.id === current()?.id ? "true" : undefined}
                    onClick={() => select(r)}
                  >
                    <span>{r.question}</span>
                    {r.reviewer_id && r.reviewer_id === props.config.me && <small>自分宛て</small>}
                    {r.path && <small class={styles.source}>{sourceLabel(r)}</small>}
                    <small class={styles.metadata}>
                      <span>{r.choices ? "実行指示付き" : methods[r.kind ?? "approval"]}</span>
                      <time datetime={r.answered_at ?? r.created_at}>
                        {date.format(new Date(r.answered_at ?? r.created_at))}
                      </time>
                    </small>
                  </Action>
                ))}
              </section>
            ))}
            {!loading() && !error() && !visible().length && (
              <p>
                {query()
                  ? "検索条件に一致する確認事項はありません。"
                  : history()
                    ? "まだ回答はありません。"
                    : "未確認はありません。"}
              </p>
            )}
          </div>
          <For each={current() ? [current()!] : []}>
            {(r) => {
              const previous = r.previous_id;
              const next = r.next_id;
              return (
                <article
                  class={styles.detail}
                  ref={(el) => {
                    detail = el;
                  }}
                >
                  <Action class={styles.back} onClick={() => tab(history())}>
                    ← 一覧に戻る
                  </Action>
                  <h3>
                    {issueLink(r.issue_id, title(r.issue_id))}{" "}
                    <span>{r.answered_at ? "回答済み" : "未確認"}</span>
                  </h3>
                  <h2>{r.question}</h2>
                  {(r.requester_id || r.reviewer_id) && (
                    <div class={styles.participants}>
                      {r.requester_id && (
                        <span>
                          依頼者 <Profile id={r.requester_id} />
                        </span>
                      )}
                      {r.reviewer_id && (
                        <span>
                          回答者 <Profile id={r.reviewer_id} />
                        </span>
                      )}
                    </div>
                  )}
                  {r.path && sourceLink(r)}
                  <small>
                    確認 {r.id} · {new Date(r.created_at).toLocaleString("ja-JP")} に依頼
                  </small>
                  {previous && <Action onClick={() => related(previous)}>前回の回答を見る</Action>}
                  {r.body &&
                    r.format !== "ui" &&
                    (r.format === "html" ? (
                      <iframe
                        sandbox=""
                        referrerpolicy="no-referrer"
                        title="確認用のHTML"
                        srcdoc={staticHTML(r.body)}
                      />
                    ) : (
                      <p class={styles.copy}>
                        <IssueText text={r.body} titles={props.titles} />
                      </p>
                    ))}
                  {r.messages?.map((m) => (
                    <section class={styles.result}>
                      <b>{m.intent === "explain" ? "説明の依頼" : "実行の依頼"}</b>
                      <p>{m.text}</p>
                      <small>
                        {m.actor && <Profile id={m.actor} />}{" "}
                        {new Date(m.at).toLocaleString("ja-JP")}
                      </small>
                    </section>
                  ))}
                  {r.answered_at && r.choices && (
                    <details>
                      <summary>当時の候補と実行指示</summary>
                      {r.choices.map((c) => (
                        <section class={styles.result}>
                          <b>
                            {c.label}
                            {c.recommended ? "（おすすめ）" : ""}
                          </b>
                          <p>{c.description}</p>
                          <p>{c.instruction}</p>
                        </section>
                      ))}
                    </details>
                  )}
                  <Decision
                    me={props.config.me}
                    readOnly={props.config.read_only}
                    titles={props.titles}
                    row={r}
                    drafts={drafts}
                    sending={sending()}
                    setSending={setSending}
                    saved={saved}
                    reload={() => conflict(r)}
                    later={
                      pending().length > 1
                        ? () => select(pending()[(pending().indexOf(r) + 1) % pending().length])
                        : undefined
                    }
                  />
                  {r.answered_at && (next || !props.config.read_only) && (
                    <footer>
                      {next ? (
                        <Action onClick={() => related(next)}>再確認の内容を見る</Action>
                      ) : (
                        <Action onClick={() => setRequest(r)}>再確認を依頼</Action>
                      )}
                    </footer>
                  )}
                </article>
              );
            }}
          </For>
        </div>
      )}
    </>
  );
}
