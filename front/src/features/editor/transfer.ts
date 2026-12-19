import { browserURL } from "../../app/route";
import type { Draft } from "../../app/workspace";
import { itemURL, withReturn } from "../../app/pages";
import { transaction } from "./drafts";
import type { Comment } from "../../generated/bindings";

export type Transfer = {
  item: Draft;
  images: [string, File][];
  comment: string;
  reply?: Comment;
  draftId: string;
};
export async function maximize(data: Transfer) {
  const id = crypto.randomUUID();
  // A one-use handoff in the same origin keeps unsaved content out of URLs and server logs.
  await transaction((store) => store.put({ ...data, id }));
  location.assign(browserURL(withReturn(itemURL(data.item)) + "#expand=" + id));
}
export async function takeTransfer(editor: Draft): Promise<Transfer | undefined> {
  const id = new URLSearchParams(location.hash.slice(1)).get("expand");
  if (!id) return;
  const result = await transaction<Transfer | undefined>((store) => store.get(id));
  if (!result?.item || result.item.id !== editor.id || result.item.kind !== editor.kind) return;
  await transaction((store) => store.delete(id));
  history.replaceState(history.state, "", location.pathname + location.search);
  return result;
}
