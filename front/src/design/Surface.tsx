import { createEffect, onCleanup } from "solid-js";
import { mount, type MountOptions, type SurfaceModel } from "../interactive/index.ts";
import { Action } from "./ui";
import "../interactive/style.css";
import styles from "./Surface.module.css";

export function Surface(props: {
  model: SurfaceModel;
  question?: string;
  changed?: MountOptions["onChange"];
  disabled?: boolean;
}) {
  // Create Action before the ref runs. mount adds text and listeners to each copy.
  const template = (
    <div>
      <Action />
    </div>
  ) as HTMLDivElement;
  let view: ReturnType<typeof mount>;
  function attach(host: HTMLDivElement) {
    view = mount(host, props.model, {
      locale: "ja-JP",
      question: props.question,
      disabled: props.disabled,
      button: () => template.firstElementChild!.cloneNode(false) as HTMLButtonElement,
      onChange: (id, value, values) => props.changed?.(id, value, values),
    });
  }
  createEffect(
    () => !!props.disabled,
    (value) => view.setDisabled(value),
  );
  onCleanup(() => view.destroy());
  return <div class={styles.host} ref={attach} />;
}
