import { changeListing } from "../../app/pages";
import { Action } from "../../design/ui";
import { modes } from "./names";

export function BoardSwitch(props: { board: boolean; change?: (mode: "list" | "kanban") => void }) {
  const next = (): "list" | "kanban" => (props.board ? "list" : "kanban");
  return (
    <Action
      icon={next()}
      onClick={() => (props.change ? props.change(next()) : changeListing("mode", next()))}
    >
      {modes[next()]}
    </Action>
  );
}
