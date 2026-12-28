import { useState } from "react";
import { Dialog } from "./components";
import { request } from "./api";
import { taskTitleLength, taskTitleLimit, readTaskScope, TaskDescription, TaskMoreFields, TaskScopeFields } from "./TaskScopeFields";
import { TaskOutputFields, useTaskOptions } from "./TaskOutputFields";
import { TaskLinksFields } from "./TaskLinksFields";
import { TaskPriorityField } from "./TaskPriorityField";
import type { Board, Task, Workflow } from "./model";

const reviewLabels: Record<string, string> = {
  inherit: "无需配置",
  manual: "人工确认",
  auto: "自动确认",
  combination: "组合确认",
};

export function TaskEdit({ task, workflows, board, priorityOnly = false, close, saved }: {
  task: Task;
  workflows: Workflow[];
  board: Board;
  priorityOnly?: boolean;
  close: () => void;
  saved: () => Promise<void>;
}) {
  const [priority, setPriority] = useState(task.priority ?? "medium");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [links, setLinks] = useState(task.relationships ?? []);
  const [linksChanged, setLinksChanged] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const workspace = board.workspaces.find((item) => item.id === task.workspace);
  const { options, error: optionsError } = useTaskOptions();
  const [workflow, setWorkflow] = useState(task.workflow);
  const [outputSettings, setOutputSettings] = useState(task.outputSettings ?? []);
  const stepSkill = options?.skills.find((item) => item.id === task.skill);
  const steps = task.skill
    ? stepSkill && [{ ...stepSkill, id: "skill" }]
    : options?.workflows.find((item) => item.id === workflow)?.steps;
  const executionLabel = task.skill ? "技能" : "工作流";

  return (
    <Dialog title="编辑任务" className="wsd-dialog task-create-dialog" close={() => { if (!busy) close(); }}>
      <form noValidate onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        if (data.has("planType") && data.get("planType") !== "manual" && !data.get("planAt")) {
          setError("请在更多配置中填写计划开始时间。");
          return;
        }
        const title = String(data.get("title") ?? "").trim();
        if (!priorityOnly && !title) {
          setError("请填写任务名称。");
          return;
        }
        if (!priorityOnly && title !== task.title && taskTitleLength(title) > 60) {
          setError(taskTitleLimit);
          return;
        }
        if (!priorityOnly && !String(data.get("description") ?? "").trim()) {
          setError("请填写任务描述。");
          return;
        }
        const configuration = JSON.stringify(priorityOnly ? { priority, expectedRevision: task.revision } : {
          priority,
          ...Object.fromEntries(data),
          ...readTaskScope(data),
          outputSettings,
          version: String(data.get("version") ?? "").trim() || "未指定",
          ...(linksChanged ? { relationships: links } : {}),
          expectedRevision: task.revision,
        });
        const upload = new FormData();
        upload.set("configuration", configuration);
        files.forEach((file) => upload.append("attachments", file));
        setBusy(true);
        setError("");
        try {
          await request(`/tasks/${encodeURIComponent(task.id)}`, {
            method: "PATCH",
            body: files.length ? upload : configuration,
          });
          await saved();
          close();
        } catch (error) {
          setError((error as Error).message);
        } finally {
          setBusy(false);
        }
      }}>
        <div className="wsd-form-scroll">
          <fieldset disabled={busy} className="wsd-fields">
            <section className="wsd-section">
              <h3><span>01</span>基本信息</h3>
              <div className="task-identity-fields">
                <label>任务名称<input name="title" required maxLength={200} readOnly={priorityOnly} defaultValue={task.title} /></label>
                <label>任务编号<input className="task-readonly task-number-field" readOnly value={task.id} /></label>
                <label>所属工作空间<input className="task-readonly" readOnly value={workspace?.name ?? task.workspace} /></label>
                <TaskPriorityField value={priority} change={setPriority} />
              </div>
              {!priorityOnly && <>
              <TaskDescription description={task.description} files={files} change={setFiles} attachments={task.attachments} />
              <TaskScopeFields task={task} workspace={workspace} />
              </>}
            </section>
            {!priorityOnly && !task.runId && (
              <section className="wsd-section">
                <TaskLinksFields board={board} taskId={task.id} links={links} onChange={(value) => {
                  setLinks(value);
                  setLinksChanged(true);
                }} />
              </section>
            )}
            {!priorityOnly && <section className="wsd-section">
              <h3><span>03</span>执行配置</h3>
              <div className="task-execution-fields">
                <label>执行类型<input className="task-readonly" readOnly value={executionLabel} /></label>
                {task.executionType || task.skill ? (
                  <label>{executionLabel}<input className="task-readonly" readOnly value={stepSkill?.name || task.skill || workflows.find((item) => item.id === task.workflow)?.name || task.workflow} /></label>
                ) : (
                  <label>
                    工作流
                    <select name="workflow" value={workflow} onChange={(event) => {
                      setWorkflow(event.target.value);
                      setOutputSettings([]);
                    }}>
                      {!options?.workflows.some((item) => item.id === task.workflow) && (
                        <option value={task.workflow}>{workflows.find((item) => item.id === task.workflow)?.name ?? task.workflow}</option>
                      )}
                      {options?.workflows.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                )}
                {task.executionType ? (
                  <label>确认方式<input className="task-readonly" readOnly value={reviewLabels[task.reviewMode ?? "inherit"]} /></label>
                ) : (
                  <label>
                    确认方式
                    <select name="reviewMode" defaultValue={task.reviewMode || "manual"}>
                      <option value="manual">人工确认</option>
                      <option value="auto">自动确认</option>
                    </select>
                  </label>
                )}
              </div>
              {optionsError && <p className="wsd-error" role="alert">{optionsError}</p>}
              {steps && <TaskOutputFields key={task.skill || workflow} steps={steps}
                settings={outputSettings} onChange={setOutputSettings} />}
              <TaskMoreFields task={task} />
            </section>}
          </fieldset>
          {error && <p className="wsd-error" role="alert">{error}</p>}
        </div>
        <footer className="wsd-form-footer">
          <button className="wsd-secondary" type="button" disabled={busy} onClick={close}>取消</button>
          <button className="wsd-primary" disabled={busy}>{busy ? "保存中…" : "保存任务"}</button>
        </footer>
      </form>
    </Dialog>
  );
}
