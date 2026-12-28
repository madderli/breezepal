import { TaskListRow, taskDueLabel, dayNumber } from "./TaskListRow";
import { AgentAvatar, AgentName, agentName } from "./AgentAvatar";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  Send,
  ChevronDown,
  Check,
  Target,
  Layers,
  NotebookPen,
  TriangleAlert,
  FileText,
  FileCheck2,
  Plus,
} from "lucide-react";
import { api, ApiError, request } from "./api";
import ChatModelPicker from "./ChatModelPicker";
import { AccountAvatar, Dialog } from "./components";
import {
  needsTaskAttention, taskPriorityOrder,
  statusLabels,
  type Board,
  type Message,
  type Task,
} from "./model";
import { useWorkspaceGreetingDetails } from "./useTimeGreeting";
import "./workbench.css";

type Report = {
  ref: { id: string; revision: number; sha256: string };
  origin: { task: string; run: string };
  policy: { id: string; filename: string };
  revisionCreatedAt: string;
  confirmed_by: string | null;
  lifecycle: string;
};

function reportFile(report: Report, kind: "text" | "content") {
  const { id, revision, sha256 } = report.ref;
  return `/documents/${encodeURIComponent(id)}/${kind}?revision=${revision}&sha256=${encodeURIComponent(sha256)}`;
}

function ReportPreview({
  report,
  confirm,
  close,
}: {
  report: Report;
  confirm?: () => Promise<void>;
  close: () => void;
}) {
  const [content, setContent] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const readable = /\.(md|txt|json)$/i.test(report.policy.filename);
  useEffect(() => {
    if (!readable) return;
    const controller = new AbortController();
    request<{ content: string }>(reportFile(report, "text"), {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setContent(result.content);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, [report, readable]);
  return (
    <Dialog
      title={report.policy.filename}
      className="workbench-report-dialog"
      close={close}
    >
      <div className="workbench-report-preview">
        <small>
          版本 {report.ref.revision} ·{" "}
          {report.confirmed_by ? "已确认" : "待确认"}
        </small>
        {error ? (
          <p role="alert">{error}</p>
        ) : readable ? (
          content === undefined ? (
            <p className="workbench-note">正在读取报告…</p>
          ) : (
            <pre>{content}</pre>
          )
        ) : (
          <p className="workbench-note">可下载报告查看内容。</p>
        )}
        <a
          className="ad-primary workbench-download"
          href={`/api/v1${reportFile(report, "content")}`}
        >
          下载报告
        </a>
        {confirm && <button type="button" className="ad-primary" disabled={confirming} onClick={async () => {
          setConfirming(true);
          try {
            await confirm();
          } catch (cause) {
            setError((cause as Error).message);
            setConfirming(false);
          }
        }}>确认报告</button>}
      </div>
    </Dialog>
  );
}

const summaryPeriods = [
  { key: "day", tab: "日", label: "今天" },
  { key: "week", tab: "周", label: "本周" },
  { key: "month", tab: "月", label: "本月" },
  { key: "quarter", tab: "季度", label: "本季度" },
  { key: "half", tab: "半年", label: "本半年" },
  { key: "year", tab: "年度", label: "本年度" },
] as const;

function summaryStart(period: (typeof summaryPeriods)[number]["key"], now: Date) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "week") start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  if (period === "month") start.setDate(1);
  if (period === "quarter") start.setMonth(Math.floor(now.getMonth() / 3) * 3, 1);
  if (period === "half") start.setMonth(Math.floor(now.getMonth() / 6) * 6, 1);
  if (period === "year") start.setMonth(0, 1);
  return start.getTime();
}

const attentionStates = new Set([
  "review",
  "failed",
  "completed",
]);
type WorkSummary = { text: string; generatedAt: string };

function localDate(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((value) => String(value).padStart(2, "0")).join("-");
}

function summaryTime(timestamp: string) {
  const date = new Date(timestamp);
  return localDate(date).replaceAll("-", "/") + " " + date.toTimeString().slice(0, 5);
}

export default function Workbench({
  board,
  userName,
  connected,
  canCreateTask,
  canCreateWorkspace,
  canChat,
  canReadReports,
  openTask,
  createTask,
  createWorkspace,
  configureModels,
  openTaskCenter,
}: {
  board: Board;
  userName: string;
  connected: boolean;
  canCreateTask: boolean;
  canCreateWorkspace: boolean;
  canChat: boolean;
  canReadReports: boolean;
  openTask: (id: string, runId?: string) => void;
  createTask: () => void;
  createWorkspace: () => void;
  configureModels: () => void;
  openTaskCenter: () => void;
}) {
  const [expandedTasks, setExpandedTasks] = useState<Record<string, boolean>>({});
  const [reports, setReports] = useState<Report[]>();
  const [reportError, setReportError] = useState("");
  const [reportRetry, setReportRetry] = useState(0);
  const [previewReport, setPreviewReport] = useState<Report>();
  const [summaryError, setSummaryError] = useState("");
  const [period, setPeriod] = useState<(typeof summaryPeriods)[number]>(summaryPeriods[0]);
  const [summaryDetails, setSummaryDetails] = useState(false);
  const [saved, setSaved] = useState<WorkSummary | null>(null);
  const [draft, setDraft] = useState<WorkSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [storageError, setStorageError] = useState("");
  const [reload, setReload] = useState(0);
  const summary = draft ?? saved;
  const { daypart, greeting: timedGreeting } = useWorkspaceGreetingDetails();
  const greeting = timedGreeting.split("！", 1)[0];
  const now = new Date();
  const tasks = board.tasks;
  const openTasks = tasks.filter(needsTaskAttention).sort(taskPriorityOrder);
  const groups = new Map(tasks.filter((task) => task.main && task.group).map((task) => [task.group, task]));
  const needsIntervention = (task: Task) => task.status === "failed" || task.status === "review";
  const urgent = openTasks.filter((task) =>
    !!taskDueLabel(task, now) ||
    (needsIntervention(task) && (!task.main && !!groups.get(task.group) ||
      task.priority === "urgent" || task.priority === "high")),
  );
  const urgentIds = new Set(urgent.map((task) => task.id));
  const focusRoots = [...new Map(urgent.map((task) => {
    const root = task.main ? task : groups.get(task.group) ?? task;
    return [root.id, root] as const;
  })).values()];
  const start = summaryStart(period.key, now);
  const completed = tasks.filter((task) =>
    task.runs?.some(
      (run) =>
        run.status === "completed" &&
        !!run.finishedAt &&
        Date.parse(run.finishedAt) >= start &&
        Date.parse(run.finishedAt) <= now.getTime(),
    ),
  );
  const periodLabel = period.key === "day" ? "今日" : period.label;
  const countOpen = (...states: Task["status"][]) => openTasks.filter((task) => states.includes(task.status)).length;
  const snapshotCounts = [
    { label: "待执行", count: countOpen("pending") },
    { label: "执行中", count: countOpen("running") },
    { label: "待确认", count: countOpen("review") },
    { label: "已暂停", count: countOpen("paused") },
    { label: "失败", count: countOpen("failed") },
    { label: periodLabel + "完成", count: completed.length },
    { label: periodLabel + "关闭", count: tasks.filter(({ closedAt }) =>
      closedAt && Date.parse(closedAt) >= start && Date.parse(closedAt) <= now.getTime()).length },
  ];
  const summaryPath = "/workbench/summaries/" + period.key + "/" + localDate(new Date(start));
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setStorageError("");
    setSaved(null);
    request<WorkSummary | null>(summaryPath, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setSaved(data); })
      .catch(() => { if (!controller.signal.aborted) setStorageError("无法读取工作小结，请重试。"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [summaryPath, reload]);

  async function saveSummary(record: WorkSummary) {
    setSaving(true);
    setStorageError("");
    setDraft(record);
    try {
      const result = await request<WorkSummary>(summaryPath, { method: "PUT", body: JSON.stringify(record) });
      setSaved(result);
      setDraft(null);
    } catch {
      setStorageError("小结未保存，内容已保留在编辑框中，请再次保存。");
    } finally {
      setSaving(false);
    }
  }
  const pendingReports = (reports ?? []).filter((report) => {
    const task = tasks.find((item) => item.id === report.origin.task);
    return !report.confirmed_by && task && !task.closedAt &&
      (!task.runId || task.runId === report.origin.run);
  });
  const visibleReports = [...pendingReports, ...(reports ?? []).filter((report) =>
    report.confirmed_by && dayNumber(new Date(report.revisionCreatedAt)) === dayNumber(now) &&
    tasks.some((item) => item.id === report.origin.task))];
  const otherCount = openTasks.filter((task) =>
    !urgentIds.has(task.id) && (task.configurationIssue || attentionStates.has(task.status) ||
      ["pending", "paused"].includes(task.status)),
  ).length;
  const first = urgent[0];
  const focusBrief = first
    ? "今天有 " + urgent.length + " 件重点工作，建议先看看「" + first.title + "」（" +
      [statusLabels[first.status], taskDueLabel(first, now)].filter(Boolean).join("，") + "）。"
    : "今天暂时没有需要优先处理的任务。";
  const reportBrief = !canReadReports ? "你当前的角色没有查看报告的权限。"
    : reportError || !connected ? "我暂时没能读取当日报告，稍后再试试吧。"
    : !reports ? "我正在帮你查看今天的报告…"
    : pendingReports.length ? "还有 " + pendingReports.length + " 份报告等你处理，可以先看《" + pendingReports[0].policy.filename + "》。"
    : visibleReports.length ? "今天的 " + visibleReports.length + " 份报告都确认好了。"
    : "今天没有需要确认的报告。";
  const taskGreeting = (
    <span className="workbench-brief">
      {focusBrief}{reportBrief}
      {otherCount > 0 && <small>另外，任务中心还有 {otherCount} 项任务，记得抽空看看。</small>}
    </span>
  );
  const totals = snapshotCounts
    .map(({ label, count }) => `${label} ${count} 项`)
    .join("，");
  useEffect(() => {
    if (!canReadReports || !connected) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const result = await request<{ items: Report[] }>(
          "/documents?reports=true",
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setReports(result.items.filter((report) => report.lifecycle !== "retired"));
        setReportError("");
      } catch (error) {
        if (!controller.signal.aborted)
          setReportError((error as Error).message);
      }
    };
    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [canReadReports, connected, reportRetry]);

  const { panel, busy, send } = useAgentPanel(
    { userName, connected, canChat, configureModels, taskGreeting },
    { error: setSummaryError, success(text) {
      void saveSummary({ text, generatedAt: new Date().toISOString() });
    } },
  );

  function generateSummary() {
    setSummaryDetails(false);
    const observations = urgent.slice(0, 12).map((task) => {
      const step = task.steps.find((item) => item.status === task.status);
      return {
        task: task.title,
        status: statusLabels[task.status],
        step: step?.name,
      };
    });
    void send(
      `请为全部工作空间整理${period.key === "day" ? "今日" : period.label}工作小结。期间完成与关闭分别按任务去重统计，可能重叠，其他状态是当前快照。${totals}。待处理报告 ${pendingReports.length} 份。需要关注的任务（最多 12 项）：${JSON.stringify(observations)}。请总结完成情况、稳定环节、阻碍与改进建议。缺少原因或统计依据时标注待核实。`,
      true,
    );
  }

  function taskRow(task: Task, nested = false) {
    const members = !nested && task.main && task.group
      ? tasks.filter((item) => !item.main && item.group === task.group).sort(taskPriorityOrder) : [];
    const children = members.filter((item) => urgentIds.has(item.id));
    const expanded = expandedTasks[task.id] ?? children.length > 0;
    const finished = members.filter((item) => item.status === "completed").length;
    const failed = members.filter((item) => item.status === "failed" && !item.closedAt).length;
    const workspace = board.workspaces.find((item) => item.id === task.workspace);
    return (
      <div key={task.id} className="workbench-task-branch">
        <TaskListRow task={task} now={now} workspace={workspace?.shortName ?? task.workspace}
          open={() => openTask(task.id)}
          detail={<>
            {members.length > 0 && <span className="workbench-child-progress" data-failed={failed > 0}>
              子任务 {finished}/{members.length} 完成{failed > 0 && ` · ${failed} 失败`}
            </span>}
          </>}
          actions={children.length > 0 ? <button type="button" className="workbench-task-expand"
            aria-expanded={expanded} aria-label={`${expanded ? "收起" : "展开"}子任务：${task.title}`}
            onClick={() => setExpandedTasks((current) => ({ ...current, [task.id]: !expanded }))}>
            <ChevronDown size={16} />
          </button> : undefined}
        />
        {expanded && children.length > 0 && <div className="workbench-subtasks">
          {children.map((child) => taskRow(child, true))}
        </div>}
      </div>
    );
  }

  return (
    <div className="workbench-frame">
      <header className="workbench-fixed-header">
        <div className="workbench-intro">
          <AgentAvatar daypart={daypart} />
          <div>
            <h1>{greeting}，{userName}</h1>
            <p>{urgent.length || pendingReports.length
              ? `有 ${urgent.length} 件重点工作，${pendingReports.length} 份报告待处理。`
              : reports && !reportError
                ? "今天没有需要你处理的工作，报告也都确认完了。可以安心推进手头的事。"
                : "今天没有需要你介入或临到期的任务。"}</p>
          </div>
        </div>
        <div className="workbench-toolbar homepage-heading">
          <button type="button" className="ad-primary homepage-heading-action" disabled={!canCreateTask} onClick={createTask}>
            <Plus size={16} />新建任务
          </button>
          <button type="button" className="ad-primary homepage-heading-action" disabled={!canCreateWorkspace} onClick={createWorkspace}>
            <Layers size={16} />新建工作空间
          </button>
        </div>
      </header>
      <div className="workbench-layout with-agent">
        <div className="workbench-content">
        <section className="workbench-section" aria-labelledby="wb-focus">
          <header className="workbench-section-head">
            <h2 id="wb-focus"><Target size={17} />重点工作</h2>
            <span className="workbench-count">{urgent.length} 件</span>
            <span className="workbench-section-hint">需要你处理，或今天 / 明天到期</span>
            <button className="workbench-all-tasks" type="button" onClick={openTaskCenter}>查看全部任务<span aria-hidden="true">👉</span></button>
          </header>
          {focusRoots.length ? <div className="workbench-list">{focusRoots.map((task) => taskRow(task))}</div> :
            <div className="workbench-clear-row">
              <span className="workbench-clear-marker"><Check size={14} /></span>
              <p>重点工作已处理完，今天没有需要你介入或临到期的任务。</p>
            </div>}
        </section>
        <section
          className="workbench-section workbench-reports"
          aria-labelledby="wb-reports"
        >
          <header className="workbench-section-head">
            <h2 id="wb-reports"><FileCheck2 size={16} />当日报告</h2>
            {canReadReports && reports && !reportError && (
              <span className="workbench-count">待处理 {pendingReports.length}</span>
            )}
            <span className="workbench-section-hint">工作流生成的报告，阅读后确认</span>
          </header>
          {!canReadReports ? (
            <p className="workbench-note">当前角色无法查看报告。</p>
          ) : reportError ? (
            <div role="alert">
              <p>{reportError}</p>
              <button
                onClick={() => {
                  setReportError("");
                  setReportRetry((value) => value + 1);
                }}
              >
                重试
              </button>
            </div>
          ) : !reports ? (
            <p className="workbench-note">正在读取报告…</p>
          ) : visibleReports.length ? (
            <div className="workbench-report-list">
              {visibleReports.map((report) => {
                const task = tasks.find(
                  (item) => item.id === report.origin.task,
                );
                const review =
                  !report.confirmed_by &&
                  task?.awaitingStepReview &&
                  !task.closedAt &&
                  (!task.runId || task.runId === report.origin.run);
                return (
                  <article
                    className="workbench-row workbench-report"
                    key={report.ref.id}
                  >
                    <span className="workbench-report-icon">
                      <FileText size={18} aria-hidden="true" />
                    </span>
                    <div className="workbench-row-main">
                      <div className="workbench-row-title"><strong>{report.policy.filename}</strong></div>
                      <small>来自 <button type="button" className="report-source"
                        onClick={() => openTask(report.origin.task, report.origin.run)}>{task?.title}</button></small>
                    </div>
                    <span className="shared-task-status" data-state={report.confirmed_by ? "completed" : "review"}>
                      {report.confirmed_by ? "已确认" : "已生成 · 待确认"}
                    </span>
                    <div className="workbench-report-actions">
                      <button type="button" aria-label="查看报告" onClick={() => setPreviewReport(report)}>查看</button>
                      {!report.confirmed_by && <button type="button" className="ad-primary"
                        onClick={() => review ? openTask(report.origin.task, report.origin.run) : setPreviewReport(report)}>
                        确认
                      </button>}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="workbench-clear-row">
              <span className="workbench-clear-marker"><Check size={14} /></span>
              <p>今天暂无需要处理的报告。</p>
            </div>
          )}
        </section>
        <section
          className="workbench-section workbench-summary"
          aria-labelledby="wb-summary"
        >
          <header className="workbench-section-head">
            <h2 id="wb-summary"><NotebookPen size={16} />工作小结</h2>
            <div className="workbench-summary-periods" role="group" aria-label="小结周期">
              {summaryPeriods.map((item) => <button type="button" key={item.key}
                aria-pressed={period.key === item.key} disabled={busy || saving || !!draft}
                onClick={() => {
                  setPeriod(item);
                  setSummaryError("");
                }}>{item.tab}</button>)}
            </div>
            <div className="workbench-summary-actions">
            <button
              className="ad-primary"
              disabled={!canChat || !connected || busy || saving || loading || !!draft || !!storageError}
              onClick={generateSummary}
            >
              生成小结
            </button>
            {summary && <>
              <button type="button" disabled={!draft || saving || !draft.text.trim()}
                onClick={() => draft && void saveSummary(draft)}>
                {saving ? "保存中…" : draft ? "保存" : "已保存"}
              </button>
              {draft && !saving && <button type="button" onClick={() => { setDraft(null); setStorageError(""); }}>取消</button>}
              <button type="button" disabled={!summary.text.trim()} onClick={() => {
                const link = document.createElement("a");
                const url = URL.createObjectURL(new Blob([summary.text], { type: "text/markdown;charset=utf-8" }));
                link.href = url;
                link.download = periodLabel + "工作小结-" + localDate(new Date(start)) + ".md";
                link.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}>下载</button>
            </>}
            </div>
          </header>
          <div className="workbench-stats" aria-label="任务统计">
            {snapshotCounts.map(({ label, count }) => (
              <div key={label}><strong>{count}</strong><small>{label}</small></div>
            ))}
          </div>
          <article className="workbench-paper">
            <h3><AgentAvatar daypart={daypart} />{periodLabel}工作小结</h3>
            {summary ? (
              <textarea aria-label="编辑工作小结" rows={8} value={summary.text} maxLength={100000}
                readOnly={saving || busy}
                onChange={(event) => {
                  const text = event.target.value;
                  setDraft(text === saved?.text ? null : { ...summary, text });
                  if (text === saved?.text) setStorageError("");
                  setSummaryError("");
                }} />
            ) : <p className="workbench-summary-text">{(loading ? "正在读取小结…" :
              storageError ? "" : `点「生成小结」，让 Breela 整理${period.label}的工作。`)}</p>}
            {summary && <footer>报告由 Breela 于 {summaryTime(summary.generatedAt)} 生成 · 可编辑后复制去汇报</footer>}
            {storageError && <div role="alert">{storageError}
              {!draft && <button type="button" onClick={() => setReload((value) => value + 1)}>重新读取</button>}
            </div>}
          </article>
          {summaryError && (
            <div className="workbench-summary-failure">
              <div className="workbench-summary-failure-line">
                <TriangleAlert size={16} />
                <strong role="alert">小结生成失败</strong>
                <span>刚才没能生成，你可以重试一次。</span>
                <div className="workbench-summary-actions">
                  <button type="button" className="ad-primary" disabled={busy || !connected} onClick={generateSummary}>重试</button>
                  <button type="button" aria-expanded={summaryDetails}
                    onClick={() => setSummaryDetails(!summaryDetails)}>{summaryDetails ? "收起详情" : "查看详情"}</button>
                </div>
              </div>
              {summaryDetails && <p>{summaryError}</p>}
            </div>
          )}
        </section>
      </div>
      {previewReport && (
        <ReportPreview
          report={previewReport}
          confirm={previewReport.confirmed_by || tasks.find((task) => task.id === previewReport.origin.task)?.awaitingStepReview ? undefined : async () => {
            await request("/documents/actions", {
              method: "POST",
              body: JSON.stringify({ action: "confirm", ref: previewReport.ref }),
            });
            setPreviewReport(undefined);
            setReportRetry((value) => value + 1);
          }}
          close={() => setPreviewReport(undefined)}
        />
      )}
        {panel}
      </div>
    </div>
  );
}

type AgentProps = {
  userName: string;
  connected: boolean;
  canChat: boolean;
  configureModels: () => void;
  taskGreeting: ReactNode;
  context?: string;
};

export function TaskCenterAgent(props: AgentProps) {
  const { panel } = useAgentPanel(props);
  return panel;
}

function useAgentPanel(
  { userName, connected, canChat, configureModels, taskGreeting, context = "global" }: AgentProps,
  summary?: { error: (message: string) => void; success: (text: string) => void },
) {
  const { daypart } = useWorkspaceGreetingDetails();
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  const requested = useRef<{ text: string; key: string }>(undefined);
  const sending = useRef(false);
  const endOfChat = useRef<HTMLDivElement>(null);
  const agentOnline = connected && canChat && ready && !chatError;
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!canChat || !connected) return;
    let active = true;
    api
      .messages(context)
      .then((items) => {
        if (active && !sending.current) setMessages(items);
      })
      .catch((error: Error) => {
        if (active) setChatError(error.message);
      });
    return () => {
      active = false;
    };
  }, [canChat, connected, context]);

  useEffect(() => {
    const history = endOfChat.current?.parentElement;
    if (history) history.scrollTop = history.scrollHeight;
  }, [messages]);

  async function send(text: string, isSummary = false) {
    text = text.trim();
    if (
      sending.current ||
      !canChat ||
      !connected ||
      (!isSummary && !ready) ||
      !text
    )
      return;
    const showError = isSummary && summary ? summary.error : setChatError;
    sending.current = true;
    setBusy(true);
    showError("");

    const pending =
      requested.current?.text === text
        ? requested.current
        : { text, key: crypto.randomUUID() };
    requested.current = pending;
    try {
      const reply = await api.message(context, text, "", pending.key);
      requested.current = undefined;
      if (isSummary) summary?.success(reply.text);
      else setPrompt("");
      setMessages(await api.messages(context));
    } catch (error) {
      if (error instanceof ApiError && error.status === 422)
        requested.current = undefined;
      showError((error as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const panel = (
        <aside
          className="workbench-agent"
          id="workbench-agent"
          aria-label={`${agentName} 对话`}
        >
          <header>
            <AgentAvatar daypart={daypart} />
            <div className="workbench-agent-identity">
              <h2><AgentName /></h2>
              <div className="workbench-agent-connection">
                <small className="workbench-agent-status" data-online={agentOnline}>
                  {agentOnline ? "在线 · 随时为你答疑" : "掉线"}
                </small>
                {chatError && <small className="workbench-agent-error" role="alert">{chatError}</small>}
              </div>
            </div>
          </header>
          {!canChat ? (
            <p className="workbench-note">当前角色无法使用 Agent。</p>
          ) : (
            <>
              <div className="workbench-messages" aria-live="polite">
                {summary && messages.length > 0 && (
                  <details className="workbench-brief-history">
                    <summary>重点工作与当日报告</summary>
                    {taskGreeting}
                  </details>
                )}
                {messages.length === 0 && (
                  <>
                    <div className="workbench-agent-welcome">
                      我是 Breela，有什么想问的随时找我。{taskGreeting}
                    </div>
                    <div className="workbench-agent-chips">
                      {(summary ? ["今天先处理什么？", "哪些报告需要确认？", "还有哪些事项要留意？"] : ["哪些任务需要优先处理？", "有哪些任务即将到期？", "帮我梳理待确认事项"]).map((question) => (
                        <button key={question} type="button" onClick={() => {
                          setPrompt(question);
                          input.current?.focus();
                        }}>
                          {question}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`workbench-message ${message.role}`}
                  >
                    {message.role === "user" ? (
                      <AccountAvatar name={userName} />
                    ) : (
                      <AgentAvatar daypart={daypart} className="workbench-message-avatar" />
                    )}
                    <div>
                      <small>
                        {message.role === "user" ? userName : <AgentName />}
                        {message.createdAt && (
                          <time dateTime={message.createdAt}>
                            {new Date(message.createdAt).toLocaleString(
                              "zh-CN",
                            )}
                          </time>
                        )}
                      </small>
                      <p>{message.text}</p>
                    </div>
                  </div>
                ))}
                <div ref={endOfChat} />
              </div>
              <form
                className="workbench-chat-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send(prompt);
                }}
              >
                <textarea
                  ref={input}
                  aria-label="对话内容"
                  placeholder={`问问 ${agentName}…`}
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  disabled={!connected || busy}
                />
                <div className="workbench-chat-tools homepage-heading">
                  <ChatModelPicker
                    context={context}
                    compact
                    busy={busy}
                    ready={setReady}
                    onError={setChatError}
                    configure={configureModels}
                  />
                  <button
                    className="ad-primary homepage-heading-action workbench-chat-send"
                    disabled={!connected || !ready || busy || !prompt.trim()}
                    aria-label="发送消息"
                  >
                    <Send size={17} />
                  </button>
                </div>
              </form>
            </>
          )}
        </aside>
  );
  return { panel, busy, send };
}
