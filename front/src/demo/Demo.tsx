import { render } from "@solidjs/web";
import { createSignal } from "solid-js";
import { modes, statuses } from "../app/items";
import { Board } from "../features/issues/Board";
import { Gantt } from "../features/issues/Gantt";
import { Schedule } from "../features/issues/Schedule";
import { offset, shift } from "../features/issues/timeline";
import { today } from "../features/sprints/calendar";
import type { Item } from "../generated/bindings";
import "./demo.css";

declare const DEMO: {
  issues: Item[];
  comments: { item_id: number; body: string }[];
  questions: { issue_id: number; question: string }[];
};

// Keep the sample project in view when the visitor opens the timeline.
const days = offset("2026-12-17", today());
const issues = DEMO.issues.map((issue) => {
  for (const key of ["due", "release_date", "planned_start", "planned_end"] as const) {
    if (issue[key]) issue[key] = shift(issue[key], days);
  }
  return issue;
});
const questions = (id: number) => DEMO.questions.filter((q) => q.issue_id === id);

function Demo() {
  const tabs = ["kanban", "schedule", "gantt"] as const;
  const [mode, setMode] = createSignal<(typeof tabs)[number]>("kanban");
  const [selected, select] = createSignal<Item>();
  let dialog: HTMLDialogElement;
  function open(id?: number) {
    select(issues.find((item) => item.id === id));
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  const detail = (item: Item) => (
    <>
      <small>
        #{item.id}　{item.status && statuses[item.status]}
      </small>
      <h2 id="title">{item.title}</h2>
      <p>{item.body}</p>
      {item.due && <p>期限　{item.due}</p>}
      {item.release_date && <p>リリース日　{item.release_date}</p>}
      {item.todos?.map((todo) => (
        <p>
          {todo.done ? "☑" : "☐"} {todo.title}
        </p>
      ))}
      {questions(item.id).map((q) => (
        <p>未確認　{q.question}</p>
      ))}
      {DEMO.comments
        .filter((c) => c.item_id === item.id)
        .map((c) => (
          <blockquote>{c.body}</blockquote>
        ))}
    </>
  );
  return (
    <main>
      <header>
        <h1>
          棋譜 <small>閲覧専用デモ</small>
        </h1>
        <a href="https://github.com/s4na/kifu#クイックスタート">インストール方法</a>
      </header>
      <nav aria-label="表示方法">
        {tabs.map((tab) => (
          <button aria-pressed={tab === mode() ? "true" : "false"} onClick={() => setMode(tab)}>
            {modes[tab]}
          </button>
        ))}
      </nav>
      {mode() === "kanban" && (
        <Board
          readOnly
          rows={issues}
          pending={(id) => questions(id).length}
          openReviews={open}
          edit={(item) => open(item.id)}
          onError={console.error}
          metadata={(item, className) => (
            <div class={className}>
              {item.tags?.map((tag) => (
                <span>{tag}</span>
              ))}
              {item.due && <small>期限 {item.due}</small>}
            </div>
          )}
        />
      )}
      {mode() === "schedule" && (
        <Schedule
          rows={issues}
          card={(item) => <button onClick={() => open(item.id)}>{item.title}</button>}
        />
      )}
      {mode() === "gantt" && <Gantt rows={issues} edit={(item) => open(item.id)} />}
      <dialog
        ref={(el) => {
          dialog = el;
        }}
        aria-labelledby="title"
      >
        <form method="dialog">
          <button>閉じる</button>
        </form>
        {selected() && detail(selected()!)}
      </dialog>
    </main>
  );
}
render(Demo, document.getElementById("app")!);
