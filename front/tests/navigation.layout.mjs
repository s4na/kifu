import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { preview } from "vite";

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

async function position(locator) {
  await locator.waitFor();
  const { x, y } = await locator.boundingBox();
  return { x, y };
}

function stable(before, after, label) {
  for (const axis of ["x", "y"]) {
    assert.ok(
      Math.abs(before[axis] - after[axis]) <= 1,
      `${label} の ${axis} 座標が ${before[axis]}px から ${after[axis]}px に移動しました`,
    );
  }
}

for (const width of [375, 452, 1280]) {
  test(`${width}px で「今日」から一覧に移るときに本文と操作位置がずれない`, async (t) => {
    const page = await browser.newPage({ viewport: { width, height: 733 }, locale: "ja-JP" });
    t.after(() => page.close());
    await page.goto(server.resolvedUrls.local[0]);
    const main = page.getByRole("main");
    const heading = (name) => main.getByRole("heading", { name, exact: true, level: 2 });
    const add = main.getByRole("button", { name: "イシューを追加", exact: true });
    const title = await position(heading("今日"));
    const button = await position(add);
    const content = await position(main);
    const list = page.getByRole("link", { name: "すべてのイシュー", exact: true });
    if (width <= 720) {
      await page.getByRole("button", { name: "ナビゲーション", exact: true }).click();
      await list.waitFor();
      stable(content, await position(main), "メニューを開いたときの本文");
    }
    await list.click();
    await heading("イシュー").waitFor();
    stable(content, await position(main), "一覧の本文");
    stable(title, await position(heading("イシュー")), "見出し");
    stable(button, await position(add), "追加ボタン");
  });
}
