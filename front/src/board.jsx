import styles from "./app.module.css";
import { Check } from "./design/ui";
import { createSignal, For } from "solid-js";
import { api } from "./api";

function Checklist(props) {
  const item = props.item;
  const [states, setStates] = createSignal(item.todos.map((todo) => todo.done));
  const [pending, setPending] = createSignal(new Set());
  async function change(index, done) {
    if (pending().has(index)) return;
    setPending((old) => new Set(old).add(index));
    const todo = item.todos[index];
    setStates((old) => old.with(index, done));
    try {
      await api("check", { id: item.id, index, title: todo.title, done });
      todo.done = done;
    } catch (e) {
      setStates((old) => old.with(index, todo.done));
      props.onError(e.message);
    } finally {
      setPending((old) => {
        const next = new Set(old);
        next.delete(index);
        return next;
      });
    }
  }
  return (
    <div>
      <div class={styles.progress}>
        <progress
          aria-label="Todoの進捗"
          max={item.todos.length}
          value={states().filter(Boolean).length}
        />
        <span>
          {states().filter(Boolean).length}/{item.todos.length}
        </span>
      </div>
      <For each={item.todos}>
        {(todo, n) => (
          <label class={styles.task}>
            <Check
              label={todo.title}
              pending={pending().has(n())}
              checked={states()[n()]}
              change={(done) => change(n(), done)}
            />
            <span>{todo.title}</span>
          </label>
        )}
      </For>
    </div>
  );
}

export function Board(props) {
  let dragged, board;
  function clear() {
    board.querySelectorAll("[data-target], [data-before], [data-dragging]").forEach((el) => {
      el.removeAttribute("data-target");
      el.removeAttribute("data-before");
      el.removeAttribute("data-dragging");
    });
    dragged = undefined;
  }
  function preview(e) {
    if (!dragged) return;
    e.preventDefault();
    const column = e.currentTarget;
    const before = Array.from(column.querySelectorAll("article:not([data-dragging])")).find(
      (el) => {
        const box = el.getBoundingClientRect();
        return e.clientY < box.top + box.height / 2;
      },
    );
    board.querySelectorAll("[data-target], [data-before]").forEach((el) => {
      el.removeAttribute("data-target");
      el.removeAttribute("data-before");
    });
    column.setAttribute("data-target", "");
    before?.setAttribute("data-before", "");
    return Number(before?.dataset.id) || 0;
  }
  async function drop(e, status) {
    if (!dragged) return;
    const id = dragged;
    const before_id = preview(e);
    clear();
    try {
      await api("move", { id, status, before_id });
      await props.refresh();
    } catch (err) {
      props.onError(err.message);
    }
  }
  const group = (status) =>
    props.rows
      .filter((i) => i.status === status)
      .sort((a, b) => (a.board_order || Infinity) - (b.board_order || Infinity));
  return (
    <div
      class={styles.kanban}
      ref={(el) => {
        board = el;
      }}
    >
      {Object.entries(props.statuses).map(([status, title]) => (
        <section data-column={status} onDragOver={preview} onDrop={(e) => drop(e, status)}>
          <h3>
            <span>{title}</span>
            <small>{group(status).length}</small>
          </h3>
          <For each={group(status)}>
            {(i) => (
              <article
                data-id={i.id}
                draggable="true"
                onDragStart={(e) => {
                  dragged = i.id;
                  e.dataTransfer.setData("text/plain", String(i.id));
                  e.dataTransfer.effectAllowed = "move";
                  e.currentTarget.setAttribute("data-dragging", "");
                }}
                onDragEnd={clear}
              >
                <button class={styles.title} onClick={() => props.edit(i)}>
                  {i.title}
                </button>
                {i.todos?.length > 0 && <Checklist item={i} onError={props.onError} />}
                {props.metadata(i)}
                <button
                  class={styles.subissue}
                  aria-label={i.title + " にサブイシューを追加"}
                  onClick={() => props.edit({ kind: "issue", parent_id: i.id })}
                >
                  ＋
                </button>
              </article>
            )}
          </For>
        </section>
      ))}
    </div>
  );
}
