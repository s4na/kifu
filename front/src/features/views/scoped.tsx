import { api, unwrap } from "../../api/client";
import type { Config, ScopedView } from "../../generated/bindings";

export function scopeLabel(config: Config, teamId?: string) {
  if (!teamId) return "自分だけ";
  return config.directory?.teams?.find((team) => team.id === teamId)?.name ?? teamId;
}

export function ViewScope(props: {
  config: Config;
  value: string;
  fixed: boolean;
  change: (scope: string) => void;
}) {
  const choices = props.config.directory?.teams?.filter((team) =>
    team.members?.includes(props.config.me!),
  );
  return (
    <label>
      ビューの共有範囲
      <select
        value={props.value}
        disabled={props.fixed}
        onChange={(e) => props.change(e.currentTarget.value)}
      >
        <option value="personal">自分だけ</option>
        {choices?.map((team) => (
          <option value={"team:" + team.id}>チーム · {team.name}</option>
        ))}
        <option value="shared">全員</option>
      </select>
      <small>イシュー自体の公開範囲は変わりません。</small>
    </label>
  );
}

export function saveScopedView(
  view: ScopedView | undefined,
  scope: string,
  data: { title?: string; mode?: string; query?: string },
) {
  return api
    .POST("/api/scoped-view/save", {
      body: {
        id: view?.id ?? 0,
        version: view?.version ?? 0,
        team_id: scope.startsWith("team:") ? scope.slice(5) : undefined,
        title: data.title ?? "",
        mode: data.mode ?? "list",
        query: data.query ?? "",
      },
    })
    .then(unwrap);
}

export function deleteScopedView({ id, team_id, version }: ScopedView) {
  return api.POST("/api/scoped-view/delete", { body: { id, team_id, version } }).then(unwrap);
}
