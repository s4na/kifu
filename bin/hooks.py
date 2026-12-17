"""Run a mode-specific host hook for events from one kifu invocation."""
import os
from pathlib import Path
import signal
import stat
import subprocess
import sys
import tempfile


def dispatch(directory, hook, mode):
    for path in sorted(directory.glob("*.json")):
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(fd, "rb") as event:
                path.unlink()
                if not stat.S_ISREG(os.fstat(fd).st_mode):
                    continue
                process = subprocess.Popen(
                    [hook], stdin=event, stdout=subprocess.DEVNULL, start_new_session=True,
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
        except OSError as exc:
            print(f"issue-updated: {exc}", file=sys.stderr)


def run(hook, mode, *args):
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp).resolve()
        child = subprocess.Popen(["bin/kifu", "--mode", mode, *args],
                                 env={**os.environ, "KIFU_HOOK_DIR": str(directory)})
        for sig in (signal.SIGTERM, signal.SIGHUP):
            signal.signal(sig, lambda signum, frame: child.send_signal(signum))
        try:
            while child.poll() is None:
                dispatch(directory, hook, mode)
                try:
                    child.wait(timeout=0.25)
                except subprocess.TimeoutExpired:
                    pass
            # CLI processes may exit before the first poll.
            dispatch(directory, hook, mode)
            return child.returncode
        finally:
            if child.poll() is None:
                child.terminate()
                child.wait()


if __name__ == "__main__":
    try:
        sys.exit(run(*sys.argv[1:]))
    except KeyboardInterrupt:
        sys.exit(130)
