import { Action } from "../../design/ui";
import { createSignal, For } from "solid-js";
import styles from "./RelatedLinks.module.css";

export function website(value: string) {
  try {
    const url = new URL(value);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url;
  } catch {
    return;
  }
}

export function RelatedLinks(props: {
  initial: string[];
  change: () => void;
  bind: (read: () => string[]) => void;
}) {
  const [links, setLinks] = createSignal(props.initial);
  let input: HTMLInputElement;
  props.bind(() => [...new Set([...links(), input.value.trim()].filter(Boolean))]);
  function add() {
    const value = input.value.trim();
    if (!value) return input.focus();
    if (!website(value)) {
      input.setCustomValidity("HTTP または HTTPS のURLを入力してください");
      input.reportValidity();
      return;
    }
    setLinks([...new Set([...links(), value])]);
    input.value = "";
    props.change();
    input.focus();
  }
  return (
    <fieldset class={styles.links}>
      <legend>関連URL</legend>
      <For each={links()}>
        {(raw) => {
          const url = website(raw);
          const [icon, setIcon] = createSignal(url?.protocol === "https:");
          return (
            <div>
              {icon() && url ? (
                <img
                  src={url.origin + "/favicon.ico?size=16"}
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  alt=""
                  onError={() => setIcon(false)}
                />
              ) : (
                <span aria-hidden="true">↗</span>
              )}
              <a href={url?.href} target="_blank" rel="noopener noreferrer" title={raw}>
                {url ? url.host + url.pathname + url.search + url.hash : raw}
              </a>
              <Action
                type="button"
                aria-label={raw + " を削除"}
                onClick={() => {
                  setLinks(links().filter((value) => value !== raw));
                  props.change();
                }}
              >
                ×
              </Action>
            </div>
          );
        }}
      </For>
      <div>
        <input
          type="url"
          ref={(el) => {
            input = el;
          }}
          aria-label="関連URL"
          placeholder="https://"
          onInput={(e) => e.currentTarget.setCustomValidity("")}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.isComposing) {
              e.preventDefault();
              add();
            }
          }}
        />
        <Action type="button" onClick={add}>
          追加
        </Action>
      </div>
    </fieldset>
  );
}
