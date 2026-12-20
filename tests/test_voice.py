from datetime import date
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import AsyncMock, Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bin"))
import voice

QUERY = {"query": "配色", "parent": None, "mode": None}
SEARCH = {"text": "配色を検索", "program": [{"name": "search", "args": QUERY}]}
TODO = {"name": "add_todo", "args": {"target": "#7", "title": "動作確認"}}


def app_server(text, *events, phase=None):
    messages = [
        {"id": 1, "result": {}},
        {"id": 2, "result": {"account": {"type": "chatgpt"}}},
        {"id": 3, "result": {"data": [{"model": "old"}, {"model": "test", "inputModalities": ["audio"]}]}},
        {"id": 4, "result": {"thread": {"id": "test"}}},
        *events,
        {"id": 5, "result": {}},
        {"method": "item/completed", "params": {"item": {"type": "agentMessage", "text": text, "phase": phase}}},
        {"method": "turn/completed", "params": {"turn": {"status": "completed"}}},
    ]
    server = Mock()
    server.stdout.readline = AsyncMock(side_effect=[json.dumps(m).encode() for m in messages])
    server.stdin.drain = AsyncMock()
    return server


def sent(server):
    messages = [json.loads(call.args[0]) for call in server.stdin.write.call_args_list]
    return {m["method"]: m["params"] for m in messages}


class VoiceTest(unittest.IsolatedAsyncioTestCase):
    @patch.dict("os.environ", {"KIFU_ENABLE_HOOKS": "0"})
    async def test_status_without_audio_or_turn(self):
        server = app_server("")
        self.assertEqual(await voice.dictate(server, None), {"ready": True, "command": True})
        self.assertEqual(list(sent(server)), ["initialize", "initialized", "account/read", "model/list"])

    @patch.dict("os.environ", {"KIFU_ENABLE_HOOKS": "1", "KIFU_HOOK_DIR": "/hooks"})
    async def test_status_exposes_only_whether_hooks_are_enabled(self):
        self.assertEqual(await voice.dictate(app_server(""), None),
                         {"ready": True, "command": True, "hooks": True})

    async def test_command_uses_bundled_functions_only(self):
        server = app_server(json.dumps(SEARCH))
        self.assertEqual(await voice.dictate(server, *voice.decode_recording(b"command:AAA=\n")), SEARCH)
        requests = sent(server)
        self.assertEqual(list(requests), ["initialize", "initialized", "account/read", "model/list",
                                          "thread/start", "turn/start"])
        thread = requests["thread/start"]
        self.assertNotIn("dynamicTools", thread)
        self.assertEqual(thread["environments"], [])
        self.assertIn(str(date.today()), thread["baseInstructions"])
        for name in ("SKILL.md", "functions.json"):
            self.assertIn((voice.SKILL / name).read_text(encoding="utf-8"), thread["baseInstructions"])
        schema = requests["turn/start"]["outputSchema"]
        program = schema["properties"]["program"]
        self.assertEqual(program["type"], "array")
        choices = [c["properties"] for c in program["items"]["anyOf"]]
        args = next(c["args"] for c in choices if c["name"]["enum"] == ["search"])
        self.assertFalse(args["additionalProperties"])
        self.assertEqual(set(args["required"]), QUERY.keys())
        self.assertEqual(args["properties"]["query"]["type"], "string")
        self.assertEqual(args["properties"]["mode"]["type"], ["string", "null"])

    async def test_commands_keep_order_and_reject_invalid_programs_in_full(self):
        result = {"text": "動作確認を追加して、8番をアーカイブして",
                  "program": [TODO, {"name": "archive_item", "args": {"target": "#8"}}]}
        server = app_server(json.dumps(result))
        self.assertEqual(await voice.dictate(server, b"\0\0", command=True), result)
        many = dict(result, program=[TODO] * 25)
        self.assertEqual(voice.parse_command(json.dumps(many), voice.FUNCTIONS), many)
        for program in (TODO, [TODO, None], [TODO, {"name": "exec", "args": {}}]):
            server = app_server(json.dumps(dict(result, program=program)))
            with self.subTest(program=program), self.assertRaises(voice.Unavailable):
                await voice.dictate(server, b"\0\0", command=True)

    async def test_only_final_answers_are_candidates(self):
        for phase in ("commentary", "partial_answer"):
            server = app_server(json.dumps(SEARCH), phase=phase)
            with self.subTest(phase=phase), self.assertRaises(voice.Unavailable):
                await voice.dictate(server, b"\0\0", command=True)
        server = app_server(json.dumps(SEARCH), phase="final_answer")
        self.assertEqual(await voice.dictate(server, b"\0\0", command=True), SEARCH)

    async def test_dictation_preserves_json_as_text(self):
        text = json.dumps(SEARCH)
        server = app_server(text)
        self.assertEqual(await voice.dictate(server, *voice.decode_recording(b"AAA=\n")), {"text": text})
        requests = sent(server)
        self.assertEqual(requests["thread/start"]["baseInstructions"], voice.INSTRUCTIONS)
        self.assertNotIn("outputSchema", requests["turn/start"])

    async def test_server_requests_and_tool_events_are_refused(self):
        for event in ({"id": 8, "method": "item/tool/call"},
                      {"id": 9, "method": "item/commandExecution/requestApproval"},
                      {"method": "item/started", "params": {"item": {"type": "commandExecution"}}}):
            server = app_server('{"text":"不明","program":[]}', event)
            with self.subTest(event=event), self.assertRaises(PermissionError):
                await voice.dictate(server, b"\0\0", command=True)
            self.assertEqual(server.stdin.write.call_count, 6)
        for line in (b'{"method":"command/exec"}', b"command:../../file", b"exec:AAA="):
            with self.subTest(line=line), self.assertRaises(ValueError):
                voice.decode_recording(line)

    def test_validate_command_before_returning_it(self):
        functions = json.loads((voice.SKILL / "functions.json").read_text(encoding="utf-8"))
        unclear = {"text": "不明", "program": []}
        self.assertEqual(voice.parse_command(json.dumps(unclear), functions), unclear)
        for call in ({"name": "command/exec", "args": {}},
                     {"name": "search", "args": {"query": "配色"}},
                     {"name": "search", "args": {"mode": None, "parent": None}},
                     {"name": "search", "args": dict(QUERY, query=None)},
                     {"name": "search", "args": dict(QUERY, mode=1)},
                     {"name": "search", "args": dict(QUERY, path="x")}):
            with self.subTest(call=call), self.assertRaises(ValueError):
                voice.parse_command(json.dumps({"text": "検索", "program": [call]}), functions)
        for invalid in ('{}', '{"text":" ", "program":[]}', '説明 {"text":"不明","program":[]}'):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                voice.parse_command(invalid, functions)
