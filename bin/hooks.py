"""Run a mode-specific host hook for events from one kifu invocation."""
from dataclasses import dataclass
from fnmatch import fnmatchcase
import json
import os
from pathlib import Path
import re
import signal
import stat
import subprocess
import sys
import tempfile
from urllib.parse import parse_qs, urlsplit


STATUSES = {"backlog", "todo", "in_progress", "waiting", "done", "archived"}


BUILTINS = {"github.close", "notion.status"}


def text(value):
    return isinstance(value, str) and bool(value.strip()) and "\0" not in value


def pattern_for(pattern):
    # Keep the authority literal. A wildcard must never match across hosts.
    if not text(pattern) or any(c in pattern for c in "?#@\\ "):
        raise ValueError("match にはホスト名とパスを指定してください")
    host, _, path = pattern.partition("/")
    if not re.fullmatch(r"[a-zA-Z0-9.-]+(:[0-9]+)?", host):
        raise ValueError("match のホスト名にはワイルドカードやスキームを使えません")
    return host.lower(), "/" + path


@dataclass
class Route:
    argv: list
    pattern: tuple = None
    adapter: str = ""

    def expand(self, urls):
        if not self.pattern and not self.adapter:
            yield self.argv
            return
        seen = set()
        for url in urls:
            try:
                parsed = urlsplit(url)
            except ValueError:
                continue
            host = parsed.netloc.lower()
            if parsed.scheme not in ("http", "https") or "@" in host:
                continue
            if self.pattern:
                domain, path = self.pattern
                if host != domain or not fnmatchcase(parsed.path or "/", path):
                    continue
            if self.adapter == "github.close":
                if host != "github.com" or not re.fullmatch(
                        r"/[a-zA-Z0-9-]+/[a-zA-Z0-9_.-]+/issues/[1-9][0-9]*/?", parsed.path):
                    continue
                target = "https://github.com" + parsed.path.rstrip("/")
                command = [*self.argv, target]
            elif self.adapter == "notion.status":
                target = notion_page_id(parsed)
                if not target:
                    continue
                command = [*self.argv, target]
            else:
                target = url
                command = [url if arg == "{url}" else arg for arg in self.argv]
            if target not in seen:
                seen.add(target)
                yield command


def notion_page_id(parsed):
    host = parsed.netloc.lower()
    if host == "app.notion.com":
        if not re.fullmatch(r"/p/[^/]+/?", parsed.path):
            return None
    elif host not in ("notion.so", "www.notion.so"):
        return None
    # A database URL with ?p=... opens a specific page inside the database.
    query = parse_qs(parsed.query, keep_blank_values=True)
    if "p" in query:
        value = query["p"][0]
    else:
        value = parsed.path.rstrip("/").split("/")[-1]
    match = re.search(r"(?:^|-)([0-9a-f]{32}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$", value, re.I)
    return match[1].replace("-", "").lower() if match else None


def route(entry, adapters):
    if not isinstance(entry, dict):
        raise ValueError("hooks の各項目に command または adapter を指定してください")
    name = entry.get("adapter", "")
    if "adapter" in entry:
        if not text(name) or name not in BUILTINS and name not in adapters:
            raise ValueError("未定義の adapter です")
        if name in adapters:
            if set(entry) != {"adapter"}:
                raise ValueError("自作の adapter では定義側に match とコマンドを指定してください")
            return adapters[name]
        allowed = {"adapter", "match"}
        if name == "notion.status":
            allowed.update(("property", "status"))
        if entry.keys() - allowed:
            raise ValueError("組み込み adapter の設定項目を確認してください")
    pattern = pattern_for(entry["match"]) if "match" in entry else None
    if name == "github.close":
        return Route(["gh", "issue", "close"], pattern, name)
    if name == "notion.status":
        prop, status = entry.get("property", "Status"), entry.get("status")
        if not text(prop) or not text(status):
            raise ValueError("notion.status の property と status は文字列で指定してください")
        cli = str(Path(__file__).with_name("notion_status.py"))
        return Route([sys.executable, "-I", cli, prop, status], pattern, name)
    if entry.keys() - {"command", "args", "match"}:
        raise ValueError("command の設定項目を確認してください")
    path, args = entry.get("command"), entry.get("args", [])
    if not text(path) or "{url}" in path:
        raise ValueError("hooks の command に固定の実行ファイルを指定してください")
    if not isinstance(args, list) or not all(isinstance(a, str) and "\0" not in a for a in args):
        raise ValueError("hooks の args は文字列のリストで指定してください")
    if any("{url}" in arg and (not pattern or arg != "{url}") for arg in args):
        raise ValueError("{url} は match と一緒に独立した引数として指定してください")
    return Route([os.path.expanduser(path), *args], pattern)


def routes(hooks):
    definitions = hooks.get("adapters", {})
    if not isinstance(definitions, dict):
        raise ValueError("hooks.adapters に名前と設定を指定してください")
    adapters = {}
    for name, spec in definitions.items():
        if not text(name) or name in BUILTINS or not isinstance(spec, dict) or "adapter" in spec:
            raise ValueError("自作の adapter の名前とコマンドを確認してください")
        adapters[name] = route(spec, {})
    by_status = hooks.get("on_status", {})
    if not isinstance(by_status, dict) or not by_status.keys() <= STATUSES:
        raise ValueError("hooks.on_status に指定したステータスを確認してください")
    result = {}
    for key, entries in {**by_status, "issue_updated": hooks.get("issue_updated", [])}.items():
        if not isinstance(entries, list):
            raise ValueError("hooks のコマンドはリストで指定してください")
        result[key] = [route(entry, adapters) for entry in entries]
    return result


def configured_hooks(mode):
    config = Path.home() / "kifu.yaml"
    if config.is_file():
        raw = subprocess.check_output(
            ["/usr/bin/ruby", "--disable-gems", str(Path(__file__).with_name("hook_config.rb")), mode])
        hooks = json.loads(raw)
        if hooks is not None:
            if not isinstance(hooks, dict) or hooks.get("enabled") is not True:
                return {}
            return routes(hooks)
    legacy = Path.home() / ".config/kifu/hooks" / mode / "issue-updated"
    if os.getenv("KIFU_ENABLE_HOOKS") == "1" and legacy.is_file() and os.access(legacy, os.X_OK):
        return {"issue_updated": [Route([str(legacy)])]}
    return {}


def matching_commands(hooks, event):
    if not isinstance(event, dict) or not isinstance(event.get("issue", {}), dict):
        raise ValueError("更新イベントの形式が不正です")
    urls = event.get("issue", {}).get("related_urls", [])
    if not isinstance(urls, list) or not all(text(url) for url in urls):
        raise ValueError("関連URLの形式が不正です")
    if "to_status" in event and not isinstance(event["to_status"], str):
        raise ValueError("ステータスの形式が不正です")
    for rule in matching_routes(hooks, event):
        yield from rule.expand(urls)


def matching_routes(hooks, event):
    yield from hooks.get("issue_updated", [])
    status = event.get("to_status")
    if event.get("entered_archive"):
        status = "archived"
    elif event.get("issue", {}).get("archived_at"):
        return
    if status in STATUSES:
        yield from hooks.get(status, [])


def invoke(command, event, mode):
    event.seek(0)
    process = subprocess.Popen(
        command, stdin=event, stdout=subprocess.DEVNULL, start_new_session=True,
        env={**os.environ, "KIFU_ENV": mode, "KIFU_ENABLE_HOOKS": "0"})
    try:
        code = process.wait(timeout=30)
        if code:
            print(f"issue-updated: exit {code}", file=sys.stderr)
    except subprocess.TimeoutExpired:
        print("issue-updated: timeout", file=sys.stderr)
    finally:
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()


def dispatch(directory, hooks, mode):
    for path in sorted(directory.glob("*.json")):
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(fd, "rb") as event:
                path.unlink()
                if not stat.S_ISREG(os.fstat(fd).st_mode):
                    continue
                for command in matching_commands(hooks, json.load(event)):
                    try:
                        invoke(command, event, mode)
                    except OSError as exc:
                        print(f"issue-updated: {exc}", file=sys.stderr)
        except (OSError, ValueError) as exc:
            print(f"issue-updated: {exc}", file=sys.stderr)


def run(mode, *args):
    hooks = configured_hooks(mode)
    launch = ["bin/kifu", "--mode", mode, *args]
    if not any(hooks.values()):
        os.execve(launch[0], launch, {**os.environ, "KIFU_ENABLE_HOOKS": "0"})
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp).resolve()
        child = subprocess.Popen(launch,
                                 env={**os.environ, "KIFU_HOOK_DIR": str(directory), "KIFU_ENABLE_HOOKS": "1"})
        for sig in (signal.SIGTERM, signal.SIGHUP):
            signal.signal(sig, lambda signum, frame: child.send_signal(signum))
        try:
            while child.poll() is None:
                dispatch(directory, hooks, mode)
                try:
                    child.wait(timeout=0.25)
                except subprocess.TimeoutExpired:
                    pass
            # CLI processes may exit before the first poll.
            dispatch(directory, hooks, mode)
            return child.returncode
        finally:
            if child.poll() is None:
                child.terminate()
                child.wait()


if __name__ == "__main__":
    try:
        sys.exit(run(*sys.argv[1:]))
    except (ValueError, subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
    except KeyboardInterrupt:
        sys.exit(130)
