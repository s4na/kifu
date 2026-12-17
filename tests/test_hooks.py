import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bin"))
import hooks


class HookTest(unittest.TestCase):
    def test_cli_drains_events_without_polluting_stdout_or_recursing(self):
        runner = Path(__file__).resolve().parents[1] / "bin/hooks.py"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "bin").mkdir()
            launcher = root / "bin/kifu"
            launcher.write_text("""#!/bin/sh
echo '{"id":1}' > "$KIFU_HOOK_DIR/1.json"
echo '{"id":2}' > "$KIFU_HOOK_DIR/2.json"
echo 'partial' > "$KIFU_HOOK_DIR/3"
echo 'cli result'
""")
            launcher.chmod(0o700)
            hook = root / ".config/kifu/hooks/personal/issue-updated"
            hook.parent.mkdir(parents=True)
            hook.write_text("""#!/bin/sh
echo "$KIFU_ENV $KIFU_ENABLE_HOOKS" >> result
cat >> result
echo 'hook output'
exit 7
""")
            hook.chmod(0o700)
            result = subprocess.run(
                [sys.executable, "-I", runner, "personal", "issue", "edit", "1"],
                cwd=root, env={**os.environ, "HOME": tmp, "KIFU_ENABLE_HOOKS": "1"},
                capture_output=True, text=True, check=True)
            self.assertEqual(result.stdout, "cli result\n")
            self.assertEqual(result.stderr.count("exit 7"), 2)
            self.assertEqual((root / "result").read_text(),
                             'personal 0\n{"id":1}\npersonal 0\n{"id":2}\n')

    def test_only_entering_a_status_runs_its_commands(self):
        routes = {key: [[key]] for key in hooks.STATUSES}
        routes["issue_updated"] = [["all"]]

        def match(**event):
            return list(hooks.matching_commands(routes, event))

        for status in ("backlog", "todo", "in_progress", "waiting", "done"):
            self.assertEqual(match(action="move", to_status=status), [["all"], [status]])
        self.assertEqual(match(action="edit", issue={"status": "done"}), [["all"]])
        self.assertEqual(match(action="move"), [["all"]])
        self.assertEqual(match(action="restore"), [["all"]])
        self.assertEqual(match(action="undo", entered_archive=True), [["all"], ["archived"]])
        self.assertEqual(match(action="edit", to_status="done", issue={"archived_at": "2026-01-01"}),
                         [["all"]])

    @unittest.skipUnless(Path("/usr/bin/ruby").exists(), "requires system Ruby")
    def test_mode_specific_yaml_and_multiple_commands(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"HOME": tmp}):
            root = Path(tmp)
            (root / "kifu.yaml").write_text("""
production:
  hooks:
    on_status:
      done:
        - command: should-not-run
personal:
  hooks:
    enabled: true
    on_status:
      done:
        - command: ~/missing
        - command: ~/record
          args: [first]
        - command: ~/record
          args: [second]
      archived:
        - command: ~/record
          args: [archived]
""")
            self.assertEqual(hooks.configured_hooks("production"), {})
            script = root / "record"
            script.write_text('#!/bin/sh\necho "$1" >> "$HOME/out"\ncat >> "$HOME/out"\n')
            script.chmod(0o700)
            done = '{"to_status":"done"}\n'
            archive = '{"action":"archive","entered_archive":true}\n'
            (root / "1.json").write_text(done)
            (root / "2.json").write_text(archive)
            with patch("sys.stderr"):
                hooks.dispatch(root, hooks.configured_hooks("personal"), "personal")
            self.assertEqual((root / "out").read_text(),
                             f"first\n{done}second\n{done}archived\n{archive}")
