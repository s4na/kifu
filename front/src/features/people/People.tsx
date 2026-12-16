import { createMemo, createSignal, For } from "solid-js";
import { api, message, unwrap } from "../../api/client";
import type { Workspace } from "../../app/workspace";
import type { Group } from "../../generated/bindings";
import { dismissBackdrop } from "../../design/dialog";
import { Icon } from "../../design/ui";
import ui from "../../design/components.module.css";
import { Profile } from "./Profile";
import styles from "./People.module.css";

export function People(props: {
  workspace: Pick<Workspace, "config" | "refreshConfig" | "setNav">;
}) {
  const ws = props.workspace;
  const me = ws.config().me;
  const canEdit = me && !ws.config().read_only;
  const directory = () => ws.config().directory!;
  const self = () => directory().users.find((u) => u.id === me);
  let dialog: HTMLDialogElement;
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [nickname, setNickname] = createSignal("");
  const [query, setQuery] = createSignal("");
  const [editing, setEditing] = createSignal<Group>();
  const [name, setName] = createSignal("");
  const [members, setMembers] = createSignal<string[]>([]);
  const [tab, setTab] = createSignal<"メンバー" | "チーム" | "グループ">("メンバー");
  const filtered = createMemo(() => {
    const word = query().trim().toLowerCase();
    return directory().users.filter((u) =>
      [u.nickname, u.email, ...(u.jobs ?? [])].some((value) => value.toLowerCase().includes(word)),
    );
  });
  function edit(group?: Group) {
    setError("");
    setQuery("");
    setEditing(group);
    setName(group?.name ?? "");
    setMembers(group?.members ?? []);
  }
  function change(next: ReturnType<typeof tab>) {
    setTab(next);
    edit();
    setNickname(self()?.nickname ?? "");
  }
  async function run(save?: () => Promise<unknown>) {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      await save?.();
      await ws.refreshConfig();
      change(tab());
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function saveGroup(remove = false) {
    const g = editing();
    if (!g || (remove && !confirm("「" + g.name + "」を削除しますか？"))) return;
    void run(() =>
      api
        .POST("/api/group", {
          body: { id: g.id, version: g.version, name: name(), members: members(), delete: remove },
        })
        .then(unwrap),
    );
  }
  const membersList = () => (
    <>
      <input
        type="search"
        value={query()}
        aria-label="メンバーを検索"
        placeholder="ニックネーム・メール・職種で検索"
        onInput={(e) => setQuery(e.currentTarget.value)}
      />
      <div class={styles.rows}>
        <For each={filtered()} fallback={<p>該当するメンバーはいません。</p>}>
          {(u) => (
            <div class={styles.row}>
              {editing() && (
                <input
                  type="checkbox"
                  aria-label={u.nickname + " を選択"}
                  checked={members().includes(u.id)}
                  onChange={(e) => {
                    const checked = e.currentTarget.checked;
                    setMembers((old) =>
                      checked ? [...old, u.id] : old.filter((id) => id !== u.id),
                    );
                  }}
                />
              )}
              <div>
                <Profile id={u.id} />
                {u.id === me && "（自分）"}
                {u.access === "read" && <small>閲覧のみ</small>}
                <small>{u.email}</small>
              </div>
              {!!u.jobs?.length && <span>{u.jobs.join("・")}</span>}
              {!editing() && (
                <a
                  href={"/issues?" + new URLSearchParams({ q: "assignee:" + u.id })}
                  onClick={() => dialog.close()}
                >
                  担当を見る
                </a>
              )}
            </div>
          )}
        </For>
      </div>
    </>
  );
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          ws.setNav(false);
          change("メンバー");
          dialog.showModal();
          void run();
        }}
      >
        <Icon name="people" />
        メンバーとグループ
      </button>
      <dialog
        ref={(el) => {
          dialog = el;
        }}
        class={styles.dialog}
        aria-label="メンバーとグループ"
        onClick={dismissBackdrop}
      >
        <header>
          <h2>メンバーとグループ</h2>
          <button aria-label="閉じる" onClick={() => dialog.close()}>
            <Icon name="close" />
          </button>
        </header>
        <fieldset disabled={busy()}>
          <nav>
            {(["メンバー", "チーム", "グループ"] as const).map((t) => (
              <button aria-current={tab() === t ? "page" : undefined} onClick={() => change(t)}>
                {t}
              </button>
            ))}
          </nav>
          <p role="alert">{error()}</p>
          {tab() === "メンバー" && (
            <>
              {canEdit && (
                <div class={styles.personal}>
                  <label>
                    自分のニックネーム
                    <input
                      value={nickname()}
                      maxlength={100}
                      placeholder="空欄で名簿の名前に戻す"
                      onInput={(e) => setNickname(e.currentTarget.value)}
                    />
                  </label>
                  <button
                    class={ui.primary}
                    disabled={nickname() === self()?.nickname}
                    onClick={() =>
                      run(() =>
                        api.POST("/api/nickname", { body: { nickname: nickname() } }).then(unwrap),
                      )
                    }
                  >
                    保存
                  </button>
                </div>
              )}
              {membersList()}
            </>
          )}
          {tab() !== "メンバー" && !editing() && (
            <>
              <div class={styles.head}>
                <p>
                  {tab() === "チーム"
                    ? "チームは外部の名簿か設定ファイルで管理します。"
                    : "グループをメンションすると、メンバー全員に通知されます。"}
                </p>
                {canEdit && tab() === "グループ" && (
                  <button
                    class={ui.primary}
                    onClick={() => edit({ id: "", name: "", members: [] })}
                  >
                    臨時グループを追加
                  </button>
                )}
              </div>
              <div class={styles.rows}>
                <For
                  each={tab() === "チーム" ? directory().teams : directory().groups}
                  fallback={<p>まだ登録されていません。</p>}
                >
                  {(g) => (
                    <article>
                      <div class={styles.head}>
                        <strong>
                          {g.name}（{g.members.length}人）
                        </strong>
                        <a
                          href={"/issues?" + new URLSearchParams({ q: "memberof:" + g.id })}
                          onClick={() => dialog.close()}
                        >
                          担当を見る
                        </a>
                        {canEdit && g.owner === me && <button onClick={() => edit(g)}>編集</button>}
                      </div>
                      <div class={styles.members}>
                        {g.members.map((id) => (
                          <Profile id={id} />
                        ))}
                      </div>
                    </article>
                  )}
                </For>
              </div>
            </>
          )}
          {editing() && (
            <>
              <label>
                臨時グループ名
                <input
                  maxlength={100}
                  value={name()}
                  placeholder="例　春のキャンペーン"
                  onInput={(e) => setName(e.currentTarget.value)}
                />
              </label>
              {membersList()}
              <footer>
                {editing()!.id && (
                  <button class={styles.remove} onClick={() => saveGroup(true)}>
                    削除
                  </button>
                )}
                <button onClick={() => edit()}>キャンセル</button>
                <button
                  disabled={!name().trim() || !members().length}
                  class={ui.primary}
                  onClick={() => saveGroup()}
                >
                  {members().length}人で保存
                </button>
              </footer>
            </>
          )}
        </fieldset>
      </dialog>
    </>
  );
}
