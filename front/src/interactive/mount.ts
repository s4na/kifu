import type { Block } from "./blocks.ts";
import { checks, ratings, scoreMatrix, weights } from "./comparison.ts";
import type { SurfaceModel, Values } from "./model.ts";

export type MountOptions = {
  locale?: string;
  disabled?: boolean;
  button?: () => HTMLButtonElement;
  onChange?: (id: string, value: string, values: Values) => void;
};

// Keep DOM and subscriptions local to this mount. No global IDs, HTML, or scripts.
export function mount(host: HTMLElement, model: SurfaceModel, options: MountOptions = {}) {
  const doc = host.ownerDocument;
  function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const root = el("div");
  root.className = "interactive-ui";
  const format = new Intl.NumberFormat(options.locale, { maximumFractionDigits: 6 });
  const updates: ((values: Values) => void)[] = [];
  const events = new AbortController();
  let disabled = !!options.disabled;
  let count = 0;

  function edit(id: string, value: string) {
    if (disabled || !model.setValue(id, value)) return;
    options.onChange?.(id, value, model.values);
  }

  function select(id: string, label: string, choices: string[], empty = "未評価") {
    const input = el("select");
    input.setAttribute("aria-label", label);
    for (const value of choices) {
      const option = el("option", value || empty);
      option.value = value;
      input.append(option);
    }
    input.addEventListener("change", () => edit(id, input.value), events);
    updates.push((values) => {
      input.disabled = disabled;
      input.value = values.get(id)!;
    });
    return input;
  }

  function render(block: Block) {
    switch (block.type) {
      case "matrix": {
        const source = model.blocks.find((b) => "id" in b && b.id === block.source);
        if (source?.type !== "choice") throw new Error("比較する選択肢がありません。");
        const wrap = el("div");
        wrap.className = "interactive-table interactive-matrix";
        const table = el("table");
        table.createCaption().textContent =
          "評価は1〜5点で、高いほど好ましい案です。重み0の行は合計から除きます。";
        const header = table.createTHead().insertRow();
        for (const text of ["評価軸と重み", ...source.options]) {
          const th = el("th", text);
          th.scope = "col";
          header.append(th);
        }
        const body = table.createTBody();
        for (const row of block.rows) {
          const tr = body.insertRow();
          const axis = el("th", row.label);
          axis.scope = "row";
          axis.append(select(row.id, row.label + "の重み", weights));
          tr.append(axis);
          row.cells.forEach((cell, i) => {
            const rating = select(
              row.id + "." + i,
              source.options[i] + "・" + row.label + "の評価",
              ratings,
            );
            tr.insertCell().append(rating, el("div", cell.reason));
          });
        }
        const total = table.createTFoot().insertRow();
        total.append(el("th", "参考点"));
        const outputs = source.options.map(() => {
          const output = el("output");
          total.insertCell().append(output);
          return output;
        });
        updates.push((values) => {
          const { points, max } = scoreMatrix(block, values);
          outputs.forEach((output, i) => {
            output.textContent = !max
              ? "重みなし"
              : points[i] === null
                ? "未評価あり"
                : points[i] + " / " + max;
            header.cells[i + 1].classList.toggle(
              "interactive-selected",
              values.get(block.source) === source.options[i],
            );
          });
        });
        wrap.append(table);
        return wrap;
      }
      case "checklist": {
        const group = el("fieldset");
        group.className = "interactive-checklist";
        const status = el("output");
        group.append(el("legend", block.label), status);
        for (const item of block.items) {
          const label = el("label", item.label);
          label.append(select(item.id, item.label, checks, "未確認"));
          group.append(label);
        }
        updates.push((values) => {
          const states = block.items.map((item) => values.get(item.id));
          const failed = states.filter((v) => v === "NG").length;
          const missing = states.filter((v) => !v).length;
          status.textContent =
            "OK " + (states.length - failed - missing) + "　NG " + failed + "　未確認 " + missing;
          status.classList.toggle("interactive-failed", failed > 0);
        });
        return group;
      }
      case "diff": {
        const wrap = el("div");
        const pre = el("pre");
        pre.className = "interactive-diff";
        for (const line of block.text.split("\n")) {
          const span = el("span", line + "\n");
          if (line.startsWith("+")) span.className = "interactive-added";
          if (line.startsWith("-")) span.className = "interactive-removed";
          pre.append(span);
        }
        wrap.append(el("strong", block.label), pre);
        return wrap;
      }
      case "heading":
        return el("strong", block.text);
      case "text":
        return el("p", block.text);
      case "choice": {
        const group = el("fieldset");
        const buttons = el("div");
        group.append(el("legend", block.label), buttons);
        for (const value of block.options) {
          const button = options.button?.() ?? el("button");
          button.type = "button";
          button.textContent = value;
          button.addEventListener("click", () => edit(block.id, value), events);
          updates.push((values) => {
            button.disabled = disabled;
            button.setAttribute("aria-pressed", String(values.get(block.id) === value));
          });
          buttons.append(button);
        }
        return group;
      }
      case "input":
      case "slider": {
        const label = el("label");
        const input = el("input");
        if (block.type === "slider") {
          input.type = "range";
          input.min = String(block.min);
          input.max = String(block.max);
          const row = el("span", block.label);
          const number = el("b");
          row.append(number);
          label.append(row);
          updates.push((values) => {
            number.textContent = values.get(block.id)!;
          });
        } else {
          input.type = "text";
          input.maxLength = 2000;
          input.addEventListener(
            "keydown",
            (e) => {
              if (e.key === "Enter" && !e.isComposing) e.preventDefault();
            },
            events,
          );
          label.append(block.label);
        }
        input.addEventListener("input", () => edit(block.id, input.value), events);
        updates.push((values) => {
          input.disabled = disabled;
          const value = values.get(block.id)!;
          if (input.value !== value) input.value = value;
        });
        label.append(input);
        return label;
      }
      case "metric": {
        const metric = el("div", block.label);
        metric.className = "interactive-metric";
        const output = el("output");
        updates.push((values) => {
          output.textContent =
            format.format(Number(values.get(block.source)) * block.factor) + block.unit;
        });
        metric.append(output);
        return metric;
      }
      case "table": {
        const wrap = el("div");
        wrap.className = "interactive-table";
        const table = el("table");
        const head = table.createTHead();
        const body = table.createTBody();
        block.rows.forEach((cells, i) => {
          const row = (i ? body : head).insertRow();
          for (const text of cells) {
            if (i) row.append(el("td", text));
            else {
              const th = el("th", text);
              th.scope = "col";
              row.append(th);
            }
          }
        });
        wrap.append(table);
        return wrap;
      }
    }
  }

  function update() {
    const blocks = model.blocks;
    while (count < blocks.length) {
      const block = blocks[count++];
      const node = render(block);
      const when = "when" in block && block.when;
      if (!when) root.append(node);
      else {
        const field = blocks.find((b) => b.type === "choice" && b.id === when[0]);
        const other = el("details");
        other.append(
          el("summary", (field?.type === "choice" ? field.label : "") + " · " + when[1]),
        );
        root.append(other);
        updates.push((values) => {
          const match = values.get(when[0]) === when[1];
          other.hidden = match || !disabled;
          if (match) {
            if (node.parentNode !== root) other.before(node);
          } else if (node.parentNode !== other) other.append(node);
        });
      }
    }
    const values = model.values;
    for (const apply of updates) apply(values);
  }

  update();
  host.append(root);
  const unsubscribe = model.subscribe(update);
  return {
    setDisabled(value: boolean) {
      disabled = value;
      update();
    },
    destroy() {
      unsubscribe();
      events.abort();
      root.remove();
    },
  };
}
