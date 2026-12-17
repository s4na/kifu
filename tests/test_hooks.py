import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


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
            hook = root / "issue-updated"
            hook.write_text("""#!/bin/sh
echo "$KIFU_ENV $KIFU_ENABLE_HOOKS" >> result
cat >> result
echo 'hook output'
exit 7
""")
            hook.chmod(0o700)
            result = subprocess.run(
                [sys.executable, "-I", runner, hook, "personal", "issue", "edit", "1"],
                cwd=root, env={**os.environ, "KIFU_ENABLE_HOOKS": "1"},
                capture_output=True, text=True, check=True)
            self.assertEqual(result.stdout, "cli result\n")
            self.assertEqual(result.stderr.count("exit 7"), 2)
            self.assertEqual((root / "result").read_text(),
                             'personal 0\n{"id":1}\npersonal 0\n{"id":2}\n')
