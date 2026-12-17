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
        routes = {key: [hooks.Route([key])] for key in hooks.STATUSES}
        routes["issue_updated"] = [hooks.Route(["all"])]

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


class AdapterTest(unittest.TestCase):
    def test_custom_and_inline_commands_receive_each_matching_url_as_one_argument(self):
        routes = hooks.routes({
            "adapters": {"sync": {"match": "example.org/items/*", "command": "sync-item",
                                  "args": ["--ticket", "{url}"]}},
            "on_status": {"done": [{"adapter": "sync"}, {"command": "notify"}]},
            "issue_updated": [{"match": "other.example/*", "command": "log", "args": ["{url}"]}],
        })
        first = "https://EXAMPLE.org/items/1?name=$(echo)&a=2#fragment"
        second = "http://example.org/items/2"
        other = "https://other.example/task"
        event = {"to_status": "done", "issue": {"related_urls": [
            first, first, second, other, "https://example.org.invalid/items/3",
            "https://example.org@other.example.invalid/items/4", "https://example.org/other"]}}
        self.assertEqual(list(hooks.matching_commands(routes, event)), [
            ["log", other], ["sync-item", "--ticket", first],
            ["sync-item", "--ticket", second], ["notify"]])
        self.assertEqual(list(hooks.matching_commands(routes, {"to_status": "done"})), [["notify"]])

    def test_github_limits_repository_and_ignores_pull_request_and_duplicate(self):
        rule = hooks.route({"adapter": "github.close", "match": "github.com/example/app/issues/*"}, {})
        issue = "https://github.com/example/app/issues/42"
        self.assertEqual(list(rule.expand([
            issue + "?x=1", issue + "#issuecomment-1", "https://github.com/example/app/pull/2",
            "https://github.com/example/other/issues/1", "https://github.com/example/app/issues/new",
            "https://github.com.example.org/example/app/issues/3",
        ])), [["gh", "issue", "close", issue]])

    def test_notion_page_links_and_database_popup(self):
        rule = hooks.route({"adapter": "notion.status", "property": "進捗", "status": "完了"}, {})
        page = "0123456789abcdef0123456789abcdef"
        current = f"https://app.notion.com/p/{page}"
        self.assertEqual([cmd[-1] for cmd in rule.expand([current])], [page])
        links = [current, "https://app.notion.com/other/" + "b" * 32,
                 f"https://www.notion.so/workspace/Title-{page}?source=copy_link",
                 "https://notion.so/01234567-89ab-cdef-0123-456789abcdef",
                 f"https://www.notion.so/{page}?p=" + "a" * 32,
                 f"https://example.org/{page}", "https://www.notion.so/invalid"]
        self.assertEqual([cmd[-3:] for cmd in rule.expand(links)],
                         [["進捗", "完了", page], ["進捗", "完了", "a" * 32]])

    def test_notion_request_uses_fixed_endpoint_and_configured_status(self):
        import json
        import notion_status
        with patch.dict(os.environ, {"NOTION_TOKEN": "test"}), \
                patch("notion_status.http.client.HTTPSConnection") as connect:
            conn = connect.return_value
            conn.getresponse.return_value.status = 200
            notion_status.update("進捗", "完了", "a" * 32)
            self.assertEqual(connect.call_args.args[0], "api.notion.com")
            method, path, data, headers = conn.request.call_args.args
            self.assertEqual((method, path), ("PATCH", "/v1/pages/" + "a" * 32))
            self.assertEqual(json.loads(data), {"properties": {"進捗": {"status": {"name": "完了"}}}})
            self.assertEqual(headers["Authorization"], "Bearer test")
            conn.getresponse.return_value.status = 403
            with self.assertRaisesRegex(SystemExit, "403"):
                notion_status.update("進捗", "完了", "a" * 32)

    def test_invalid_event_does_not_stop_later_hooks(self):
        with tempfile.TemporaryDirectory() as tmp, patch("sys.stderr"), patch("hooks.invoke") as invoke:
            root = Path(tmp)
            (root / "1.json").write_text('{"issue":{"related_urls":null}}')
            (root / "2.json").write_text('{"to_status":"done"}')
            hooks.dispatch(root, {"done": [hooks.Route(["notify"])]}, "personal")
            invoke.assert_called_once()

    def test_invalid_rules_do_not_turn_into_unconditional_commands(self):
        for entry in ({"command": "run", "macth": "example.org/items/*"},
                      {"adapter": "unknown"}, {"adapter": "notion.status"},
                      {"command": "run", "match": None}, {"command": "run", "match": "*.org/*"},
                      {"command": "run", "args": ["{url}"]}, {"command": "{url}", "match": "example.org/*"}):
            with self.subTest(entry=entry), self.assertRaises(ValueError):
                hooks.route(entry, {})
