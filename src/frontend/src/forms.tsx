import { WorkspaceEditor, type WorkspaceDraft, type WorkspaceKnowledge } from "./WorkspaceEditor";
import { useEffect, useRef, useState } from "react";
import { api, request } from "./api";
import { Dialog } from "./components";
import { taskTitleLength, taskTitleLimit, TaskDescription, TaskMoreFields, TaskScopeFields, readTaskScope, readWorkspaceLabels } from "./TaskScopeFields";
import { TaskLinksFields } from "./TaskLinksFields";
import { TaskOutputFields, useTaskOptions } from "./TaskOutputFields";
import { TaskPriorityField } from "./TaskPriorityField";
import { RequiredMark } from "./RequiredMark";
import { statusLabels, type Board, type Workspace, type Task, type TaskLink, type TaskOutputSetting } from "./model";
export function TaskForm({
  board,
  initial,
  draft,
  initialFiles = [],
  created,
  close,
  saved,
}: {
  board: Board;
  initial?: string;
  draft?: Partial<Task>;
  initialFiles?: File[];
  created?: (id: string) => void;
  close: () => void;
  saved: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [priority, setPriority] = useState(draft?.priority ?? "medium");
  const [files, setFiles] = useState<File[]>(initialFiles);
  const [workspace, setWorkspace] = useState(
    initial || draft?.workspace || "",
  );
  const { options, error: optionsError } = useTaskOptions();
  const [outputSettings, setOutputSettings] = useState<TaskOutputSetting[]>(draft?.outputSettings ?? []);
  const [links, setLinks] = useState<TaskLink[]>([]);
  const [execution, setExecution] = useState<"workflow" | "skill">(draft?.skill ? "skill" : "workflow");
  const [selection, setSelection] = useState(draft?.skill || draft?.workflow || "");
  const [review, setReview] = useState(draft?.reviewMode || "inherit");
  const requestKey = useRef(crypto.randomUUID());
  const choices = execution === "workflow" ? options?.workflows : options?.skills;
  const selected = choices?.find((item) => item.id === selection);
  const steps = execution === "workflow"
    ? options?.workflows.find((item) => item.id === selection)?.steps ?? []
    : options?.skills.filter((item) => item.id === selection).map((item) => ({ ...item, id: "skill" })) ?? [];
  const source = board.workspaces.find((item) => item.id === workspace);
  const invalidateRequest = () => { requestKey.current = crypto.randomUUID(); };

  return (
    <Dialog title="新建任务" className="wsd-dialog task-create-dialog" close={() => { if (!busy) close(); }}>
      <form noValidate onChange={invalidateRequest} onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !selected) return;
        setError("");
        const data = new FormData(event.currentTarget);
        if (data.has("planType") && data.get("planType") !== "manual" && !data.get("planAt")) {
          setError("请在更多配置中填写计划开始时间。");
          return;
        }
        const title = String(data.get("title") ?? "").trim();
        if (!title) {
          setError("请填写任务名称。");
          return;
        }
        if (taskTitleLength(title) > 60) {
          setError(taskTitleLimit);
          return;
        }
        if (!String(data.get("description") ?? "").trim()) {
          setError("请填写任务描述。");
          return;
        }
        data.set("outputSettings", JSON.stringify(outputSettings));
        for (const [key, values] of Object.entries(readTaskScope(data))) {
          data.set(key, JSON.stringify(values));
        }
        data.set("workspace", workspace);
        data.set("priority", priority);
        data.set("executionType", execution);
        data.set(execution, selection);
        data.set("reviewMode", review);
        data.set("relationships", JSON.stringify(links));
        if (review === "combination") {
          const settings = steps.map((step, index) => {
            const key = `review-step-${index}`;
            const mode = data.get(key);
            data.delete(key);
            return `${step.id}:${mode}`;
          });
          data.set("reviewSteps", JSON.stringify(settings));
        }
        if (!String(data.get("version") ?? "").trim()) data.set("version", "未指定");
        files.forEach((file) => data.append("attachments", file));
        setBusy(true);
        try {
          const result = await api.createTask(data, requestKey.current);
          await saved();
          close();
          created?.(result.id);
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
                <label>
                  任务名称 <RequiredMark />
                  <input required name="title" aria-label="任务名称" maxLength={200} defaultValue={draft?.title} />
                </label>
                <label>任务编号<input className="task-readonly task-number-field" readOnly value="" /></label>
                <label>
                  所属工作空间 <RequiredMark />
                  {initial ? (
                    <input className="task-readonly" aria-label="所属工作空间" readOnly value={source?.name ?? initial} />
                  ) : (
                    <select aria-label="所属工作空间" required value={workspace} onChange={(event) => setWorkspace(event.target.value)}>
                      <option value="">请选择</option>
                      {board.workspaces.filter((item) => !item.paused).map((item) => (
                        <option key={item.id} value={item.id}>{item.shortName ?? item.id} · {item.name}</option>
                      ))}
                    </select>
                  )}
                </label>
                <TaskPriorityField value={priority} change={(value) => { setPriority(value); invalidateRequest(); }} />
              </div>
              <TaskDescription description={draft?.description} files={files}
                change={(value) => { setFiles(value); invalidateRequest(); }} />
              <TaskScopeFields task={draft} workspace={source} />
            </section>
            <section className="wsd-section">
              <TaskLinksFields board={board} links={links} onChange={(value) => { setLinks(value); invalidateRequest(); }} />
            </section>
            <section className="wsd-section">
              <h3><span>03</span>执行配置</h3>
              <div className="task-execution-fields">
                <label>
                  执行类型 <RequiredMark />
                  <select aria-label="执行类型" value={execution} onChange={(event) => {
                    setExecution(event.target.value as "workflow" | "skill");
                    setSelection("");
                    setOutputSettings([]);
                  }}>
                    <option value="workflow">工作流</option>
                    <option value="skill">技能</option>
                  </select>
                </label>
                <label>
                  {execution === "workflow" ? "工作流" : "技能"} <RequiredMark />
                  <select required aria-label={execution === "workflow" ? "工作流" : "技能"} value={selection} onChange={(event) => { setSelection(event.target.value); setOutputSettings([]); }}>
                    <option value="">{choices?.length ? "请选择" : options ? "无可用选项" : "正在加载…"}</option>
                    {choices?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label>
                  确认方式
                <select aria-label="确认方式" value={review} onChange={(event) => setReview(event.target.value)}>
                  <option value="inherit">无需配置</option>
                  <option value="manual">人工确认</option>
                  <option value="auto">自动确认</option>
                  <option value="combination">组合确认</option>
                </select>
                </label>
              </div>
              {optionsError && <p className="wsd-error" role="alert">{optionsError}</p>}
              {review === "combination" && steps.map((step, index) => (
                <label key={`${selection}:${step.id}`}>
                  {index + 1}. {step.name}
                  <select name={`review-step-${index}`} defaultValue={draft?.reviewSteps?.find((item) =>
                    item.startsWith(`${step.id}:`))?.split(":").at(-1) ?? "inherit"}>
                    <option value="inherit">沿用设置</option>
                    <option value="manual">人工确认</option>
                    <option value="auto">自动确认</option>
                  </select>
                </label>
              ))}
              {selected && <TaskOutputFields key={`${execution}:${selection}`} steps={steps}
                settings={outputSettings} onChange={(value) => { setOutputSettings(value); invalidateRequest(); }} />}
              <TaskMoreFields task={draft} />
            </section>
          </fieldset>
          {error && <p className="wsd-error" role="alert">{error}</p>}
        </div>
        <footer className="wsd-form-footer">
          <button type="button" className="wsd-secondary" onClick={close} disabled={busy}>取消</button>
          <button type="submit" className="wsd-primary" disabled={busy || !workspace || !selected || source?.paused}>
            {busy ? "保存中…" : "创建任务"}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}

export function WorkspaceForm({
  workspace,
  workspaces = [],
  tasks = [],
  close,
  saved,
  onKnowledgeWarning,
}: {
  workspace?: Workspace;
  workspaces?: Workspace[];
  tasks?: Task[];
  close: () => void;
  saved: () => Promise<void>;
  onKnowledgeWarning?: (workspaceId: string, workspaceName: string) => void;
}) {
  const [knowledge, setKnowledge] = useState<WorkspaceKnowledge[]>([]);
  const [knowledgeError, setKnowledgeError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void request<{ items: typeof knowledge }>("/workspaces/knowledge-sources", { signal: controller.signal })
      .then(({ items }) => setKnowledge(items))
      .catch((error) => {
        if (!controller.signal.aborted) setKnowledgeError(error.message);
      });
    return () => controller.abort();
  }, []);
  const draft = (w: Workspace): WorkspaceDraft => ({
    key: w.id,
    id: w.shortName ?? w.id,
    knowledgeSourceIds: w.knowledgeSourceIds ?? [],
    name: w.name,
    description: w.description ?? w.subtitle,
    products: w.products?.join(" / "),
    projects: w.projects?.join(" / "),
    directories: w.knowledgeDirectories ?? (w.knowledge ? [w.knowledge] : []),
    pending: tasks
      .filter((t) => t.workspace === w.id && !t.closedAt)
      .map((t) => ({ name: t.title, status: statusLabels[t.status] })),
  });
  return (
    <WorkspaceEditor
      initial={workspace ? draft(workspace) : undefined}
      existing={workspaces.map(draft)}
      pickPath={async (kind) => {
        const result = await request<{ path: string | null }>("/workspaces/pick-knowledge-path", {
          method: "POST",
          body: JSON.stringify({ kind }),
        }, 310_000);
        return result.path;
      }}
      knowledge={knowledge}
      knowledgeError={knowledgeError}
      close={close}
      save={async (value) => {
        const result = await api.saveWorkspace(
          {
            shortName: value.id,
            name: value.name,
            description: value.description,
            products: readWorkspaceLabels(value.products),
            projects: readWorkspaceLabels(value.projects),
            knowledgeSourceIds: value.knowledgeSourceIds ?? [],
            knowledgeDirectories: value.directories,
            expectedRevision: workspace?.revision,
          },
          workspace?.id,
        );
        await saved();
        close();
        if (result.inaccessiblePaths?.length) onKnowledgeWarning?.(result.id, value.name);
      }}
    />
  );
}
