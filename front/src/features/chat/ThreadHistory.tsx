import { createSignal, For } from "solid-js";
import { Action, Dialog } from "../../design/ui";
import type { Summary } from "./threads";
import styles from "./Chat.module.css";

const date = new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "short" });

export function ThreadHistory(props: {
  active?: string;
  list: () => Promise<Summary[]>;
  open: (id: string) => Promise<void>;
  remove: (row: Summary) => Promise<void>;
}) {
  let dialog!: HTMLDialogElement;
  let search!: HTMLInputElement;
  const [rows, setRows] = createSignal<Summary[]>([]);
  const [filter, setFilter] = createSignal("");
  const [confirm, setConfirm] = createSignal("");
  const [error, setError] = createSignal("");
  const [pending, setPending] = createSignal(false);
  const visible = () =>
    rows().filter((row) => row.title.toLowerCase().includes(filter().trim().toLowerCase()));
  async function perform(action: () => Promise<void>, failure: string) {
    setError("");
    setPending(true);
    try {
      await action();
    } catch {
      setError(failure);
    } finally {
      setPending(false);
    }
  }
  function show() {
    search.value = "";
    setFilter("");
    setConfirm("");
    setRows([]);
    dialog.showModal();
    search.focus();
    void perform(async () => {
      setRows(await props.list());
    }, "履歴を読み込めませんでした。");
  }
  return (
    <>
      <Action icon="activity" onClick={show} disabled={pending()}>
        履歴
      </Action>
      <Dialog
        bind={(el) => {
          dialog = el;
        }}
        aria-label="スレッド履歴"
        class={styles.history}
      >
        <h2>スレッド履歴</h2>
        <input
          type="search"
          ref={(el) => {
            search = el;
          }}
          placeholder="最初の質問で検索"
          aria-label="最初の質問で検索"
          onInput={(e) => {
            setFilter(e.currentTarget.value);
            setConfirm("");
          }}
        />
        {error() && <p role="alert">{error()}</p>}
        <div class={styles.results}>
          <For
            each={visible()}
            fallback={
              !error() && (
                <p>
                  {pending()
                    ? "読み込み中…"
                    : filter()
                      ? "一致するスレッドはありません。"
                      : "まだ履歴はありません。"}
                </p>
              )
            }
          >
            {(row) => (
              <div class={styles.result}>
                <Action
                  class={styles.open}
                  disabled={pending()}
                  aria-current={props.active === row.id ? "true" : undefined}
                  onClick={() =>
                    perform(async () => {
                      await props.open(row.id);
                      dialog.close();
                    }, "スレッドを開けませんでした。履歴を開き直してください。")
                  }
                >
                  <span>{row.title}</span>
                  <small>
                    {date.format(row.updated)} · {row.count}件の質問
                    {props.active === row.id ? " · 表示中" : ""}
                  </small>
                </Action>
                {confirm() === row.id ? (
                  <div class={styles.confirm}>
                    <Action onClick={() => setConfirm("")}>キャンセル</Action>
                    <Action
                      class={styles.delete}
                      disabled={pending()}
                      onClick={() =>
                        perform(async () => {
                          await props.remove(row);
                          setRows((prev) => prev.filter((r) => r.id !== row.id));
                          setConfirm("");
                        }, "削除できませんでした。履歴を開き直してください。")
                      }
                    >
                      削除する
                    </Action>
                  </div>
                ) : (
                  <Action
                    disabled={pending()}
                    label={row.title + " を削除"}
                    onClick={() => setConfirm(row.id)}
                  >
                    削除
                  </Action>
                )}
              </div>
            )}
          </For>
        </div>
      </Dialog>
    </>
  );
}
