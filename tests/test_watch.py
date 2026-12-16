import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bin"))
import watch


class WatchTest(unittest.TestCase):
    def test_sources_and_versions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ["VERSION", ".dockerignore", "Dockerfile", "LICENSE"]:
                (root / name).write_text("1.0.0")
            production = watch.snapshot(root, "production")
            for mode in ("development", "demo"):
                before = watch.snapshot(root, mode)
                for name in ("backend/dist/index.html", "front/node_modules/a.js"):
                    path = root / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.touch()
                self.assertEqual(before, watch.snapshot(root, mode))
                for name in (
                    "backend/main.go",
                    "backend/internal/domain/issue/model.go",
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
