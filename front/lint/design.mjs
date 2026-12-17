import { inlineRule } from "./inline.mjs";
import { styleRules } from "./styles.mjs";
import useAction from "./rules/use-action.mjs";
import useCheck from "./rules/use-check.mjs";
import useDialog from "./rules/use-dialog.mjs";
import useViewTabs from "./rules/use-view-tabs.mjs";

export default {
  meta: { name: "kifu" },
  rules: {
    "use-action": useAction,
    "use-check": useCheck,
    "use-dialog": useDialog,
    "use-view-tabs": useViewTabs,
    ...Object.fromEntries(
      Object.entries(styleRules).map(([name, check]) => [name, inlineRule(check)]),
    ),
  },
};
