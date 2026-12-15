import { api } from "./client";

// These calls are checked by tsc only.
export function checkRequestTypes() {
  const item = { kind: "issue", title: "メモ" } as const;
  api.POST("/api/save", { body: item });
  api.POST("/api/save", { body: { ...item, id: 1, version: 2 } });

  // @ts-expect-error アーカイブ用のデータは保存できない
  api.POST("/api/save", { body: { id: 1, archived: true } });
  // @ts-expect-error 更新には版番号が必要
  api.POST("/api/save", { body: { ...item, id: 1 } });
  // @ts-expect-error 新規作成では版番号を指定しない
  api.POST("/api/save", { body: { ...item, version: 2 } });
  // @ts-expect-error 保存は POST のみ
  api.GET("/api/save");
}
