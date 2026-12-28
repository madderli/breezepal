import { useState } from "react";
import { RequiredMark } from "./RequiredMark";
import { AttachmentInput } from "./attachments";
import { planIntervals } from "./model";
import type { Attachment, Task, Workspace } from "./model";

export const taskTitleLimit = "任务名称最多 60 个西文字符，中文按两个字符计算。";

export function taskTitleLength(value: string) {
  return Array.from(value.trim()).reduce((length, character) =>
    length + ((character.codePointAt(0) ?? 0) <= 0x024f ? 1 : 2), 0);
}

export function readWorkspaceLabels(text = "") {
  return [...new Set(text.split(/[/／]/).map((item) => item.trim()).filter(Boolean))];
}

export function readTaskScope(data: FormData) {
  return {
    products: readWorkspaceLabels(String(data.get("products") ?? "")),
    projects: readWorkspaceLabels(String(data.get("projects") ?? "")),
  };
}

export function TaskScopeFields({ task, workspace }: { task?: Partial<Task>; workspace?: Workspace }) {
  const [delivery, setDelivery] = useState(task?.expectedDeliveryAt ?? "");
  return (
    <>
      <div className="wsd-associations task-scope-fields">
        <label>
          预计交付时间
          <span className="task-delivery-field">
            <input type="datetime-local" aria-label="预计交付时间" name="expectedDeliveryAt" defaultValue={task?.expectedDeliveryAt ?? ""}
              onChange={(event) => setDelivery(event.currentTarget.value)} />
            <span aria-hidden="true">{delivery.replace("T", " ")}</span>
          </span>
        </label>
        <label>
          关联产品
          <input name="products" placeholder={workspace?.products?.join(" / ") || "多个产品用 / 隔开"}
            defaultValue={task?.products?.join(" / ")} />
        </label>
        <label>
          关联项目
          <input name="projects" placeholder={workspace?.projects?.join(" / ") || "多个项目用 / 隔开"}
            defaultValue={task?.projects?.join(" / ")} />
        </label>
      </div>
      {(workspace?.products?.length || workspace?.projects?.length) ? (
        <p className="wsd-section-description">产品或项目留空时，沿用工作空间设置。</p>
      ) : null}
    </>
  );
}

export function TaskDescription({ description, files, change, attachments = [] }: {
  description?: string;
  files: File[];
  change: (files: File[]) => void;
  attachments?: Attachment[];
}) {
  return (
    <div className="task-description-field">
      <label htmlFor="task-description">任务描述 <RequiredMark /></label>
      <div className="task-description-box">
        <textarea id="task-description" name="description" aria-label="任务描述" rows={3} required maxLength={100000}
          placeholder="说明任务目标，可附上相关资料" defaultValue={description} />
        <AttachmentInput value={files} change={change} existing={attachments} />
      </div>
    </div>
  );
}

export function TaskMoreFields({ task }: { task?: Partial<Task> }) {
  const [plan, setPlan] = useState<string>(task?.planType ?? "manual");
  return (
    <details className="task-create-extra">
      <summary>更多配置</summary>
      <div className="wsd-associations">
        <label>
          目标版本
          <input name="version" maxLength={120} defaultValue={task?.version === "未指定" ? "" : task?.version}
            placeholder="多个版本用 / 隔开" />
        </label>
        <label>
          交付语言
          <select name="locale" defaultValue={task?.locale ?? "zh-CN"}>
            <option value="zh-CN">中文</option>
            <option value="en-US">英文</option>
          </select>
        </label>
      </div>
      {task?.main !== false && <>
      <div className="wsd-associations">
        <label>执行计划
          <select name="planType" value={plan} onChange={event => setPlan(event.target.value)}>
            <option value="manual">无计划</option>
            <option value="scheduled">预约任务</option>
            <option value="recurring">周期任务</option>
          </select>
        </label>
        {plan !== "manual" ? <label>计划开始时间
          <input type="datetime-local" name="planAt" required defaultValue={task?.planAt} />
        </label> : <input type="hidden" name="planAt" value="" />}
        {plan === "recurring" ? <label>重复周期
          <select name="planInterval" defaultValue={task?.planInterval || "daily"}>
            {Object.entries(planIntervals).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label> : <input type="hidden" name="planInterval" value="" />}
      </div>
      {plan !== "manual" && <small>当前仅登记计划，到时需手动启动。</small>}
      </>}
    </details>
  );
}
