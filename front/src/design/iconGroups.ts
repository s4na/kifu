export const groups = [
  {
    label: "よく使うアイコン",
    icon: "star",
    names:
      "bug square-plus search wrench rocket file-text sliders-horizontal message-circle git-pull-request coffee circle-check triangle-exclamation-point calendar clock lightbulb users flask-conical paintbrush lock star flag target bookmark heart thumbs-up eye bell pin link paperclip send check",
  },
  {
    label: "リアクション",
    icon: "face-slightly-smiling",
    names:
      "face-slightly-smiling face-grinning face-slightly-smiling-plus face-neutral face-slightly-frowning face-angry face-expressionless ghost heart heart-handshake thumbs-up thumbs-down hand hand-helping handshake party-popper sparkles flame zap award trophy crown gem gift cake coffee pizza ice-cream-cone sun moon rainbow umbrella",
  },
  {
    label: "作業と予定",
    icon: "clipboard-list",
    names:
      "clipboard-list list-checks square-check circle-check calendar calendar-days calendar-check calendar-clock alarm-clock clock timer hourglass clock-arrow-left repeat refresh-cw pause play flag milestone target goal bookmark pin tags inbox archive briefcase notebook-pen file-text folder-kanban chart-no-axes-combined presentation",
  },
  {
    label: "開発",
    icon: "code",
    names:
      "bug bug-off code terminal git-branch git-commit-horizontal git-pull-request git-merge git-fork git-graph laptop monitor smartphone server database cloud cloud-upload hard-drive network wifi globe package boxes container workflow test-tube flask-conical wrench hammer settings shield-check lock",
  },
  {
    label: "コミュニケーション",
    icon: "messages-square",
    names:
      "message-circle messages-square message-square-text message-circle-question-mark send at-sign mail mail-open phone video mic headphones megaphone bell bell-ring radio rss share-2 users user user-plus contact book-open languages speech audio-lines link paperclip face-slightly-smiling heart handshake",
  },
  {
    label: "デザインと素材",
    icon: "palette",
    names:
      "palette paintbrush pencil pen-tool brush pipette blend contrast swatch-book image images camera film file-music video play clapperboard frame crop layers shapes ruler type baseline italic text-align-start layout-grid panels-top-left mouse-pointer-2 wand-sparkles sparkles scissors",
  },
  {
    label: "記号と矢印",
    icon: "shapes",
    names:
      "check x plus minus equal circle-check circle-x circle-question-mark info triangle-exclamation-point octagon-exclamation-point ban hash percent asterisk infinity arrow-up arrow-right arrow-down arrow-left arrow-up-right arrow-down-right arrow-left-right undo redo rotate-cw chevron-right chevrons-right circle square triangle diamond",
  },
  { label: "すべて", icon: "grid-3x3", names: "" },
];

const recentKey = "kifu.recentIcons";
export function recentIcons() {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(recentKey) ?? "[]");
    return Array.isArray(entries)
      ? entries.filter((n): n is string => typeof n === "string").slice(0, 8)
      : [];
  } catch {
    return [];
  }
}
export function rememberIcon(name: string) {
  try {
    localStorage.setItem(
      recentKey,
      JSON.stringify([name, ...recentIcons().filter((n) => n !== name)].slice(0, 8)),
    );
  } catch {
    // Picking icons also works when storage is disabled.
  }
}
