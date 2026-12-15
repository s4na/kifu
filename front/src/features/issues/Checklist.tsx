import type { Item } from "../../generated/bindings";
import styles from "./Checklist.module.css";
import { Check } from "../../design/ui";
import { createSignal, For } from "solid-js";
import { api, message } from "../../api/client";
export function Checklist(props: { item: Item; onError: (message: string) => void }) {
  const item = props.item;
  const todos = item.todos ?? [];
  const [states, setStates] = createSignal(todos.map((todo) => todo.done));
  const [pending, setPending] = createSignal(new Set<number>());
  async function change(index: number, done: boolean) {
    if (pending().has(index)) return;
    setPending((old) => new Set(old).add(index));
    const todo = todos[index];
    setStates((old) => old.with(index, done));
    try {
      await api("check", { id: item.id, index, title: todo.title, done });
      todo.done = done;
    } catch (e) {
      setStates((old) => old.with(index, todo.done));
      props.onError(message(e));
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
