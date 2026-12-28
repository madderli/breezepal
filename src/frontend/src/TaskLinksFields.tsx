import { useState } from "react";
import { statusLabels, type Board, type TaskLink } from "./model";

const directions = {
  predecessor: "对方先执行",
  successor: "当前任务先执行",
  parallel: "可并行执行",
};
const maxLinks = 20;

export function TaskLinksFields({ board, links, onChange, taskId }: {
  board: Board;
  links: TaskLink[];
  onChange: (links: TaskLink[]) => void;
  taskId?: string;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const selected = new Set(links.map((link) => link.taskId));
  const spaces = new Map(board.workspaces.map((space) => [space.id, space]));
  const tasks = new Map(board.tasks.map((task) => [task.id, task]));
  const groups = new Map<string, Board["tasks"]>();
  for (const task of board.tasks) {
    if (task.id === taskId) continue;
    const space = spaces.get(task.workspace);
    if (![task.title, task.id, space?.name, space?.shortName].some((value) => value?.toLowerCase().includes(term))) continue;
    const group = groups.get(task.workspace) ?? [];
    group.push(task);
    groups.set(task.workspace, group);
  }

  const remove = (id: string) => onChange(links.filter((link) => link.taskId !== id));

  return (
    <>
      <h3><span>02</span>关联任务</h3>
      <details className="task-link-picker">
        <summary>选择关联任务 <span>已选 {links.length} 项</span></summary>
        <input aria-label="搜索任务" value={query} placeholder="搜索任务名称、编号或工作空间"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault(); }} />
        {links.length >= maxLinks && <p className="wsd-section-description" role="status">最多可关联 20 项任务。</p>}
        <div className="task-link-results" role="region" aria-label="可关联任务">
          {[...groups].map(([id, candidates]) => (
            <div className="task-link-group" key={id}>
              <h4>{spaces.get(id)?.name ?? id}</h4>
              {candidates.map((task) => (
                <label className="task-link-option" key={task.id}>
                  <input type="checkbox" checked={selected.has(task.id)}
                    disabled={links.length >= maxLinks && !selected.has(task.id)}
                    onChange={(event) => {
                      if (event.target.checked) onChange([...links, { taskId: task.id, direction: "parallel" }]);
                      else remove(task.id);
                    }} />
                  <span>{task.title}</span>
                  <small>{task.id} · {statusLabels[task.status]}</small>
                </label>
              ))}
            </div>
          ))}
          {!groups.size && <p className="wsd-section-description" role="status">
            {term ? "没有匹配的任务。" : "暂无可关联的任务。"}
          </p>}
        </div>
      </details>
      {links.length > 0 && (
        <ul className="task-link-selected" aria-label="已选关联任务">
          {links.map((link) => {
            const task = tasks.get(link.taskId);
            const name = task?.title ?? link.taskId;
            return (
              <li className="task-link-row" key={link.taskId}>
                <div>
                  <strong>{name}</strong>
                  <div className="task-link-meta">
                    {task && <>{spaces.get(task.workspace)?.name ?? task.workspace} · </>}{link.taskId}
                  </div>
                </div>
                <select aria-label={`与 ${name} 的执行顺序`} value={link.direction} onChange={(event) => {
                  const direction = event.target.value as TaskLink["direction"];
                  onChange(links.map((item) => item.taskId === link.taskId ? { ...item, direction } : item));
                }}>
                  {Object.entries(directions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <button type="button" aria-label={`移除关联 ${name}`} onClick={() => remove(link.taskId)}>移除</button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
