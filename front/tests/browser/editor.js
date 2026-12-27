function check(condition, message) {
  if (!condition) throw new Error(message);
}

async function until(read, message) {
  const end = performance.now() + 15000;
  while (performance.now() < end) {
    const value = read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(message);
}

async function diagrams(root) {
  const results = new WeakMap();
  function receive(event) {
    if (event.origin !== "null") return;
    for (const frame of root.querySelectorAll("iframe")) {
      if (event.source === frame.contentWindow && results.has(frame))
        results.set(frame, event.data);
    }
  }
  window.addEventListener("message", receive);
  try {
    return await until(() => {
      // Follow the current frames if the preview is rendered again.
      const frames = [...root.querySelectorAll("iframe")];
      check(frames.length === 2, "Missing Mermaid frames");
      for (const frame of frames) {
        if (results.has(frame)) continue;
        check(frame.sandbox.value === "allow-scripts", "Mermaid sandbox changed");
        check(frame.srcdoc.includes("default-src 'none'"), "Mermaid CSP missing");
        results.set(frame, null);
        frame.srcdoc += '<script src="/observer.js"></script>';
      }
      const rendered = frames.map((frame) => results.get(frame));
      return rendered.every(Boolean) && rendered;
    }, "Mermaid frames did not report their rendered results");
  } finally {
    window.removeEventListener("message", receive);
  }
}

function checkLayout(app, selector) {
  const doc = app.contentDocument;
  const root = doc.documentElement;
  const width = root.clientWidth;
  check(root.scrollWidth <= width, `Page overflows at ${width}px`);
  const rows = [...doc.querySelectorAll(selector)];
  check(rows.length, `Missing ${selector} at ${width}px`);
  for (const row of rows) {
    check(row.scrollWidth <= row.clientWidth, `${selector} overflows at ${width}px`);
    for (const tip of row.querySelectorAll('[role="tooltip"]')) {
      const name = tip.parentElement;
      check(
        name.scrollWidth <= name.clientWidth && name.scrollHeight <= name.clientHeight,
        `Assignee clipped in ${selector} at ${width}px`,
      );
    }
  }
}

async function views(app, find) {
  app.width = 800;
  app.src = "/design.html";
  const tab = await until(() => find('[role="tab"][data-tab-key="gantt"]'), "Design tabs missing");
  const examples = find("#progress + div");
  check(
    examples?.innerText.includes("未登録") && !examples.querySelector('[aria-valuemax="0"]'),
    "Empty progress must show 未登録 without a zero-range bar",
  );
  tab.click();
  await until(() => tab.getAttribute("aria-selected") === "true", "Gantt tab not selected");
  const list = tab.closest('[role="tablist"]');
  app.width = 320;
  await until(() => {
    const bounds = list.getBoundingClientRect();
    const selected = tab.getBoundingClientRect();
    return (
      list.scrollWidth > list.clientWidth &&
      selected.left >= bounds.left - 1 &&
      selected.right <= bounds.right + 1
    );
  }, "Selected tab clipped after narrowing the viewport");

  const name = "XXXXXXXXXX XXXXXXX";
  const profile = await until(
    () =>
      [...app.contentDocument.querySelectorAll('[role="tooltip"]')].find(
        (tip) => tip.querySelector("strong")?.textContent === name && tip.parentElement.offsetWidth,
      ),
    "Long profile missing",
  );
  profile.parentElement.scrollIntoView({ block: "center" });
  let painted = false;
  app.contentWindow.requestAnimationFrame(() => {
    painted = true;
  });
  await until(() => painted, "Profile scroll did not render");
  profile.parentElement.click();
  await until(() => {
    const bounds = profile.getBoundingClientRect();
    return (
      profile.matches(":popover-open") &&
      bounds.left >= 0 &&
      bounds.right <= app.contentDocument.documentElement.clientWidth
    );
  }, "Profile extends beyond the mobile viewport");
  check(profile.scrollWidth <= profile.clientWidth, "Long profile text truncated");

  app.contentWindow.scrollBy(0, 100);
  await until(() => !profile.matches(":popover-open"), "Profile left behind after scrolling");

  app.src = "/?p=/views/4";
  const tasks = await until(() => find('article[data-id="7"] details'), "Demo checklist missing");
  const assignee = tasks.closest("article").querySelector('[role="tooltip"]');
  check(
    assignee?.querySelector("strong")?.textContent === "ＸＸＸ　ＸＸ" &&
      assignee.textContent.includes("xxx.xx@example.invalid"),
    "Expected a full-width demo name and ASCII email",
  );
  for (const width of [1280, 768, 320]) {
    app.width = width;
    checkLayout(app, "article[data-id]");
    if (width === 768) {
      const column = find("section[data-column]");
      const tip = column.querySelector('[role="tooltip"]');
      tip.parentElement.focus();
      check(tip.matches(":popover-open"), "Keyboard focus did not open the profile");
      // The name should leave the board while still inside the window, behind the sidebar.
      column.parentElement.scrollLeft = column.getBoundingClientRect().width;
      await until(() => !tip.matches(":popover-open"), "Profile left outside the scrolled board");
    }
  }
  const progress = tasks.querySelector('[role="progressbar"]');
  check(
    progress?.textContent.includes("2 / 3") && progress.getAttribute("aria-valuenow") === "2",
    "Initial TODO count missing",
  );
  tasks.querySelector("summary").click();
  const task = tasks.querySelector('[role="checkbox"][aria-checked="false"]');
  task.click();
  await until(
    () =>
      !task.disabled &&
      progress.textContent.includes("3 / 3") &&
      progress.getAttribute("aria-valuenow") === "3" &&
      progress.getAttribute("aria-valuetext") === "3件中3件完了（100%）",
    "Visible and accessible progress did not update together",
  );

  app.src = "/?p=/issues";
  const issues = 'table[aria-label="イシュー"]';
  await until(() => find(issues + ' tbody [role="tooltip"]'), "Issue list missing");
  for (const width of [320, 768, 1280]) {
    app.width = width;
    checkLayout(app, issues);
    const row = find(issues + " tbody tr");
    const title = row.querySelector('th[scope="row"] button');
    const add = row.querySelector('button[aria-label$="にサブイシューを追加"]');
    // Exercise the entire title area, independent of the installed font.
    const extra = app.contentDocument.createTextNode("長いタイトル".repeat(15));
    title.append(extra);
    check(
      title.getBoundingClientRect().right <= add.getBoundingClientRect().left,
      `Title overlaps the add button at ${width}px`,
    );
    extra.remove();
  }
}

async function run() {
  const app = document.createElement("iframe");
  const issue = "/?p=/issues/7";
  app.width = 1280;
  app.height = 800;
  app.src = issue;
  document.body.append(app);
  const find = (selector) => app.contentDocument?.querySelector(selector);
  const body = await until(() => find("#body"), "Demo editor did not open");
  const markdown = [
    "**確認🍊**",
    "次の行",
    "",
    "<b>そのまま</b>",
    "",
    "[資料](https://example.org/) [メール](mailto:test@example.org)",
    "![外部画像](https://example.invalid/image.png)",
    "",
    "`#8`",
    "",
    "```mermaid",
    "flowchart LR",
    "A[開始] --> B[完了]",
    "```",
    "",
    "```mermaid",
    "not a diagram",
    "```",
  ].join("\n");
  body.value = markdown;
  body.dispatchEvent(new Event("input", { bubbles: true }));
  const button = [...app.contentDocument.querySelectorAll("button")].find(
    (b) => b.textContent.trim() === "プレビュー",
  );
  check(button, "Preview action missing");
  button.click();
  const strong = await until(
    () => find("#detail-form strong")?.textContent === "確認🍊" && find("#detail-form strong"),
    "Markdown not rendered",
  );
  const root = strong.parentElement.parentElement;
  check(root.querySelector("br") && root.textContent.includes("次の行"), "Line break lost");
  check(
    !root.querySelector("b") && root.textContent.includes("<b>そのまま</b>"),
    "Raw HTML interpreted",
  );
  check(
    !root.querySelector("img") && root.textContent.includes("外部画像"),
    "External image accepted",
  );
  check(
    root.querySelector("code")?.textContent === "#8" && !root.querySelector("code a"),
    "Code rewritten",
  );
  const link = root.querySelector("a[href]");
  check(
    link?.href === "https://example.org/" &&
      link.target === "_blank" &&
      link.relList.contains("noopener") &&
      link.relList.contains("noreferrer"),
    "External link handling changed",
  );
  check(
    root.querySelectorAll("a[href]").length === 1 && root.textContent.includes("メール"),
    "Unsupported link accepted",
  );
  const [valid, invalid] = await diagrams(root);
  check(valid.svg && valid.text.includes("開始") && valid.text.includes("完了"), "Diagram failed");
  check(!invalid.svg && invalid.text.includes("図を表示できません"), "Missing diagram error");
  find("#detail-form").requestSubmit();
  await until(
    () => !find("#body") && app.contentWindow.location.search !== "?p=/issues/7",
    "Save did not finish",
  );
  app.src = issue;
  const restored = await until(() => find("#body"), "Saved issue did not reopen");
  check(restored.value === markdown, "Body changed after saving and reopening");
  // A recovered draft alone must not be mistaken for a committed save.
  const response = await app.contentWindow.fetch("/api/list", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: 7, query: "archived:all" }),
  });
  check(
    response.ok && (await response.json())[0]?.body === markdown,
    "Saved body missing from SQLite",
  );
  await views(app, find);
}

try {
  await run();
  await fetch("/result", { method: "POST", body: "ok" });
} catch (error) {
  await fetch("/result", { method: "POST", body: String(error) });
}
