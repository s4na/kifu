import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from bin import watch


class WatchTest(unittest.TestCase):
    def test_sources_and_versions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ["VERSION", ".dockerignore", "Dockerfile", "LICENSE"]:
                (root / name).write_text("1.0.0")
            production = watch.snapshot(root, "production")
            for mode in ("development", "demo"):
                before = watch.snapshot(root, mode)
                for name in ("backend/dist/index.html", "front/node_modules/a.js",
                             "front/.mutator/snapshot.json", "backend/.mutator/report.json"):
                    path = root / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.touch()
                self.assertEqual(before, watch.snapshot(root, mode))
                for name in (
                    "backend/main.go",
                    "backend/internal/issue/model.go",
                    "front/src/features/views/ViewBar.tsx",
                    "front/src/generated/bindings.ts",
                ):
                    path = root / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text(mode)
                    after = watch.snapshot(root, mode)
                    self.assertNotEqual(before, after)
                    before = after
            self.assertEqual(production, watch.snapshot(root, "production"))
            (root / "VERSION").write_text("1.1.0")
            self.assertNotEqual(production, watch.snapshot(root, "production"))

    def test_homebrew_upgrade(self):
        with tempfile.TemporaryDirectory() as tmp:
            prefix = Path(tmp)
            link = prefix / "opt/kifu"
            link.parent.mkdir()
            for version in ("1.0.0", "1.0.1"):
                keg = prefix / "Cellar/kifu" / version
                (keg / "libexec").mkdir(parents=True)
                (keg / "libexec/VERSION").write_text(version)
                if link.exists():
                    link.unlink()
                else:
                    target = watch.installation(keg / "libexec")
                link.symlink_to(keg)
                self.assertEqual(watch.snapshot(target, "production"), ((keg / "libexec").resolve(), version))

    def test_missing_image_at_launch(self):
        for exits, inspect_code, expected in [
            ([125, 0], 1, 0),    # Image disappeared after preparation.
            ([125, 125], 1, 125),  # Retry only once.
            ([125], 0, 125),     # Port conflict or another run error.
            ([1], 1, 1),         # Application failure.
        ]:
            with self.subTest(exits=exits, inspect_code=inspect_code), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                (root / "VERSION").write_text("1.0.0")
                processes = [Mock(returncode=code, poll=Mock(return_value=code)) for code in exits]
                with patch.object(watch, "prepare", return_value=["kifu:local", "serve"]) as prepare, \
                     patch.object(watch.subprocess, "Popen", side_effect=processes), \
                     patch.object(watch.subprocess, "run", return_value=Mock(returncode=inspect_code)):
                    self.assertEqual(watch.watch(root, "production", 7410, tmp), expected)
                    self.assertEqual(prepare.call_count, len(exits))
