import { useId } from "react";
import { ChevronDown, CircleHelp } from "lucide-react";
import { priorityLabels, taskPriorities, type TaskPriority } from "./model";
import { RequiredMark } from "./RequiredMark";

const rules: Record<TaskPriority, string> = {
  urgent: "影响已经发生或即将发生，后果重大，需要立即中断当前工作处理。",
  high: "必须在明确节点前处理，否则会阻塞发布、验收或关键协作。",
  medium: "属于正常交付范围，可以按计划推进，短期延后影响可控。",
  low: "可以延期，当前交付和其他人的工作仍可继续。",
};

export function PriorityDot({ priority }: { priority: TaskPriority }) {
  return <span className="task-priority-dot" data-priority={priority} aria-hidden="true" />;
}

export function TaskPriorityField({ value, change }: {
  value: TaskPriority;
  change: (priority: TaskPriority) => void;
}) {
  const id = useId();
  return (
    <div className="task-priority-field">
      <div className="wsd-short-name-heading">
        <span id={id}>优先级 <RequiredMark /></span>
        <details className="wsd-short-name-help task-priority-help">
          <summary aria-label="优先级规则"><CircleHelp size={14} aria-hidden="true" /></summary>
          <div>
            <strong>优先级规则（默认中）</strong>
            <ul>
              {taskPriorities.map((priority) => (
                <li key={priority}><strong>{priorityLabels[priority]}：</strong>{rules[priority]}</li>
              ))}
            </ul>
          </div>
        </details>
      </div>
      <details className="task-priority-picker" onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}>
        <summary aria-labelledby={`${id} ${id}-value`}>
          <PriorityDot priority={value} /><span id={`${id}-value`}>{priorityLabels[value]}</span>
          <ChevronDown size={15} aria-hidden="true" />
        </summary>
        <div role="group" aria-labelledby={id}>
          {taskPriorities.map((priority) => (
            <button key={priority} type="button" aria-pressed={priority === value} onClick={(event) => {
              change(priority);
              const picker = event.currentTarget.closest("details");
              if (picker) {
                picker.open = false;
                picker.querySelector("summary")?.focus();
              }
            }}>
              <PriorityDot priority={priority} />{priorityLabels[priority]}
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
