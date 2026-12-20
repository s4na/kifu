import { createSignal, For } from "solid-js";
import type { Block } from "./blocks";
import { Action } from "../design/ui";
import styles from "./Surface.module.css";

export type Values = ReadonlyMap<string, string>;

// Append-only blocks keep their identity. Each response owns its edits independently of the stream.
export function Surface(props: {
  blocks: Block[];
  changed?: (values: Values) => void;
  disabled?: boolean;
  answer?: { id: string; value: string; choose: (value: string) => void };
}) {
  const [values, setValues] = createSignal<Values>(new Map());
  function get(id: string) {
    if (props.answer?.id === id) return props.answer.value;
    const edited = values().get(id);
    if (edited !== undefined) return edited;
    const field = props.blocks.find((b) => b.type === "slider" && b.id === id);
    return field?.type === "slider" ? String(field.value) : "";
  }
  function change(id: string, value: string) {
    if (props.disabled) return;
    if (props.answer?.id === id) return props.answer.choose(value);
    const next = new Map(values()).set(id, value);
    setValues(next);
    props.changed?.(next);
  }
  function render(block: Block) {
    switch (block.type) {
      case "heading":
        return <strong class={styles.title}>{block.text}</strong>;
      case "text":
        return <p>{block.text}</p>;
      case "choice":
        return (
          <fieldset>
            <legend>{block.label}</legend>
            <div class={styles.options}>
              {block.options.map((v) => (
                <Action
                  disabled={props.disabled}
                  aria-pressed={get(block.id) === v ? "true" : "false"}
                  onClick={() => change(block.id, v)}
                >
                  {v}
                </Action>
              ))}
            </div>
          </fieldset>
        );
      case "input":
        return (
          <label>
            {block.label}
            <input
              type="text"
              disabled={props.disabled}
              maxlength={2000}
              value={get(block.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.isComposing) e.preventDefault();
              }}
              onInput={(e) => change(block.id, e.currentTarget.value)}
            />
          </label>
        );
      case "slider":
        return (
          <label>
            <span>
              {block.label} <b>{get(block.id)}</b>
            </span>
            <input
              type="range"
              disabled={props.disabled}
              min={block.min}
              max={block.max}
              value={get(block.id)}
              onInput={(e) => change(block.id, e.currentTarget.value)}
            />
          </label>
        );
      case "metric":
        return (
          <div class={styles.metric}>
            {block.label}
            <output>
              {(Number(get(block.source)) * block.factor).toLocaleString("ja-JP", {
                maximumFractionDigits: 6,
              })}
              {block.unit}
            </output>
          </div>
        );
      case "table":
        return (
          <div class={styles.table}>
            <table>
              <thead>
                <tr>
                  {block.rows[0].map((cell) => (
                    <th scope="col">{cell}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.slice(1).map((row) => (
                  <tr>
                    {row.map((cell) => (
                      <td>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
    }
  }
  return (
    <div class={styles.surface}>
      <For each={props.blocks}>
        {(block) => {
          const when = "when" in block && block.when;
          if (!when) return render(block);
          const source = props.blocks.find((b) => b.type === "choice" && b.id === when[0]);
          return (
            <>
              {get(when[0]) === when[1]
                ? render(block)
                : props.disabled && (
                    <details>
                      <summary>
                        {source?.type === "choice" && source.label}「{when[1]}」の場合
                      </summary>
                      {render(block)}
                    </details>
                  )}
            </>
          );
        }}
      </For>
    </div>
  );
}
