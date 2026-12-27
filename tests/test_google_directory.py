import io
import json
import os
from pathlib import Path
import runpy
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit


SCRIPT = Path(__file__).resolve().parents[1] / "bin" / "kifu-google-directory"


def page(**values):
    return io.BytesIO(json.dumps(values).encode())


class GoogleDirectoryTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "google.json"
        self.path.write_text("previous")
        self.requests = []

    def export(self, responses, *options):
        def fetch(request, timeout):
            url = urlsplit(request.full_url)
            self.assertEqual(request.get_method(), "GET")
            self.assertEqual((url.scheme, url.netloc), ("https", "admin.googleapis.com"))
            self.assertEqual(request.get_header("Authorization"), "Bearer sample-token")
            self.assertNotIn("sample-token", request.full_url)
            self.requests.append((url.path, parse_qs(url.query)))
            response = responses.pop(0)
            if isinstance(response, Exception):
                raise response
            return response

        argv = [str(SCRIPT), "--output", str(self.path), *options]
        with patch.dict(os.environ, KIFU_GOOGLE_ACCESS_TOKEN="sample-token"), \
                patch.object(sys, "argv", argv), patch("urllib.request.urlopen", fetch):
            runpy.run_path(str(SCRIPT), run_name="__main__")
        self.assertFalse(responses)
        self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)
        return json.loads(self.path.read_text())

    def test_selected_groups_pagination_and_indirect_members(self):
        user = dict(id="123", name=dict(displayName="ＸＸＸ　ＸＸ", fullName="サンプル"),
                    primaryEmail="blue@example.invalid",
                    organizations=[dict(title="開発"), dict(title="開発"), dict(title="企画")])
        others = [dict(user, id=f"u{i}", **flags) for i, flags in enumerate([
            {"archived": True}, {"suspended": True}, {"isGuestUser": True},
            {"includeInGlobalAddressList": False}, {"primaryEmail": "other@example.invalid"}
        ])]
        member = dict(id="123", type="USER")
        data = self.export([
            page(users=[user], nextPageToken="user page"),
            page(users=others),
            page(groups=[dict(id="g0", name="対象外")], nextPageToken="group page"),
            page(groups=[dict(id="g1", name="開発部"), dict(id="g2", name="夏の企画")]),
            page(members=[member, dict(id="g2", type="GROUP")], nextPageToken="member page"),
            page(members=[member, dict(id="external", type="USER")] +
                 [dict(id=other["id"], type="USER") for other in others[:4]]),
            page(),
        ], "--team", "g1", "--group", "g2")
        self.assertEqual(data, {
            "users": [dict(id="google:123", nickname="ＸＸＸ　ＸＸ", email="blue@example.invalid", jobs=["企画", "開発"])],
            "teams": [dict(id="google:g1", name="開発部", members=["google:123"])],
            "groups": [dict(id="google:g2", name="夏の企画", members=[])],
        })
        self.assertEqual([q["pageToken"][0] for _, q in self.requests if "pageToken" in q],
                         ["user page", "group page", "member page"])
        self.assertEqual(self.requests[0][1]["customer"], ["my_customer"])
        self.assertEqual(self.requests[4][0], "/admin/directory/v1/groups/g1/members")
        self.assertEqual(self.requests[4][1]["includeDerivedMembership"], ["true"])

    def test_all_keeps_unassigned_users_and_ids_when_profiles_change(self):
        for nickname in ("ＸＸＸ　ＸＸ", "ＸＸＸＸ　ＸＸＸ"):
            data = self.export([
                page(users=[dict(id="123", primaryEmail="blue@example.invalid", name=dict(fullName=nickname))]),
                page(groups=[dict(id="g1", name="開発部")]),
                page(),
            ], "--all", "--team", "g1")
            self.assertEqual(data["users"][0]["id"], "google:123")
            self.assertEqual(data["users"][0]["nickname"], nickname)
            self.assertEqual(data["groups"], [])
            self.assertEqual(data["teams"][0]["id"], "google:g1")

    def test_long_names_and_invalid_labels(self):
        user = dict(id="123", primaryEmail="blue@example.invalid", name={"displayName": "Ｘ" * 256})
        data = self.export([page(users=[user]), page()], "--all")
        self.assertEqual(data["users"][0]["nickname"], "Ｘ" * 256)
        previous = self.path.read_bytes()
        for responses in (
            [page(users=[dict(user, name={"displayName": "Ｘ" * 257})]), page()],
            [page(users=[dict(user, organizations=[{"title": "企画\n開発"}])]), page()],
            [page(users=[user]), page(groups=[dict(id="g", name="営" * 257)]), page()],
        ):
            with self.assertRaises(SystemExit):
                self.export(responses, "--all")
            self.assertEqual(self.path.read_bytes(), previous)

    def test_errors_leave_previous_file_intact_without_leaking_details(self):
        for responses in (
            [page(users=[dict(id="123", primaryEmail="blue@example.invalid")]), page()],
            [page(nextPageToken="same"), page(nextPageToken="same")],
            [page(users=[dict(id="123")])],
            [page(), page(groups=[dict(id="g1", name="開発部")]), HTTPError("", 403, "sample-token", {}, None)],
        ):
            with self.assertRaises(SystemExit) as stopped:
                self.export(responses, "--team", "g1")
            self.assertNotIn("sample-token", str(stopped.exception))
            self.assertEqual(self.path.read_text(), "previous")
