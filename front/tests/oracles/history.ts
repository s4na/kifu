import { differs, pass, type ConstructedHistory, type Observation } from "@tanstack/oracles";
import type { Arbitrary } from "fast-check";

// 固定例とは別に、両シードで必須の操作を含む手順と、制約を加えない手順を生成する。
export function histories<T>(
  arbitrary: Arbitrary<T>,
  history: NoInfer<T>,
  required: NoInfer<ConstructedHistory<T>>,
  runs = 12,
) {
  return {
    arbitrary,
    fixed: [{ name: "境界例", history }],
    fixedSeeds: [7412],
    states: required.enters,
    constructed: [required],
    runs,
  };
}

export function check<T>(_: T, trace: readonly Observation[], expected: readonly unknown[]) {
  for (const [i, { checkpoint, value }] of trace.entries()) {
    const failure = differs(checkpoint, "操作後の状態", value, expected[i]);
    if (failure) return failure;
  }
  return differs("観測回数", "手順の長さ", trace.length, expected.length) ?? pass;
}

// 同じ入力で実データをまず検証し、特定の誤りを混ぜると検出できるかも確かめる。
export function fault<T>(name: string, change: (value: T) => T) {
  return {
    name,
    law: "操作後の状態",
    history: { fixed: "境界例" },
    corrupt(trace: readonly Observation[]) {
      const last = trace.at(-1)!;
      return trace.with(-1, { ...last, value: change(last.value as T) });
    },
  };
}
