// tokens.css の共通変数は画面側で上書きしない。画面独自の変数は定義できる。
import { tokens } from "../tokens.mjs";

export default function check(prop) {
  if (tokens.has(prop)) return "共通変数の上書きは禁止です";
}
