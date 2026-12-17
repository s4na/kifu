// 文字サイズと太さを直接指定せず、共通変数を使う。

export default function check(prop, value) {
  if (
    /^font(?:-size|-weight)?$/.test(prop) &&
    /\b(?:\d+(?:\.\d+)?(?:px|rem|em|pt|%)|[1-9]00|(?<!-)bold)(?![\w-])/i.test(value)
  )
    return "文字サイズと太さには共通変数を使ってください";
}
