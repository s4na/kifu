import { completeTodo } from "./motion";
import type { Item } from "../../generated/bindings";
import styles from "./Checklist.module.css";
import { Check } from "../../design/ui";
import { createSignal, For } from "solid-js";
import { api, unwrap } from "../../api/client";
export function Checklist(props: {
  item: Item;
  readOnly?: boolean;
  onError: (error: unknown) => void;
}) {
  const item = props.item;
  const todos = item.todos ?? [];
  const [states, setStates] = createSignal(todos.map((todo) => todo.done));
  const [pending, setPending] = createSignal(false);
  const completed = () => states().filter(Boolean).length;
  let count: HTMLSpanElement;
  async function change(row: HTMLLabelElement, index: number, done: boolean) {
    if (pending()) return;
    setPending(true);
    const todo = todos[index];
    setStates((old) => old.with(index, done));
    try {
      const saved = await api
        .POST("/api/check", {
          body: {
            id: item.id,
            version: item.version,
            index,
            title: todo.title,
            done,
          },
        })
        .then(unwrap);
      item.version = saved.version;
      todo.done = done;
    } catch (e) {
      setStates((old) => old.with(index, todo.done));
      props.onError(e);
      return;
    } finally {
      setPending(false);
    }
    if (done)
      completeTodo(
        row,
        count,
        todos.every((t) => t.done),
      );
  }
  return (
    <details>
      <summary class={styles.progress}>
        進捗
        <span
          class={styles.track}
          role="progressbar"
          aria-label="TODOの進捗"
          aria-valuemax={todos.length}
          aria-valuenow={completed()}
        >
          <span
            class={styles.fill}
            style={{ transform: `scaleX(${completed() / todos.length})` }}
          />
        </span>
        <span
          ref={(el) => {
            count = el;
          }}
        >
          {completed()} / {todos.length}
        </span>
      </summary>
      <For each={todos}>
        {(todo, n) => {
          let row: HTMLLabelElement;
          return (
            <label
              ref={(el) => {
                row = el;
              }}
              class={styles.task}
            >
              <Check
                label={todo.title}
                pending={props.readOnly || pending()}
                checked={states()[n()]}
                change={(done) => change(row, n(), done)}
              />
              <span>{todo.title}</span>
            </label>
          );
        }}
      </For>
    </details>
  );
}
