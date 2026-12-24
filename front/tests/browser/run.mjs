import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { preview } from "vite";

const chrome =
  process.env.CHROME_BIN ||
  (process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : "google-chrome");
const checks = await readFile(new URL("./editor.js", import.meta.url));
const observer = await readFile(new URL("./diagram.js", import.meta.url));
const result = Promise.withResolvers();
const server = await preview({
  root: "demo",
  configFile: false,
  preview: { host: "127.0.0.1", port: 0 },
  plugins: [
    {
      name: "browser-contracts",
      configurePreviewServer({ middlewares }) {
        middlewares.use((req, res, next) => {
          if (req.url === "/contracts") {
            res.setHeader("Content-Type", "text/html");
            res.end(
              '<!doctype html><meta charset="utf-8"><body><script type="module" src="/editor.js"></script>',
            );
          } else if (req.url === "/editor.js" || req.url === "/observer.js") {
            res.setHeader("Content-Type", "text/javascript");
            res.end(req.url === "/editor.js" ? checks : observer);
          } else if (req.method === "POST" && req.url === "/result") {
            req.setEncoding("utf8");
            let text = "";
            req.on("data", (chunk) => (text += chunk));
            req.on("end", () => {
              res.end();
              if (text === "ok") result.resolve();
              else result.reject(new Error(text));
            });
          } else next();
        });
      },
    },
  ],
});

const profile = await mkdtemp(join(tmpdir(), "kifu-browser-"));
const browser = spawn(
  chrome,
  [
    "--headless",
    "--log-level=3",
    "--no-first-run",
    "--disable-background-networking",
    "--user-data-dir=" + profile,
    "http://127.0.0.1:" + server.httpServer.address().port + "/contracts",
  ],
  { stdio: "inherit" },
);
browser.once("error", result.reject);
const closed = new Promise((resolve) => browser.once("close", resolve));
const timeout = setTimeout(() => result.reject(new Error("Browser contracts timed out")), 60000);
try {
  await Promise.race([
    result.promise,
    closed.then((code) => {
      throw new Error("Chrome exited before reporting results: " + code);
    }),
  ]);
  console.log("Browser contracts passed");
} finally {
  clearTimeout(timeout);
  browser.kill();
  await closed;
  await server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
