"""Set one Notion status property without putting the API token in argv."""
import http.client
import json
import os
import sys


def update(prop, status, page_id):
    token = os.getenv("NOTION_TOKEN")
    if not token:
        sys.exit("notion.status: NOTION_TOKEN を設定してください")
    body = {"properties": {prop: {"status": {"name": status}}}}
    conn = http.client.HTTPSConnection("api.notion.com", timeout=20)
    try:
        conn.request("PATCH", "/v1/pages/" + page_id, json.dumps(body), {
            "Authorization": "Bearer " + token,
            "Content-Type": "application/json",
            "Notion-Version": "2026-12-01",
        })
        response = conn.getresponse()
        if response.status != 200:
            sys.exit(f"notion.status: HTTP {response.status}")
    except (OSError, http.client.HTTPException, ValueError):
        sys.exit("notion.status: Notion への接続またはリクエストに失敗しました")
    finally:
        conn.close()


if __name__ == "__main__":
    update(*sys.argv[1:])
