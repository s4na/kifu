import { Action, Check } from "../../design/ui";
import { comparisonBlocks, decisionSummary, lines, withDecision } from "./decision";
import { Surface } from "../../design/Surface";
import { createSurface, type SurfaceModel } from "../../interactive/index.ts";
import { Profile } from "../people/Profile";
import { IssueText } from "../issues/IssueText";
import { ItemPicker } from "../selection/ItemPicker";
import { createEffect, createMemo, createSignal, Show, untrack } from "solid-js";
import { api, message, unwrap, ConflictError } from "../../api/client";
import { options } from "../../app/items";
import type { Config, NewReview, Review } from "../../generated/bindings";
import { Voice } from "../voice/Voice";
import voice from "../voice/Voice.module.css";
import styles from "./Reviews.module.css";

export const methods = { approval: "承認・差し戻し", choice: "選択式", text: "自由記述" };
function answerName(row: Review, value: string) {
  if (row.kind !== "approval") return value;
  return value === "approve" ? "承認" : "差し戻し";
}

export function RequestForm(props: {
  config: Config;
  platforms: NonNullable<Config["review_platforms"]>;
  title: (id: number) => string;
  issueId: number;
  previous?: Review;
  material?: { body: string; question: string; options?: readonly string[] };
  cancel: () => void;
  changed: () => void;
  saved: (row: Review) => void;
}) {
  const prev = untrack(() => props.previous);
  const initial = prev ?? props.material;
  const previousSource = props.platforms.find((p) => p.id === prev?.platform);
  const [platform, setPlatform] = createSignal(previousSource?.id ?? "");
  const [kind, setKind] = createSignal(
    prev?.kind ?? (props.material?.options ? "choice" : "approval"),
  );
  const [format, setFormat] = createSignal(prev?.format ?? (props.material ? "ui" : "text"));
  const [error, setError] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  const fixed = prev?.issue_id || props.issueId;
  const [body, setBody] = createSignal(initial?.body ?? "");
  const [editSource, setEditSource] = createSignal(!props.material);
  const [simple, setSimple] = createSignal(true);
  const [question, setQuestion] = createSignal("");
  const [candidates, setCandidates] = createSignal("");
  const [axes, setAxes] = createSignal("実装のしやすさ\n影響の小ささ\n切り戻しのしやすさ");
  const [checks, setChecks] = createSignal("");
  const canBuild = () => !initial && format() === "ui" && kind() === "choice" && !body().trim();
  const building = () => canBuild() && simple();
  const preview = createMemo(() => {
    if (format() !== "ui") return;
    try {
      if (building())
        return createSurface(comparisonBlocks(question(), lines(candidates()), axes(), checks()));
      if (body().trim()) return createSurface(body());
    } catch {
      return;
    }
  });
  async function create(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault();
    if (saving()) return;
    const data = new FormData(event.currentTarget);
    if (!fixed && !Number(data.get("issue"))) {
      setError("検索候補からイシューを選んでください。");
      return;
    }
    const request: NewReview = {
      issue_id: fixed || Number(data.get("issue")),
      platform: String(data.get("platform") || ""),
      path: String(data.get("path") || ""),
      previous_id: prev?.id,
      reviewer_id: String(data.get("reviewer") || "") || undefined,
      question: String(data.get("question")),
      body: String(data.get("body")),
      kind: kind(),
      format: format(),
      options: kind() === "choice" ? lines(String(data.get("options"))) : undefined,
    };
    setSaving(true);
    try {
      if (building()) {
        request.body = createSurface(
          comparisonBlocks(request.question, request.options!, axes(), checks()),
        ).serialize();
      } else if (request.format === "ui") createSurface(request.body ?? "");
      props.saved(await api.POST("/api/review", { body: request }).then(unwrap));
    } catch (e) {
      setError(message(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      class={styles.create}
      data-format={format()}
      aria-busy={saving() ? "true" : "false"}
      onSubmit={create}
      onInput={props.changed}
    >
      <h2>{prev ? "再確認を依頼" : "確認事項を追加"}</h2>
      <div class={styles.workspace}>
        <div class={styles.editor}>
          {fixed ? (
            <label>
              イシュー
              <input value={props.title(fixed)} readonly />
            </label>
          ) : (
            <ItemPicker
              field="issue"
              scope="review"
              label="イシュー"
              placeholder="イシュー名・ID で検索"
              required
              changed={() => setError("")}
            />
          )}
          {props.config.me && !!props.config.directory?.users?.length && (
            <label>
              回答者（任意）
              <select name="reviewer" value={prev?.reviewer_id ?? ""}>
                <option value="">指定しない</option>
                {props.config.directory.users
                  .filter((user) => !user.unlinked && user.access !== "read")
                  .map((user) => (
                    <option value={user.id}>
                      {user.nickname}（{user.email || user.id}）
                    </option>
                  ))}
              </select>
              <small>指定した人だけが回答できます。</small>
            </label>
          )}
          <div class={styles.field}>
            <label for="review-question">質問</label>
            <div class={voice.speechField}>
              <input
                id="review-question"
                type="text"
                required
                name="question"
                defaultValue={initial?.question ?? ""}
                onInput={(e) => setQuestion(e.currentTarget.value)}
              />
              <Voice label="質問" />
            </div>
          </div>
          <div class={styles.fields}>
            <label>
              資料の形式
              <select
                value={format()}
                onChange={(e) => setFormat(e.currentTarget.value as NonNullable<Review["format"]>)}
              >
                {options({ text: "テキスト", ui: "対話型 UI", html: "HTML" })}
              </select>
            </label>
            <label>
              回答方法
              <select
                value={kind()}
                onChange={(e) => setKind(e.currentTarget.value as keyof typeof methods)}
              >
                {options(methods)}
              </select>
            </label>
          </div>
          <div class={styles.field} hidden={kind() !== "choice"}>
            <label for="review-options">選択肢（1行に1件、2件以上）</label>
            <div class={voice.speechField}>
              <textarea
                id="review-options"
                name="options"
                disabled={kind() !== "choice"}
                required
                rows={2}
                defaultValue={initial?.options?.join("\n") ?? ""}
                onInput={(e) => setCandidates(e.currentTarget.value)}
              />
              <Voice label="選択肢" />
            </div>
          </div>
          {building() && (
            <>
              <label>
                評価軸（1行に1件）
                <textarea rows={3} value={axes()} onInput={(e) => setAxes(e.currentTarget.value)} />
              </label>
              <label>
                確認項目（任意・1行に1件）
                <textarea
                  rows={2}
                  placeholder="例　旧バージョンでも読み込める"
                  value={checks()}
                  onInput={(e) => setChecks(e.currentTarget.value)}
                />
              </label>
            </>
          )}
          <div class={styles.field} hidden={format() === "ui" && (!editSource() || building())}>
            <label for="review-body">確認してほしい内容</label>
            <div class={voice.speechField}>
              <textarea
                id="review-body"
                name="body"
                rows={5}
                defaultValue={initial?.body ?? ""}
                onInput={(e) => setBody(e.currentTarget.value)}
                aria-describedby={format() === "html" ? "review-html-help" : undefined}
              />
              <Voice label="確認してほしい内容" />
            </div>
            {format() === "ui" && (
              <small>
                1行に1部品のJSONを入力します。例　{'{"type":"text","text":"公開日の比較"}'}
                <br />
                最初の選択欄を回答に使うには、選択肢を同じ順にしてください。
              </small>
            )}
          </div>
          {format() === "html" && (
            <small id="review-html-help">
              表示専用です。スクリプト、画像、外部リンク、フォームは使えません。
            </small>
          )}
          <details class={styles.reference} open={!!prev?.path}>
            <summary>参照先を指定</summary>
            <div class={styles.fields}>
              <label>
                プラットフォーム（任意）
                <select
                  name="platform"
                  value={platform()}
                  onChange={(e) => setPlatform(e.currentTarget.value)}
                >
                  <option value="">URL から判定</option>
                  {props.platforms.map((p) => (
                    <option value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label>
                参照先（任意）
                <input
                  name="path"
                  type="text"
                  defaultValue={previousSource ? prev?.path : ""}
                  placeholder={
                    props.platforms.find((p) => p.id === platform())?.hint ||
                    (platform() ? "相対パスまたは URL" : "参照先の URL")
                  }
                />
              </label>
            </div>
          </details>
        </div>
        {format() === "ui" && (
          <section class={styles.preview}>
            <header>
              <strong>プレビュー</strong>
              {!initial && kind() !== "choice" && !body().trim() && (
                <Action
                  onClick={() => {
                    setKind("choice");
                    setSimple(true);
                    props.changed();
                  }}
                >
                  選択式の比較表を作る
                </Action>
              )}
              {canBuild() && (
                <Action
                  onClick={() => {
                    setSimple(!simple());
                    setEditSource(true);
                  }}
                >
                  {building() ? "JSONを直接入力" : "選択肢から比較表を作る"}
                </Action>
              )}
              {!building() && (!!body() || !editSource()) && (
                <Action
                  aria-expanded={editSource() ? "true" : "false"}
                  onClick={() => setEditSource((v) => !v)}
                >
                  {editSource() ? "定義を隠す" : "画面の定義を編集"}
                </Action>
              )}
            </header>
            <Show
              when={preview()}
              keyed
              fallback={
                <p>
                  {building()
                    ? "選択肢を2件以上、評価軸を1件以上入力すると、比較表が表示されます。"
                    : "画面の定義を入力すると、ここで操作を試せます。"}
                </p>
              }
            >
              {(model) => <Surface model={model} />}
            </Show>
            {preview() && <small>ここでの選択や入力は共有されません。</small>}
          </section>
        )}
      </div>
      {prev && <p>前回の資料と回答は履歴に残ります。</p>}
      <p role="alert">{error()}</p>
      <footer>
        <Action type="button" disabled={saving()} onClick={props.cancel}>
          キャンセル
        </Action>
        <Action type="submit" variant="primary" disabled={saving()}>
          未確認に追加
        </Action>
      </footer>
    </form>
  );
}

export function Decision(props: {
  me?: string;
  readOnly?: boolean;
  titles: ReadonlyMap<number, string>;
  row: Review;
  drafts: Map<number, FormData>;
  saved: (row: Review) => void;
  later?: () => void;
  reload: () => void;
  sending: boolean;
  setSending: (busy: boolean) => void;
}) {
  const r = props.row;
  const draft = props.drafts.get(r.id);
  const [error, setError] = createSignal("");
  const { setSending } = props;
  const [selected, setSelected] = createSignal(String(draft?.get("answer") ?? ""));
  const choice = () => r.choices?.find((c) => c.label === selected());
  const values = r.kind === "approval" ? ["approve", "return"] : r.options;
  let model: SurfaceModel | undefined;
  let invalid = false;
  if (r.format === "ui") {
    try {
      model = createSurface(r.body ?? "");
    } catch {
      invalid = true;
    }
  }
  const blocks = model?.blocks ?? [];
  const first = blocks.find((b) => b.type === "choice");
  const bound =
    first &&
    r.kind === "choice" &&
    first.options.length === r.options?.length &&
    first.options.every((v, i) => r.options?.[i] === v)
      ? first.id
      : undefined;
  const locked = !!(
    r.answered_at ||
    props.readOnly ||
    (r.reviewer_id && r.reviewer_id !== props.me)
  );
  const hasDecision = blocks.some((b) => b.type === "matrix" || b.type === "checklist");
  // Executable choices forward the reason to the originating agent. Never add material to it.
  const canRecord = hasDecision && !locked && !r.choices;
  if (hasDecision && model && draft && !locked) {
    for (const id of model.values.keys()) {
      const value = draft.get("ui." + id);
      if (typeof value === "string") model.setValue(id, value);
    }
  }
  const [include, setInclude] = createSignal(canRecord && !!draft?.has("decision"));
  const [summary, setSummary] = createSignal(
    canRecord && model ? decisionSummary(blocks, model.values) : "",
  );
  function saveDraft(data: FormData, attach = include()) {
    if (hasDecision && model) {
      const values = model.values;
      for (const [id, value] of values) data.set("ui." + id, value);
      if (canRecord && attach) data.set("decision", decisionSummary(blocks, values));
      else data.delete("decision");
    }
    props.drafts.set(r.id, data);
  }
  function select(value: string) {
    setSelected(value);
    const data = props.drafts.get(r.id) ?? new FormData();
    data.set("answer", value);
    saveDraft(data);
  }
  if (model && bound) {
    const ui = model;
    createEffect(
      () => r.answer ?? selected(),
      (value) => {
        ui.setValue(bound, value);
      },
    );
  }
  const material = invalid ? (
    <>
      <p role="alert">対話型の資料を表示できないため、元の内容をテキストで表示しています。</p>
      <p class={styles.copy}>{r.body}</p>
    </>
  ) : (
    model && (
      <>
        {hasDecision && r.answered_at && (
          <small>比較表と確認項目は依頼時の状態です。記録した判断材料は回答に表示されます。</small>
        )}
        <Surface
          model={model}
          question={r.question}
          disabled={locked || props.sending}
          changed={(id, value, inputs) => {
            if (id === bound) select(value);
            else if (hasDecision) saveDraft(props.drafts.get(r.id) ?? new FormData());
            if (canRecord) setSummary(decisionSummary(blocks, inputs));
          }}
        />
        {blocks.some((b) => "id" in b && b.id !== bound) && (
          <small>
            {r.answered_at
              ? "試算用の欄には初期値を表示しています。"
              : "試算やメモは保存されません。"}
          </small>
        )}
      </>
    )
  );
  if (r.answered_at && r.messages?.length) return material;
  if (r.answered_at)
    return (
      <>
        {material}
        <section class={styles.result}>
          <strong>
            <IssueText text={answerName(r, r.answer!)} titles={props.titles} />
          </strong>
          {r.reason && (
            <p>
              <IssueText text={r.reason} titles={props.titles} />
            </p>
          )}
          <small>
            {r.answerer_id && <Profile id={r.answerer_id} />}{" "}
            {new Date(r.answered_at).toLocaleString("ja-JP")} に回答
          </small>
        </section>
        {r.options && <p class={styles.options}>選択肢　{r.options.join(" ／ ")}</p>}
      </>
    );
  if (props.readOnly)
    return (
      <>
        {material}
        {r.options && <p class={styles.options}>選択肢　{r.options.join(" ／ ")}</p>}
      </>
    );
  if (r.reviewer_id && r.reviewer_id !== props.me)
    return (
      <>
        {material}
        <p class={styles.result}>
          <Profile id={r.reviewer_id} /> さんの回答を待っています。
        </p>
      </>
    );
  async function answer(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault();
    if (props.sending) return;
    const intent = r.choices ? event.submitter?.getAttribute("value") : undefined;
    if (r.choices && !intent) return;
    const data = new FormData(event.currentTarget);
    setSending(true);
    try {
      props.saved(
        await api
          .POST("/api/review/answer", {
            body: {
              id: r.id,
              intent: intent || undefined,
              created_at: r.choices ? r.created_at : undefined,
              answer: String(data.get("answer")),
              reason: withDecision(String(data.get("reason")), include() ? summary() : ""),
            },
          })
          .then(unwrap),
      );
    } catch (e) {
      if (e instanceof ConflictError) props.reload();
      setError(message(e));
    } finally {
      setSending(false);
    }
  }
  return (
    <>
      {material}
      <form
        class={model ? styles.response : undefined}
        onSubmit={answer}
        onInput={(e) => saveDraft(new FormData(e.currentTarget))}
      >
        {bound && !r.choices ? (
          <>
            <input type="hidden" name="answer" value={selected()} />
            <div class={styles.answer}>
              <span>回答</span>
              <strong>{selected() || "未選択"}</strong>
            </div>
          </>
        ) : values ? (
          <fieldset class={styles.choices} data-actionable={!!r.choices}>
            <legend>回答を選んでください</legend>
            {values.map((v, i) => (
              <label>
                <input
                  type="radio"
                  name="answer"
                  value={v}
                  checked={selected() === v}
                  onChange={() => setSelected(v)}
                  required
                />
                {r.choices ? (
                  <span>
                    <strong>{v}</strong>
                    {r.choices[i].recommended && <em>おすすめ</em>}
                    <small>{r.choices[i].description}</small>
                  </span>
                ) : (
                  answerName(r, v)
                )}
              </label>
            ))}
          </fieldset>
        ) : (
          <div class={styles.field}>
            <label for="review-answer">回答</label>
            <div class={voice.speechField}>
              <textarea
                id="review-answer"
                name="answer"
                defaultValue={String(draft?.get("answer") ?? "")}
                rows={3}
                required
              />
              <Voice label="回答" />
            </div>
          </div>
        )}
        <div class={styles.field}>
          {choice() && (
            <section class={styles.result}>
              <b>進めるときに渡す指示</b>
              <p>{choice()?.instruction}</p>
            </section>
          )}
          <label for="review-reason">{r.choices ? "補足・追加指示（任意）" : "理由（任意）"}</label>
          <div class={voice.speechField}>
            <textarea
              id="review-reason"
              name="reason"
              defaultValue={String(draft?.get("reason") ?? "")}
              rows={2}
              placeholder={
                r.choices
                  ? "説明を聞きたい点や、実行時の条件を書けます"
                  : "判断の理由や修正してほしい点を残せます"
              }
            />
            <Voice label="理由" />
          </div>
        </div>
        {canRecord && (
          <>
            <label class={styles.record}>
              <Check
                label="比較結果・確認状況を理由に含める"
                checked={include()}
                pending={props.sending}
                change={(checked) => {
                  setInclude(checked);
                  saveDraft(props.drafts.get(r.id) ?? new FormData(), checked);
                }}
              />
              比較結果・確認状況を理由に含める
            </label>
            {include() && <div class={styles.summary}>{summary()}</div>}
          </>
        )}
        {r.choices && (
          <small>「詳しく聞く」では作業を開始しません。回答は元のスレッドで受け取ります。</small>
        )}
        <p role="alert">{error()}</p>
        <footer>
          {props.later && (
            <Action type="button" disabled={props.sending} onClick={() => props.later?.()}>
              あとで確認
            </Action>
          )}
          {r.choices ? (
            <>
              <Action type="submit" value="explain" disabled={props.sending || !choice()}>
                詳しく聞く
              </Action>
              <Action
                type="submit"
                value="execute"
                variant="primary"
                disabled={props.sending || !choice()}
              >
                選んだ内容で進める
              </Action>
            </>
          ) : (
            <Action
              variant="primary"
              type="submit"
              disabled={props.sending || (!!bound && !selected())}
            >
              回答を記録
            </Action>
          )}
        </footer>
      </form>
    </>
  );
}
