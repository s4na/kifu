import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { assertStable } from "./navigation-positions.mjs";

let server, browser;
before(async () => {
  server = await preview({
    root: "demo",
    configFile: false,
    preview: { host: "127.0.0.1", port: 0 },
  });
  browser = await chromium.launch({ channel: "chrome" });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

const list = (page) => page.getByRole("link", { name: "すべてのイシュー", exact: true });

async function openMenu(page) {
  await page.getByRole("button", { name: "ナビゲーション", exact: true }).click();
  await list(page).waitFor();
}

async function openList(page) {
  await list(page).click();
  await page.getByRole("heading", { name: "イシュー", exact: true, level: 2 }).waitFor();
}

// デモは同じ文書内でページを切り替える。要素は差し替わるため毎フレーム取得する。
function navigation(width, ...steps) {
  return async (t) => {
    const page = await browser.newPage({ viewport: { width, height: 733 }, locale: "ja-JP" });
    t.after(() => page.close());
    await page.goto(server.resolvedUrls.local[0]);
    await page.getByRole("heading", { name: "今日", exact: true, level: 2 }).waitFor();
    const trace = await page.evaluateHandle(() => {
      const frames = [];
      function sample() {
        frames.push(
          ["main", "main h2", 'main button[aria-label="イシューを追加"]'].map((selector) => {
            const rect = document.querySelector(selector)?.getBoundingClientRect();
            return rect?.width && rect.height ? [rect.x, rect.y] : null;
          }),
        );
        requestAnimationFrame(sample);
      }
      sample();
      return frames;
    });
    for (const step of steps) {
      await step(page);
      // メニューやタブのアニメーションが終わるまで、元の位置に戻る揺れも記録する。
      const frames = await trace.evaluate(async (frames) => {
        const until = performance.now() + 300;
        do {
          await new Promise((resolve) => requestAnimationFrame(resolve));
        } while (performance.now() < until);
        return frames;
      });
      assertStable(frames, step.name);
    }
  };
}

test("375px のメニューと一覧", navigation(375, openMenu, openList));
test("452px のメニューと一覧", navigation(452, openMenu, openList));
test("1280px の一覧", navigation(1280, openList));
