"""Supervise one local web server. Build before stopping our own container."""
import http.client
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time
import uuid


def installation(root):
    # Homebrew replaces the opt link and can remove the original keg.
    if root.name == "libexec" and root.parent.parent.name == "kifu":
        cellar = root.parent.parent.parent
        if cellar.name == "Cellar":
            return cellar.parent / "opt/kifu/libexec"
    return root


def snapshot(root, mode):
    root = root.resolve(strict=True)
    version = (root / "VERSION").read_text().strip()
    if mode == "production":
        return root, version
    files = [root / "Dockerfile", root / ".dockerignore", root / "LICENSE"]
    for folder in ("front", "backend"):
        for directory, dirs, names in os.walk(root / folder):
            dirs[:] = [d for d in dirs if d not in ("node_modules", "dist", ".mutator")]
            files.extend(Path(directory) / name for name in names if name != ".DS_Store")
    stamps = []
    for path in sorted(files):
        stat = path.stat()
        stamps.append((path, stat.st_mtime_ns, stat.st_size))
    return root, version, stamps


def prepare(root, mode):
    data = subprocess.check_output(
        ["bin/kifu", "--mode", mode, "serve"], cwd=root,
        env={**os.environ, "KIFU_PREPARE": "1"})
    if not data.endswith(b"serve\0"):
        raise ValueError("invalid launch arguments")
    return [os.fsdecode(arg) for arg in data[:-1].split(b"\0")]


def idle(port, generation):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=1)
    try:
        conn.request("GET", "/api/reload")
        state = json.load(conn.getresponse())
        return state["generation"] == generation and not state["busy"]
    except (OSError, http.client.HTTPException, ValueError, KeyError):
        return False
    finally:
        conn.close()


class Server:
    def __init__(self, root, args, directory):
        self.generation = uuid.uuid4().hex
        self.cid = Path(directory) / self.generation
        self.process = subprocess.Popen([
            sys.executable, "-I", "bin/voice.py", "--cidfile", str(self.cid),
            "-e", "KIFU_GENERATION=" + self.generation, *args
        ], cwd=root, start_new_session=True)

    def missing_image(self, image):
        # Exit 125 also covers port conflicts. Retry only before container
        # creation and only when the prepared image actually disappeared.
        if self.process.returncode != 125 or self.cid.exists():
            return False
        result = subprocess.run(["docker", "image", "inspect", image],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return result.returncode != 0

    def stop(self):
        if self.process.poll() is not None:
            return
        if self.cid.exists() and self.cid.read_text().strip():
            subprocess.run(["docker", "stop", "-t", "65", self.cid.read_text().strip()],
                           stdout=subprocess.DEVNULL, check=True)
        else:
            self.process.terminate()
        self.process.wait(timeout=10)


def watch(root, mode, port, directory):
    current = snapshot(root, mode)
    active = prepare(current[0], mode)
    server = Server(current[0], active, directory)
    attempted = current
    pending = None
    retried = False
    try:
        while True:
            if server.process.poll() is not None:
                if retried or not server.missing_image(active[-2]):
                    return server.process.returncode
                retried = True
                active = prepare(current[0], mode)
                server = Server(current[0], active, directory)
                continue
            time.sleep(1)
            try:
                changed = snapshot(root, mode)
                if changed != attempted:
                    time.sleep(0.4)
                    if snapshot(root, mode) != changed:
                        continue
                    attempted = changed
                    pending = None
                    if changed == current:
                        continue
                    print("棋譜: 更新を検知しました。ビルド中…", file=sys.stderr)
                    candidate = prepare(changed[0], mode)
                    if snapshot(root, mode) != changed:
                        attempted = current
                        continue
                    if candidate == active and current[0] == changed[0]:
                        current = changed
                        continue
                    pending = candidate
                    print("棋譜: 編集・録音が終わり次第、更新します。", file=sys.stderr)
            except (OSError, ValueError, subprocess.CalledProcessError) as exc:
                print(f"棋譜: 更新できません。現在の版を維持します。{exc}", file=sys.stderr)
                continue
            if pending and idle(port, server.generation):
                server.stop()
                server = Server(changed[0], pending, directory)
                current, active = changed, pending
                pending = None
                retried = False
    finally:
        server.stop()


def interrupt(signum, frame):
    raise KeyboardInterrupt


if __name__ == "__main__":
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, interrupt)
    root = installation(Path.cwd())
    os.chdir("/")
    try:
        with tempfile.TemporaryDirectory() as directory:
            sys.exit(watch(root, sys.argv[1], int(sys.argv[2]), directory))
    except KeyboardInterrupt:
        sys.exit(130)
