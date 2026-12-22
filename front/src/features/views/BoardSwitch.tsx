import { changeListing } from "../../app/pages";
import { Action } from "../../design/ui";
import { modes } from "./names";

export function BoardSwitch(props: { board: boolean }) {
  const next = () => (props.board ? "list" : "kanban");
  return (
    <Action icon={next()} onClick={() => changeListing("mode", next())}>
      {modes[next()]}
    </Action>
  );
}
