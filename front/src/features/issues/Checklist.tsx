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
  async function change(index: number, done: boolean) {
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
    } finally {
      setPending(false);
    }
  }
  return (
    <div>
      <div class={styles.progress}>
        <progress
          aria-label="Todoの進捗"
          max={todos.length}
          value={states().filter(Boolean).length}
        />
        <span>
          {states().filter(Boolean).length}/{todos.length}
        </span>
      </div>
      <For each={todos}>
        {(todo, n) => (
          <label class={styles.task}>
            <Check
              label={todo.title}
              pending={props.readOnly || pending()}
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
