"""Run a mode-specific host hook for events from one kifu invocation."""
import json
import os
from pathlib import Path
import signal
import stat
import subprocess
import sys
import tempfile


STATUSES = {"backlog", "todo", "in_progress", "waiting", "done", "archived"}


def commands(entries):
    if not isinstance(entries, list):
        raise ValueError("hooks のコマンドはリストで指定してください")
    result = []
    for entry in entries:
        path = entry.get("command") if isinstance(entry, dict) else None
        if not isinstance(path, str) or not path or "\0" in path:
            raise ValueError("hooks の command に実行ファイルを指定してください")
        args = entry.get("args", [])
        if not isinstance(args, list) or not all(isinstance(a, str) and "\0" not in a for a in args):
            raise ValueError("hooks の args は文字列のリストで指定してください")
        result.append([os.path.expanduser(path), *args])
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
            by_status = hooks.get("on_status", {})
            if not isinstance(by_status, dict) or not by_status.keys() <= STATUSES:
                raise ValueError("hooks.on_status に指定したステータスを確認してください")
            result = {key: commands(value) for key, value in by_status.items()}
            if "issue_updated" in hooks:
                result["issue_updated"] = commands(hooks["issue_updated"])
            return result
    legacy = Path.home() / ".config/kifu/hooks" / mode / "issue-updated"
    if os.getenv("KIFU_ENABLE_HOOKS") == "1" and legacy.is_file() and os.access(legacy, os.X_OK):
        return {"issue_updated": [[str(legacy)]]}
    return {}


def matching_commands(hooks, event):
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
