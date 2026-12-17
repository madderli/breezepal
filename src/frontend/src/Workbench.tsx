import { AgentAvatar, AgentName, agentName } from "./AgentAvatar";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  CirclePlay,
  ListTodo,
  TriangleAlert,
  ChevronDown,
  ChevronRight,
  FileText,
  MessageCircle,
  Plus,
  X,
} from "lucide-react";
import { api, ApiError, request } from "./api";
import ChatModelPicker from "./ChatModelPicker";
import { AccountAvatar, Badge, Dialog } from "./components";
import {
  needsTaskAttention,
  statusLabels,
  type Board,
  type Message,
  type Task,
} from "./model";
import { useWorkspaceGreeting } from "./useTimeGreeting";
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
  close,
}: {
  report: Report;
  close: () => void;
}) {
  const [content, setContent] = useState<string>();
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
      </div>
    </Dialog>
  );
}

type Period = "day" | "week" | "month";
const periods: Record<Period, string> = {
  day: "今天",
  week: "本周",
  month: "本月",
};
const attentionStates = new Set([
  "review",
  "blocked",
  "failed",
  "authorization",
  "uncertain",
  "completed",
  "stopped",
]);
const counts = ["pending", "running", "review", "paused", "completed"] as const;

function startOfPeriod(period: Period, now: Date) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "week")
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  if (period === "month") date.setDate(1);
  return date.getTime();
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
  openTaskCenter,
  createTask,
  createWorkspace,
  configureModels,
}: {
  board: Board;
  userName: string;
  connected: boolean;
  canCreateTask: boolean;
  canCreateWorkspace: boolean;
  canChat: boolean;
  canReadReports: boolean;
  openTask: (id: string, runId?: string) => void;
  openTaskCenter: () => void;
  createTask: (workspace?: string) => void;
  createWorkspace: () => void;
  configureModels: () => void;
}) {
  const [filter, setFilter] = useState("");
  const [period, setPeriod] = useState<Period>("day");
  const [reports, setReports] = useState<Report[]>();
  const [reportError, setReportError] = useState("");
  const [reportRetry, setReportRetry] = useState(0);
  const [previewReport, setPreviewReport] = useState<Report>();
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  const [summaryError, setSummaryError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [summary, setSummary] = useState<{
    space: string;
    period: Period;
    text: string;
  }>();
  const requested = useRef<{ text: string; key: string }>(undefined);
  const sending = useRef(false);
  const endOfChat = useRef<HTMLDivElement>(null);
  const chatToggle = useRef<HTMLButtonElement>(null);
  const greeting = useWorkspaceGreeting().split("！")[0];
  const now = new Date();
  const selectedSpace = board.workspaces.find((space) => space.id === filter);
  const spaceId = selectedSpace?.id ?? "";
  const tasks = board.tasks.filter(
    (task) => !spaceId || task.workspace === spaceId,
  );
  const openTasks = tasks.filter(needsTaskAttention);
  const urgent = openTasks.filter(
    (task) => task.configurationIssue || attentionStates.has(task.status),
  );
  const otherTasks = openTasks.filter((task) => !task.configurationIssue);
  const start = startOfPeriod(period, now);
  const today = startOfPeriod("day", now);
  const completed = tasks.filter((task) =>
    task.runs?.some(
      (run) =>
        run.status === "completed" &&
        !!run.finishedAt &&
        Date.parse(run.finishedAt) >= start &&
        Date.parse(run.finishedAt) <= now.getTime(),
    ),
  );
  const snapshotCounts = counts.map((status) => ({
    status,
    count:
      status === "completed"
        ? completed.length
        : openTasks.filter(
            (task) =>
              task.status === status ||
              (status === "pending" && task.status === "queued"),
          ).length,
  }));
  const visibleReports = (reports ?? []).filter((report) => {
    const at = Date.parse(report.revisionCreatedAt);
    return (
      at >= today &&
      at <= now.getTime() &&
      tasks.some((task) => task.id === report.origin.task)
    );
  });
  const reportTasks = openTasks.filter(
    (task) =>
      task.status !== "completed" &&
      task.steps.some((step) =>
        ["test_report", "test-report"].includes(step.skill),
      ) &&
      !visibleReports.some(
        (report) =>
          report.origin.task === task.id &&
          (!task.runId || report.origin.run === task.runId),
      ),
  );
  const running = otherTasks.filter((task) => task.status === "running");
  const todo = otherTasks.filter((task) =>
    ["pending", "queued", "paused"].includes(task.status),
  );
  const generated =
    summary?.period === period && summary.space === spaceId ? summary.text : "";
  const totals = snapshotCounts
    .map(({ status, count }) => `${statusLabels[status]} ${count} 项`)
    .join("，");
  const summaryText =
    generated ||
    `${periods[period]}完成执行 ${completed.length} 项，当前有 ${urgent.length} 项任务需要关注。`;

  useEffect(() => {
    if (!canReadReports || !connected) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const result = await request<{ items: Report[] }>(
          "/documents?output=test_report",
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setReports(
          result.items.filter(
            (report) =>
              report.policy.id === "test_report" &&
              report.lifecycle !== "retired",
          ),
        );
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

  useEffect(() => {
    if (!chatOpen || !canChat || !connected) return;
    let active = true;
    api
      .messages("global")
      .then((items) => {
        if (active && !sending.current) setMessages(items);
      })
      .catch((error: Error) => {
        if (active) setChatError(error.message);
      });
    return () => {
      active = false;
    };
  }, [chatOpen, canChat, connected]);

  useEffect(() => {
    const history = endOfChat.current?.parentElement;
    if (history) history.scrollTop = history.scrollHeight;
  }, [messages, chatOpen]);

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
    const showError = isSummary ? setSummaryError : setChatError;
    sending.current = true;
    setBusy(true);
    showError("");
    const pending =
      requested.current?.text === text
        ? requested.current
        : { text, key: crypto.randomUUID() };
    requested.current = pending;
    try {
      const reply = await api.message("global", text, "", pending.key);
      requested.current = undefined;
      if (isSummary) setSummary({ space: spaceId, period, text: reply.text });
      else setPrompt("");
      setMessages(await api.messages("global"));
    } catch (error) {
      if (error instanceof ApiError && error.status === 422)
        requested.current = undefined;
      showError((error as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  function generateSummary() {
    const observations = urgent.slice(0, 12).map((task) => {
      const step = task.steps.find((item) => item.status === task.status);
      return {
        task: task.title,
        status: statusLabels[task.status],
        step: step?.name,
      };
    });
    void send(
      `请为${selectedSpace?.name || "全部工作空间"}整理${periods[period]}工作小结。期间完成按去重任务统计，其他状态是当前快照。${totals}。已登记的当日报告 ${visibleReports.length} 份。需要关注的任务（最多 12 项）：${JSON.stringify(observations)}。请总结完成情况、稳定环节、阻碍与改进建议。缺少原因或统计依据时标注待核实。`,
      true,
    );
  }

  function taskMeta(task: Task) {
    const space = board.workspaces.find((item) => item.id === task.workspace);
    const flow = board.workflows.find((item) => item.id === task.workflow);
    const step = task.steps.find((item) => item.status === task.status);
    return [flow?.name, step?.name, space?.name ?? task.workspace]
      .filter(Boolean)
      .join(" · ");
  }

  function taskStatus(task: Task) {
    if (task.configurationIssue)
      return <span className="ad-badge error">配置失效</span>;
    if (task.status === "completed")
      return <span className="ad-badge green">待关闭</span>;
    return <Badge status={task.status} />;
  }

  function taskCard(task: Task, attention = false) {
    return (
      <article
        key={task.id}
        className={`workbench-row workbench-task-card${attention ? " attention" : ""}${task.status === "failed" ? " failed" : ""}`}
      >
        <div className="workbench-row-main">
          <div className="workbench-row-title">
            <strong>{task.title}</strong>
            {taskStatus(task)}
          </div>
          <small>{taskMeta(task)}</small>
          {task.status === "running" && task.steps.length > 0 && (
            <progress
              aria-label="执行进度"
              max={task.steps.length}
              value={
                task.steps.filter((item) => item.status === "completed").length
              }
            />
          )}
        </div>
        <button
          className={attention ? "ad-primary" : ""}
          onClick={() => openTask(task.id)}
        >
          {attention ? "去处理" : "查看详情"}
        </button>
      </article>
    );
  }

  return (
    <div className={`workbench-layout ${chatOpen ? "with-agent" : ""}`}>
      <div className="workbench-content">
        <header className="workbench-brief">
          <h1>
            {greeting}，{userName}
          </h1>
          <div className="workbench-reminder">
            <AgentAvatar />
            <p aria-live="polite">
              {urgent.length ? (
                <>
                  有 <strong>{urgent.length}</strong> 项任务需要优先处理。
                </>
              ) : running.length ? (
                <>
                  有 <strong>{running.length}</strong> 项任务正在进行。
                </>
              ) : todo.length ? (
                <>
                  有 <strong>{todo.length}</strong> 项任务待推进。
                </>
              ) : (
                "当前没有待处理任务。"
              )}
            </p>
            <button
              className="workbench-chat-toggle"
              ref={chatToggle}
              aria-expanded={chatOpen}
              aria-controls={chatOpen ? "workbench-agent" : undefined}
              onClick={() => setChatOpen(!chatOpen)}
            >
              <MessageCircle size={16} aria-hidden="true" />
              <span>和 <AgentName /> 对话</span>
            </button>
          </div>
        </header>
        <div className="workbench-toolbar homepage-heading">
          <button
            className="homepage-heading-action workbench-secondary"
            disabled={!canCreateWorkspace}
            onClick={createWorkspace}
          >
            <Plus size={16} />
            创建工作空间
          </button>
          <button
            className="ad-primary homepage-heading-action"
            disabled={!canCreateTask || selectedSpace?.paused}
            onClick={() => createTask(spaceId || undefined)}
          >
            <Plus size={16} />
            新建任务
          </button>
          <select
            className="homepage-heading-action"
            aria-label="工作空间筛选"
            value={spaceId}
            onChange={(event) => {
              setFilter(event.target.value);
              setCopyStatus("");
            }}
          >
            <option value="">全部工作空间</option>
            {board.workspaces.map((space) => (
              <option key={space.id} value={space.id}>
                {space.shortName ? `${space.shortName} · ` : ""}
                {space.name}
              </option>
            ))}
          </select>
        </div>
        <section className="workbench-section" aria-labelledby="wb-tasks">
          <header className="workbench-section-head">
            <h2 id="wb-tasks">任务</h2>
            <button className="workbench-section-link" onClick={openTaskCenter}>
              进入任务中心 <ChevronRight size={15} />
            </button>
          </header>
          <div className="workbench-task-groups">
            <section
              className="workbench-block workbench-task-group urgent"
              aria-labelledby="wb-focus"
            >
              <h3 id="wb-focus">
                <TriangleAlert size={16} aria-hidden="true" /> 急需处理{" "}
                <span className="ad-badge amber">{urgent.length}</span>
              </h3>
              <div className="workbench-list">
                {urgent.length ? (
                  urgent.map((task) => taskCard(task, true))
                ) : (
                  <p className="workbench-empty">当前没有需要你处理的任务。</p>
                )}
              </div>
            </section>
            <section
              className="workbench-block workbench-task-group running"
              aria-labelledby="wb-running"
            >
              <h3 id="wb-running">
                <CirclePlay size={16} aria-hidden="true" /> 正在进行{" "}
                <span className="ad-badge green">{running.length}</span>
              </h3>
              <div className="workbench-list">
                {running.length ? (
                  running.map((task) => taskCard(task))
                ) : (
                  <p className="workbench-empty">当前没有正在执行的任务。</p>
                )}
              </div>
            </section>
            <section
              className="workbench-block workbench-task-group todo"
              aria-labelledby="wb-unfinished"
            >
              <h3 id="wb-unfinished">
                <ListTodo size={16} aria-hidden="true" /> 今日待办{" "}
                <span className="ad-badge">{todo.length}</span>
              </h3>
              {todo.length ? (
                board.workspaces.map((space) => {
                  const items = todo.filter(
                    (task) => task.workspace === space.id,
                  );
                  if (!items.length) return null;
                  return (
                    <div
                      className="workbench-group"
                      role="group"
                      aria-label={space.name}
                      key={space.id}
                    >
                      <div className="workbench-row-title">
                        <span className="ad-badge green">
                          {space.shortName || space.name}
                        </span>
                        <strong>{space.name}</strong>
                        <small>{items.length} 项</small>
                      </div>
                      <div className="workbench-list">
                        {items.map((task) => (
                          <details className="workbench-todo" key={task.id}>
                            <summary>
                              <span>
                                <strong>{task.title}</strong>
                                <small>{taskMeta(task)}</small>
                              </span>
                              {taskStatus(task)}
                              <ChevronDown size={14} />
                            </summary>
                            <div className="workbench-todo-steps">
                              {task.steps.map((step, index) => (
                                <span
                                  key={step.id}
                                  className={`ad-badge ${step.status === "completed" ? "green" : ""}`}
                                >
                                  {index + 1} · {step.name}
                                </span>
                              ))}
                              <button onClick={() => openTask(task.id)}>
                                查看任务 <ChevronRight size={14} />
                              </button>
                            </div>
                          </details>
                        ))}
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="workbench-empty">今天没有待办任务。</p>
              )}
            </section>
          </div>
        </section>
        <section
          className="workbench-section workbench-reports"
          aria-labelledby="wb-reports"
        >
          <header className="workbench-section-head">
            <h2 id="wb-reports">当日报告</h2>
            {canReadReports && reports && !reportError && (
              <div className="workbench-report-counts">
                <span className="ad-badge green">
                  已生成 {visibleReports.length}
                </span>
                <span className="ad-badge">待生成 {reportTasks.length}</span>
              </div>
            )}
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
          ) : visibleReports.length || reportTasks.length ? (
            <div className="workbench-report-list">
              {visibleReports.map((report) => {
                const task = tasks.find(
                  (item) => item.id === report.origin.task,
                );
                const review =
                  !report.confirmed_by &&
                  task?.status === "review" &&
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
                      <div className="workbench-row-title">
                        <strong>{task?.title || "任务"} · 测试报告</strong>
                        <span
                          className={`ad-badge ${report.confirmed_by ? "green" : "amber"}`}
                        >
                          {report.confirmed_by ? "已确认" : "已生成 · 待确认"}
                        </span>
                      </div>
                      <small>
                        {report.policy.filename} ·{" "}
                        {new Date(report.revisionCreatedAt).toLocaleTimeString(
                          "zh-CN",
                          { hour: "2-digit", minute: "2-digit" },
                        )}
                      </small>
                    </div>
                    <div className="workbench-report-actions">
                      <button onClick={() => setPreviewReport(report)}>
                        查看报告
                      </button>
                      <button
                        className={review ? "ad-primary" : ""}
                        onClick={() =>
                          openTask(report.origin.task, report.origin.run)
                        }
                      >
                        {review ? "去确认" : "查看任务"}
                      </button>
                    </div>
                  </article>
                );
              })}
              {reportTasks.map((task) => (
                <article
                  className="workbench-row workbench-report"
                  key={task.id}
                >
                  <span className="workbench-report-icon">
                    <FileText size={18} aria-hidden="true" />
                  </span>
                  <div className="workbench-row-main">
                    <div className="workbench-row-title">
                      <strong>{task.title} · 测试报告</strong>
                      <span className="ad-badge">未生成</span>
                    </div>
                    <small>
                      {task.configurationIssue ||
                        `当前任务：${statusLabels[task.status]}，报告尚未登记。`}
                    </small>
                  </div>
                  <button onClick={() => openTask(task.id)}>
                    {task.configurationIssue || task.status === "failed"
                      ? "去处理"
                      : "查看任务"}
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <p className="workbench-empty">
              今天暂无报告。任务生成报告后会显示在这里。
            </p>
          )}
        </section>
        <section
          className="workbench-section workbench-summary"
          aria-labelledby="wb-summary"
        >
          <header className="workbench-section-head">
            <h2 id="wb-summary">工作小结</h2>
            <div className="workbench-period" aria-label="小结周期">
              {Object.entries(periods).map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={period === key}
                  onClick={() => {
                    setPeriod(key as Period);
                    setCopyStatus("");
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              disabled={!canChat || !connected || busy}
              onClick={generateSummary}
            >
              生成小结
            </button>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(summaryText);
                  setCopyStatus("已复制小结");
                } catch {
                  setCopyStatus("无法访问剪贴板，可以选中文本手动复制。");
                }
              }}
            >
              复制
            </button>
          </header>
          <div className="workbench-stats" aria-label="任务统计">
            {snapshotCounts.map(({ status, count }) => (
              <div key={status}>
                <strong>{count}</strong>
                <small>
                  {status === "completed"
                    ? `${periods[period]}完成`
                    : statusLabels[status]}
                </small>
              </div>
            ))}
          </div>
          <div className="workbench-greeting workbench-summary-note">
            <AgentAvatar />
            <div>
              <p className="workbench-summary-text">{summaryText}</p>
              {generated && <small>以上由 <AgentName /> 编写</small>}
            </div>
          </div>
          {summaryError && (
            <p className="workbench-note" role="alert">
              {summaryError}
            </p>
          )}
          {copyStatus && <small role="status"> {copyStatus}</small>}
        </section>
      </div>
      {previewReport && (
        <ReportPreview
          report={previewReport}
          close={() => setPreviewReport(undefined)}
        />
      )}
      {chatOpen && (
        <aside
          className="workbench-agent"
          id="workbench-agent"
          aria-label={`${agentName} 对话`}
        >
          <header>
            <AgentAvatar />
            <h2><AgentName /></h2>
            <button
              aria-label="收起 Agent"
              onClick={() => {
                setChatOpen(false);
                chatToggle.current?.focus();
              }}
            >
              <X size={16} />
            </button>
          </header>
          {!canChat ? (
            <p className="workbench-note">当前角色无法使用 Agent。</p>
          ) : (
            <>
              <div className="workbench-messages" aria-live="polite">
                {messages.length === 0 && (
                  <p className="workbench-note">
                    可以交流工作问题，或生成当前范围的工作小结。
                  </p>
                )}
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`workbench-message ${message.role}`}
                  >
                    {message.role === "user" ? (
                      <AccountAvatar name={userName} />
                    ) : (
                      <AgentAvatar className="workbench-message-avatar" />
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
                onSubmit={(event) => {
                  event.preventDefault();
                  void send(prompt);
                }}
              >
                <textarea
                  aria-label="对话内容"
                  placeholder={`告诉 ${agentName} 你想完成什么…`}
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  disabled={!connected || busy}
                />
                <div className="workbench-chat-tools">
                  <ChatModelPicker
                    context="global"
                    busy={busy}
                    ready={setReady}
                    onError={setChatError}
                    configure={configureModels}
                  />
                  <button
                    className="ad-primary"
                    disabled={!connected || !ready || busy || !prompt.trim()}
                    aria-label="发送消息"
                  >
                    <ArrowUp size={16} />
                  </button>
                </div>
                {chatError && <p role="alert">{chatError}</p>}
              </form>
            </>
          )}
        </aside>
      )}
    </div>
  );
}
