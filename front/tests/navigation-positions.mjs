import assert from "node:assert/strict";

export function assertStable(frames, step) {
  assert.ok(frames.length > 1, "比較するフレームがありません");
  for (const [index, frame] of frames.entries()) {
    for (const [i, label] of ["本文", "見出し", "追加ボタン"].entries()) {
      const context = `${step} のフレーム${index}・${label}`;
      assert.ok(frame[i], `${context} が表示されていません`);
      for (const [axis, name] of ["x", "y"].entries()) {
        const start = frames[0][i][axis];
        const value = frame[i][axis];
        assert.ok(
          Math.abs(start - value) <= 1,
          `${context} の ${name} 座標が ${start}px から ${value}px に移動しました`,
        );
      }
    }
  }
}
