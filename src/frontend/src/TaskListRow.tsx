import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { priorityLabels, statusLabels, type Task } from "./model";
import { PriorityDot } from "./TaskPriorityField";

export function dayNumber(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

export function taskDayLabel(date: Date, now: Date) {
  const days = dayNumber(now) - dayNumber(date);
  return days === 0 ? "今天" : days === 1 ? "昨天" : days > 1
    ? `${days}天前`
    : date.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}

export function taskDueLabel(task: Task, now: Date) {
  if (task.closedAt || !task.expectedDeliveryAt) return "";
  const days = dayNumber(new Date(task.expectedDeliveryAt)) - dayNumber(now);
  return days === 0 ? "今天到期" : days === 1 ? "明天到期" : "";
}

function deliveryLabel(task: Task, now: Date) {
  if (task.closedAt || !task.expectedDeliveryAt) return "";
  const date = new Date(task.expectedDeliveryAt);
  const days = dayNumber(date) - dayNumber(now);
  if (!Number.isFinite(days)) return "";
  if (days < 0) return `逾期${-days}天`;
  if (days <= 1) return taskDueLabel(task, now);
  if (days <= 6 - (now.getDay() + 6) % 7) return "本周" + "日一二三四五六"[date.getDay()] + "到期";
  return `${date.getMonth() + 1}/${date.getDate()} 到期`;
}

function progress(task: Task) {
  if (task.closedAt) return "任务已关闭";
  if (task.configurationIssue) return task.configurationIssue;
  if (task.statusReason) return task.statusReason;
  if (task.blockedBy?.length) return "等待前置任务完成";
  const step = task.steps.find((item) => item.status === task.status);
  return step?.detail || step?.name || ({
    pending: "等待启动", failed: "执行失败，需要处理", review: "需要确认执行结果",
    running: "任务正在执行", completed: "已完成，等待关闭", paused: "等待继续执行",
  } as Partial<Record<Task["status"], string>>)[task.status] || statusLabels[task.status];
}

export function taskUpdatedAt(task: Task) {
  const timestamps = [task.createdAt, task.closedAt, task.history.at(-1)?.split(" · ", 1)[0],
    ...(task.runs ?? []).map((run) => run.finishedAt || run.startedAt)];
  return timestamps.reduce<string>((latest, value) =>
    value && Number.isFinite(Date.parse(value)) && (!latest || Date.parse(value) > Date.parse(latest)) ? value : latest, "");
}

export function TaskListRow({ task, now, workspace, detail, actions, open, center = false, overview = false }: {
  task: Task;
  now: Date;
  workspace: string;
  detail?: ReactNode;
  actions?: ReactNode;
  open: () => void;
  center?: boolean;
  overview?: boolean;
}) {
  const priority = task.priority ?? "medium";
  const due = deliveryLabel(task, now);
  const state = task.closedAt ? "closed" : task.status;
  const label = statusLabels[state];
  if (center) {
    const started = task.runs?.reduce((latest, run) =>
      Date.parse(run.startedAt) > (latest ? Date.parse(latest) : 0) ? run.startedAt : latest, "");
    const date = started ? new Date(started) : null;
    const action = task.closedAt ? "" : task.configurationIssue ? "请检查配置" :
      task.blockedBy?.length ? "等待前置任务" : ({
        failed: "失败待处理", review: "请确认",
        completed: "请核对结果", paused: "可继续执行",
      } as Partial<Record<Task["status"], string>>)[task.status];
    const info = progress(task);
    return (
      <div className="shared-task-row center-task" data-state={state}>
        <button type="button" className="task-overview-item" onClick={open}
          title={task.id + " · " + task.title + " · 优先级：" + priorityLabels[priority] + "\n" + info}>
          <PriorityDot priority={priority} />
          <span className="workbench-task-name">
            <span className="shared-task-title">
              <span className="center-number">{task.id}</span>
              <strong>{task.title}</strong>
              {due && <span className="shared-task-deadline"><time dateTime={task.expectedDeliveryAt}
                title={task.expectedDeliveryAt?.replace("T", " ")}
                data-tone={due === "明天到期" ? "soon" : due === "今天到期" || due.startsWith("逾期") ? "urgent" : "later"}>{due}</time></span>}
            </span>
            <small className="workbench-task-meta">
              <span className="workbench-task-space">{workspace}</span>
              {action && <b>{action}</b>}
              <span className="shared-task-detail">{detail}{info}</span>
            </small>
          </span>
        </button>
        <span className="shared-task-status" data-state={state}>{label}</span>
        {date ? <time className="center-time" dateTime={started} title={"最近开始执行于 " + date.toLocaleString()}>
          {taskDayLabel(date, now)} {date.toTimeString().slice(0, 5)}
        </time> : <span className="center-time">—</span>}
        {actions && <div className="shared-task-actions">{actions}</div>}
      </div>
    );
  }
  const at = taskUpdatedAt(task);
  const date = new Date(at);
  return (
    <div className="shared-task-row">
      <button type="button" className={overview ? "task-overview-item" : "workbench-task-open"}
        onClick={open} title={`${task.id} · ${task.title} · 优先级：${priorityLabels[priority]}` +
          (at ? ` · 更新于${taskDayLabel(date, now)} ${date.toTimeString().slice(0, 5)}` : "")}>
        <PriorityDot priority={priority} />
        <span className="workbench-task-name">
          <span className="shared-task-title">
            <strong>{task.title}</strong>
            <span className="shared-task-id">{task.id}</span>
          </span>
          <small className="workbench-task-meta">
            <span className="workbench-task-space">{workspace}</span>
            <span className="shared-task-detail">· {detail}{progress(task)}</span>
          </small>
        </span>
      </button>
      {actions && <div className="shared-task-actions">{actions}</div>}
      <span className="shared-task-status" data-state={state}>{label}</span>
      <span className="shared-task-deadline">
        {due && <time dateTime={task.expectedDeliveryAt ?? undefined} title={task.expectedDeliveryAt?.replace("T", " ")}
          data-tone={due === "明天到期" ? "soon" : due === "今天到期" || due.startsWith("逾期") ? "urgent" : "later"}>{due}</time>}
      </span>
      <ChevronRight className="shared-task-chevron" size={18} aria-hidden="true" />
    </div>
  );
}
