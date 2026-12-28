import { AgentAvatar, AgentName, agentName } from "./AgentAvatar";
import KnowledgeSettings from "./features/skills/KnowledgeSettings";
import ChatModelPicker from "./ChatModelPicker";
import WorkspaceKnowledgeDialog from "./WorkspaceKnowledgeDialog";
import { WorkspaceCard } from "./WorkspaceCard";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  Send,
  ChevronDown,
  CircleDot,
  Clock,
  PanelLeft,
  BookOpen,
  PanelRight,
  GitBranch,
  Layers,
  Menu,
  Paperclip,
  Pause,
  Plus,
  Search,
  TriangleAlert,
  X,
} from "lucide-react";
import { api, ApiError } from "./api";
import Workbench, { TaskCenterAgent } from "./Workbench";
import { TaskListRow, taskDayLabel, taskUpdatedAt } from "./TaskListRow";
import ProductSidebar from "./ProductSidebar";
import { AccountAvatar, Dialog, Badge } from "./components";
import { PersonalLogin, AccountSettings } from "./Account";
import { TaskForm, WorkspaceForm } from "./forms";
import { TaskEdit } from "./TaskEdit";
import { RunPanel, RunNotifications } from "./RunPanel";
import SkillCenter from "./features/skills/SkillCenter";
import { ConfigurationLibrary } from "./ConfigurationLibrary";
import { DocumentLibrary } from "./DocumentLibrary";
import { OutputPreferences } from "./OutputPreferences";
import {
  emptyBoard,
  needsTaskAttention,
  taskPriorityOrder,
  statusLabels,
  planIntervals,
  type Board,
  type Session,
  type Task,
  type Workspace,
  type Message,
} from "./model";
import "./preview/agent-demo.css";
import "./agent-app.css";
import "./task-detail.css";
import { PriorityDot } from "./TaskPriorityField";
import { priorityLabels } from "./model";

type Route = { page: string; id?: string; fromWorkspace?: string; fromWorkbench?: boolean };
function readRoute(): Route {
  const [page, encoded, source] = location.hash.slice(1).split("/");
  try {
    return {
      page: page || "start",
      id: encoded ? decodeURIComponent(encoded) : undefined,
      fromWorkspace: page === "task" && source && source !== "@workbench" ? decodeURIComponent(source) : undefined,
      fromWorkbench: page === "task" && source === "@workbench",
    };
  } catch {
    return { page: "start" };
  }
}
const landingPages = ["workbench", "home", "workspaces", "skills", "workflows", "analytics"];
function newestFirst(left: Task, right: Task) {
  return (right.createdAt ?? "").localeCompare(left.createdAt ?? "") || right.id.localeCompare(left.id, undefined, { numeric: true });
}
function recentlyUpdatedFirst(left: Task, right: Task) {
  return (Date.parse(taskUpdatedAt(right)) - Date.parse(taskUpdatedAt(left))) || newestFirst(left, right);
}
function TaskBadge({ task }: { task: Task }) {
  return task.closedAt ? <span className="badge closed">已关闭</span> : <Badge status={task.status} />;
}
export default function AgentApp() {
  const [route, setRoute] = useState(readRoute);
  const [session, setSession] = useState<Session | null>(null);
  const [board, setBoard] = useState<Board>(emptyBoard);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const [mobile, setMobile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState("");
  const [closeTaskId, setCloseTaskId] = useState("");
  const [closeTaskError, setCloseTaskError] = useState("");
  const closeTaskRevision = useRef("");
  const closeTaskRequest = useRef<{ signature: string; key: string } | null>(null);
  const [disableWorkspaceId, setDisableWorkspaceId] = useState("");
  const [disableError, setDisableError] = useState("");
  const [viewingKnowledge, setViewingKnowledge] = useState<{ id: string; name: string; savedWithWarnings?: boolean }>();
  const [editingWorkspace, setEditingWorkspace] = useState<Workspace>();
  const [draft, setDraft] = useState<Partial<Task>>();
  const [prompt, setPrompt] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatError, setChatError] = useState("");
  const [requestedRun, setRequestedRun] = useState<string>();
  const [period, setPeriod] = useState("all");
  const [metricWs, setMetricWs] = useState("all");
  const [metricQuery, setMetricQuery] = useState("");
  const [historyByScope, setHistoryByScope] = useState<Record<string, boolean>>({});
  const [taskSpaceFilter, setTaskSpaceFilter] = useState<string[]>([]);
  const [taskSearch, setTaskSearch] = useState("");
  const [spaceStatus, setSpaceStatus] = useState("active");
  const [workspaceTaskSearch, setWorkspaceTaskSearch] = useState("");
  const [centerChat, setCenterChat] = useState(false);
  const [taskStatusFilter, setTaskStatusFilter] = useState("active");
  const [detailScope, setDetailScope] = useState<string>();
  const [listOpen, setListOpen] = useState(true);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [workspaceChat, setWorkspaceChat] = useState<string>();
  const listScroll = useRef<Record<string, number>>({});
  const listElement = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  const flight = useRef<Promise<void> | null>(null);
  const messageKey = useRef<
    { text: string; context: string; key: string } | undefined
  >(undefined);
  const go = (page: string, id?: string, fromWorkspace?: string) => {
    location.hash = page + (id ? "/" + encodeURIComponent(id) : "") +
      (page === "task" && fromWorkspace ? "/" + (fromWorkspace === "@workbench" ? fromWorkspace : encodeURIComponent(fromWorkspace)) : "");
    setMobile(false);
  };
  const refresh = useCallback(async () => {
    if (flight.current) return flight.current;
    const token = generation.current;
    const work = (async () => {
      try {
        const s = await api.session();
        const b = s.authenticated ? await api.board() : emptyBoard();
        if (token !== generation.current) return;
        setSession(s);
        setBoard(b);
        setConnected(true);
        setError("");
      } catch (e) {
        if (token !== generation.current) return;
        setConnected(false);
        setError((e as Error).message);
        if (e instanceof ApiError && e.status === 401) {
          setSession(null);
          setBoard(emptyBoard());
        }
      }
    })();
    flight.current = work;
    try {
      await work;
    } finally {
      if (flight.current === work) flight.current = null;
    }
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = "light";
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      clearInterval(timer);
      generation.current++;
      flight.current = null;
    };
  }, [refresh]);
  useEffect(() => {
    const change = () => {
      setRoute(readRoute());
      setPrompt("");
      setFiles([]);
      setMessages([]);
      setChatError("");
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  const can = (permission: string) =>
    connected &&
    !!session?.authenticated &&
    !!session.capabilities.includes(permission);
  const sourceWorkspace = route.page === "workspace" ? route.id : route.fromWorkspace;
  const isTaskCenter = route.page === "home" || (route.page === "task" && !sourceWorkspace);
  useEffect(() => {
    setSpaceStatus("active");
    setWorkspaceTaskSearch("");
  }, [sourceWorkspace]);
  const isWorkspaceOverview = route.page === "workspace";
  const task = route.page === "task" ? board.tasks.find((item) => item.id === route.id) : undefined;
  const scopeKey = sourceWorkspace ? "workspace:" + sourceWorkspace : "tasks";
  const history = !sourceWorkspace && !!historyByScope[scopeKey];
  const showWorkspaceChat = isWorkspaceOverview && !!sourceWorkspace && workspaceChat === sourceWorkspace;
  const taskOrigin = sourceWorkspace ?? (route.fromWorkbench || route.page === "workbench" ? "@workbench" : undefined);
  const returnToOrigin = () => route.fromWorkbench ? go("workbench") : sourceWorkspace ? go("workspace", sourceWorkspace) : go("home");
  const openScopedTask = (id: string) => {
    setRequestedRun(undefined);
    go("task", id, taskOrigin);
  };
  useEffect(() => {
    if (listElement.current) listElement.current.scrollTop = listScroll.current[scopeKey + history] ?? 0;
  }, [scopeKey, history, route.page, connected]);
  const workspace = board.workspaces.find(
    (w) =>
      w.id ===
      (task?.workspace || (route.page === "workspace" ? route.id : undefined)),
  );
  useEffect(() => { setDetailScope(undefined); }, [route.fromWorkspace, route.page]);
  const [taskView, setTaskView] = useState<"chat" | "execution" | "list">("chat");
  const [executionOpen, setExecutionOpen] = useState(true);
  const [expandedTitle, setExpandedTitle] = useState(false);
  const [expandedScope, setExpandedScope] = useState(false);
  const [taskNotice, setTaskNotice] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    setTaskView("chat");
    setExpandedTitle(false);
    setExpandedScope(false);
  }, [task?.id]);
  const [chatReady, setChatReady] = useState(false);
  const context = task
    ? `task:${task.id}`
    : workspace
      ? `workspace:${workspace.id}`
      : "global";
  const isLanding =
    landingPages.includes(route.page) || ["models", "knowledge"].includes(route.page);
  const isChat = !!task || ["workspace", "start"].includes(route.page);
  const pendingTasks = board.tasks.filter(needsTaskAttention);
  const pendingCount = pendingTasks.length;
  useEffect(() => {
    if (connected && session?.authenticated && route.page === "start") {
      go("workbench");
    }
  }, [connected, session?.authenticated, route.page]);
  useEffect(() => {
    let active = true;
    setMessages([]);
    if (can("chat") && task)
      api
        .messages(context)
        .then((m) => {
          if (active) setMessages(m);
        })
        .catch((e) => {
          if (active) setChatError(e.message);
        });
    return () => {
      active = false;
    };
  }, [context, connected, session?.authenticated, task?.id]);
  async function mutate(operation: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await operation();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.status === 401) {
        setSession(null);
        setBoard(emptyBoard());
      }
    } finally {
      setBusy(false);
    }
  }
  async function newTask(copy?: Task) {
    if (copy) {
      setBusy(true);
      setError("");
      try {
        const copiedFiles = await Promise.all(
          (copy.attachments || []).map(async (attachment) => {
            const response = await fetch(
              `/api/v1/tasks/${encodeURIComponent(copy.id)}/attachments/${encodeURIComponent(attachment.id)}`,
              { credentials: "same-origin" },
            );
            if (!response.ok)
              throw new Error("复制附件失败，请重试。原任务未修改。");
            return new File([await response.blob()], attachment.name);
          }),
        );
        setFiles(copiedFiles);
      } catch (e) {
        setError((e as Error).message);
        return;
      } finally {
        setBusy(false);
      }
    }
    setDraft(
      copy
        ? { ...copy, expectedDeliveryAt: undefined, title: `${copy.title}（副本）` }
        : { title: prompt.slice(0, 200), description: prompt },
    );
    setDialog("task");
  }
  async function send() {
    if (busy || !prompt.trim() || workspace?.paused) return;
    if (!task || !can("chat") || !chatReady) return;
    const origin = location.hash;
    const text = prompt.trim();
    if (
      messageKey.current?.text !== text ||
      messageKey.current.context !== context
    )
      messageKey.current = { text, context, key: crypto.randomUUID() };
    setBusy(true);
    setChatError("");
    try {
      await api.message(context, text, "", messageKey.current.key);
      const next = await api.messages(context);
      if (location.hash === origin) {
        setMessages(next);
        setPrompt("");
        messageKey.current = undefined;
      }
    } catch (e) {
      if ((e as { status?: number }).status === 422)
        messageKey.current = undefined;
      if (location.hash === origin) setChatError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const tasksIn = (id: string) =>
    pendingTasks.filter((t) => t.workspace === id);
  const closingTask = board.tasks.find((item) => item.id === closeTaskId);
  const pendingChildren = (item: Task) => item.main && item.group
    ? board.tasks.filter((child) => child.group === item.group && !child.main && !child.closedAt)
    : [];
  function requestCloseTask(item: Task) {
    setCloseTaskId(item.id);
    setCloseTaskError("");
    closeTaskRevision.current = item.revision;
    closeTaskRequest.current = null;
    setDialog("close-task");
  }
  const overviewNow = new Date();
  const rows = (items: Task[], withClose = false) => (
    <div className="ad-task-list shared-task-list">{items.map(item => {
      const workspace = board.workspaces.find(space => space.id === item.workspace);
      const showClose = withClose && can("task.manage") && item.allowedActions.includes("close");
      const plan = item.planAt && [item.planInterval && planIntervals[item.planInterval], item.planAt.replace("T", " ")].filter(Boolean).join(" ");
      const prefix = [groupRole(item), plan].filter(Boolean).join(" · ");
      return <TaskListRow key={item.id} task={item} now={overviewNow} center overview
        workspace={workspace?.shortName ?? item.workspace}
        open={() => {
          setHistoryByScope(scopes => ({ ...scopes, [scopeKey]: !!item.closedAt }));
          openScopedTask(item.id);
        }}
        detail={prefix ? prefix + " · " : undefined}
        actions={showClose ? <button type="button" onClick={() => requestCloseTask(item)} disabled={busy}>关闭任务</button> : undefined}
      />;
    })}</div>
  );
  const dateRows = (items: Task[]) => {
    const groups = new Map<string, Task[]>();
    for (const item of items) {
      const date = new Date(item.createdAt || "");
      const label = Number.isFinite(date.getTime()) ? taskDayLabel(date, overviewNow) : "日期未知";
      groups.set(label, [...(groups.get(label) ?? []), item]);
    }
    return [...groups].map(([label, tasks]) => <div key={label} className="task-overview-group">
      <h3>{label}</h3>{rows(tasks)}
    </div>);
  };
  const matchesTaskSearch = (item: Task, search: string) => {
    const term = search.trim().toLocaleLowerCase();
    return !term || [item.id, item.title, item.description,
      ...(item.products ?? []), ...(item.projects ?? [])].some((value) => value?.toLocaleLowerCase().includes(term));
  };
  const taskSearchField = (value: string, change: (text: string) => void, filters?: React.ReactNode) => (
    <div className="sc-toolbar task-search-toolbar">
      <label className="sc-search">
        <Search size={16} aria-hidden="true" />
        <input type="search" aria-label="搜索任务" placeholder="搜索任务名称、编号或描述…"
          value={value} onChange={(event) => change(event.target.value)} />
      </label>
      {filters}
    </div>
  );
  const planSection = (id: string, items: Task[]) => (
    <section className="task-overview-section" aria-labelledby={id}>
      <div className="task-overview-toolbar"><Clock size={17} /><h2 id={id}>计划任务</h2><span>{items.length} 项</span></div>
      {(["scheduled", "recurring"] as const).map(type => {
        const plans = items.filter(item => item.planType === type);
        return <div key={type} className="task-overview-group">
          <h3>{type === "scheduled" ? "预约任务" : "周期任务"} · {plans.length}</h3>
          {plans.length > 0 && rows(plans)}
        </div>;
      })}
    </section>
  );
  const metricTerm = metricQuery.trim().toLocaleLowerCase();
  const filtered = board.tasks.filter(
    (t) =>
      (metricWs === "all" || t.workspace === metricWs) &&
      (!metricTerm || [t.id, t.title, ...(t.products ?? []), ...(t.projects ?? [])].some(
        (value) => value.toLocaleLowerCase().includes(metricTerm),
      )) &&
      (period === "all" ||
        (!!t.createdAt &&
          Date.now() - Date.parse(t.createdAt) < Number(period) * 86400000)),
  );
  if (!session?.authenticated)
    return (
      <PersonalLogin
        session={session}
        connected={connected}
        connectionError={error}
        refresh={refresh}
        loggedIn={async () => {
          generation.current++;
          flight.current = null;
          go("workbench");
          await refresh();
        }}
      />
    );
  const userName = session.user?.name || "用户";
  const canEditPriority = !!task && can("task.manage") && !task.closedAt && task.status !== "running";
  const canEditTask = !!task && canEditPriority &&
    (!task.runId || task.status === "pending" || task.status === "paused");
  const timeline = [...messages].sort((left, right) =>
    (left.createdAt ?? "").localeCompare(right.createdAt ?? ""));
  const groupSize = new Map<string, number>();
  for (const item of board.tasks) {
    if (item.group) groupSize.set(item.group, (groupSize.get(item.group) ?? 0) + 1);
  }
  const groupRole = (item: Task) => !item.main ? "子任务" : (groupSize.get(item.group) ?? 0) > 1 ? "主任务" : "";
  const isRelated = (item: Task) => !!groupRole(item) || !!item.relationships?.length;
  const members = task?.group ? board.tasks.filter((item) => item.id !== task.id && item.group === task.group) : [];
  const relationIds = new Set(task?.relationships?.filter((link) => link.direction !== "parallel").map((link) => link.taskId));
  if (task && isRelated(task)) {
    members.filter((item) => task.main || item.main).forEach((item) => relationIds.add(item.id));
  }
  const relatedTasks = board.tasks.filter((item) => relationIds.has(item.id));
  const relationLabel = (item: Task) => {
    const direction = task?.relationships?.find((link) => link.taskId === item.id)?.direction;
    const role = task?.group && item.group === task.group ? (item.main ? "主任务" : "子任务") : "";
    return [role, direction && { predecessor: "前置", successor: "后置", parallel: "并行" }[direction]].filter(Boolean).join(" · ");
  };
  const reference = task && (task.skill ? task.steps[0]?.name || task.skill
    : board.workflows.find((flow) => flow.id === task.workflow)?.name || task.workflow);
  const listScope = sourceWorkspace ?? detailScope ?? "";
  const sourceName = board.workspaces.find(space => space.id === sourceWorkspace)?.name;
  const openRelatedTask = (item: Task) => {
    if (!sourceWorkspace && listScope && listScope !== item.workspace) setDetailScope("");
    openScopedTask(item.id);
  };
  const listTasks = board.tasks.filter((item) =>
    (!listScope || item.workspace === listScope) &&
    (sourceWorkspace ? needsTaskAttention(item) : item.id === task?.id || needsTaskAttention(item) !== history),
  ).sort(listScope ? recentlyUpdatedFirst : taskPriorityOrder);
  const mainsByGroup = new Map(listTasks.filter((item) => item.main && item.group).map((item) => [item.group, item.id]));
  const topTasks = listTasks.filter((item) => item.main || !mainsByGroup.has(item.group));
  const nestedTaskRow = (item: Task, parent?: Task) => (
    <button type="button" aria-current={task?.id === item.id ? "page" : undefined}
      className={parent ? "detail-row child-task" : "detail-row"}
      title={item.title}
      onClick={() => { setTaskView("chat"); if (task?.id !== item.id) openScopedTask(item.id); }}>
      <strong><PriorityDot priority={item.priority ?? "medium"} /> <span>{item.title}</span></strong>
      <span>{item.id} <TaskBadge task={item} />{parent && <small>子任务</small>}</span>
    </button>
  );
  const needsAction = (item: Task) => !item.closedAt && (!!item.configurationIssue || ["review", "failed"].includes(item.status));
  const statusButtons = (items: Task[], selected: string, change: (key: string) => void, includeClosed = false) => (
    <div className="sc-source-filter" role="group" aria-label="状态筛选">
      {Object.entries(statusLabels).map(([key, label]) =>
        (includeClosed || key !== "closed") && <button type="button" key={key} aria-pressed={selected === key}
          className={selected === key ? "active" : ""} onClick={() => change(selected === key ? "active" : key)}>
          {label}<span>{items.filter(item => matchesStatus(item, key)).length}</span>
        </button>)}
    </div>
  );
  function matchesStatus(item: Task, key: string) {
    return key === "active" ? !item.closedAt : (item.closedAt ? "closed" : item.status) === key;
  }
  const centerTasks = board.tasks.filter(item =>
    (!taskSpaceFilter.length || taskSpaceFilter.includes(item.workspace)) && matchesTaskSearch(item, taskSearch)
  ).sort(taskPriorityOrder);
  const isPlan = (item: Task) => !item.closedAt && item.status === "pending" &&
    (item.planType === "scheduled" || item.planType === "recurring");
  const selectedTasks = centerTasks.filter(item => matchesStatus(item, taskStatusFilter));
  const processing = ["pending", "running", "review", "paused", "failed"] as const;
  const centerVisible = selectedTasks.filter(item => taskStatusFilter === "closed" ||
    (!isPlan(item) && processing.some(status => item.status === status)));
  const centerStatusGroups = processing.map(status =>
    [status, centerVisible.filter(item => item.status === status)] as const).filter(([, items]) => items.length);
  const doneTasks = selectedTasks.filter(item => !item.closedAt && item.status === "completed");
  const spaceTasks = board.tasks.filter(item => item.workspace === sourceWorkspace && !item.closedAt &&
    matchesTaskSearch(item, workspaceTaskSearch)
  ).sort(newestFirst);
  const selectedSpace = spaceTasks.filter(item => matchesStatus(item, spaceStatus));
  const spaceOpen = selectedSpace.filter(item => !isPlan(item));
  const toggleGroup = (id: string) => setCollapsedGroups((current) => ({ ...current, [id]: !current[id] }));
  const showExecution = () => {
    setExecutionOpen(true);
    setTaskView("execution");
  };
  const closeExecution = () => {
    setExecutionOpen(false);
    setTaskView("chat");
  };
  const eventTime = (at: string) => at && new Date(at).toLocaleString(undefined, {
    month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
  return (
    <div className="agent-demo production-agent">
      <ProductSidebar
        activePage={route.page === "task" ? "" : route.page}
        workspaceId={route.page === "workspace" ? workspace?.id : undefined}
        workspaces={board.workspaces.map((w) => ({
          id: w.id,
          shortName: w.shortName,
          name: w.name,
          count: tasksIn(w.id).length,
        }))}
        taskCount={pendingCount}
        roleLabel={session.roleName ?? (session.role === "tester" ? "测试工程师" : undefined)}
        userName={userName}
        mobile={mobile}
        close={() => setMobile(false)}
        navigate={go}
        openWorkspace={(id) => go("workspace", id)}
        canCreate={can("workspace.write")}
        newWorkspace={() => {
          setEditingWorkspace(undefined);
          setDialog("workspace");
        }}
        settings={() => {
          setMobile(false);
          setDialog("settings");
        }}
        account={() => {
          setMobile(false);
          setDialog("account");
        }}
        busy={busy}
        logout={() =>
          void mutate(async () => {
            await api.logout();
            generation.current++;
            flight.current = null;
            setSession(null);
            setBoard(emptyBoard());
            setFiles([]);
            setMessages([]);
            go("start");
          })
        }
      />
      <div className={`ad-shell ${isChat || route.page === "home" ? "ad-workspace-shell" : ""}${route.page === "workbench" ? " workbench-shell" : ""}${route.page === "home" || isWorkspaceOverview ? " task-overview-shell" : ""}`}>
        <header className={`ad-header ${isLanding || task || isWorkspaceOverview ? "landing-header" : ""}`}>
          <button
            className="ad-mobile"
            aria-label="打开导航"
            aria-expanded={mobile}
            aria-controls="product-sidebar"
            onClick={() => setMobile(!mobile)}
          >
            <Menu size={20} />
          </button>
          <div className={isLanding || task || isWorkspaceOverview ? "header-title-hidden" : ""}>
            {isChat ? (
              <>
                <Layers size={16} />
                {workspace ? (
                  <>
                    <b className="workspace-header-id">{workspace.shortName ?? workspace.id}</b>
                    {workspace.name}
                  </>
                ) : (
                  "欢迎使用"
                )}
              </>
            ) : (
              (
                {
                  workbench: "我的工作台",
                  home: "我的任务",
                  workspaces: "工作空间",
                  skills: "技能中心",
                  models: "模型配置",
                  workflows: "工作流",
                  analytics: "分析统计",
                } as Record<string, string>
              )[route.page]
            )}
          </div>
          {!isLanding && !isChat && !isTaskCenter && (
            <button onClick={() => void refresh()} disabled={busy}>
              刷新
            </button>
          )}
        </header>
        {error && (
          <div className="production-notice" role="alert">
            {error}
            <button onClick={() => void refresh()}>重新连接</button>
          </div>
        )}
        {task && <div className="task-detail-tabs" role="group" aria-label="任务视图">
          <button type="button" onClick={returnToOrigin}><ChevronLeft size={14} />返回</button>
          <button type="button" aria-pressed={taskView === "list"} onClick={() => { setListOpen(true); setTaskView("list"); }}>任务列表</button>
          <button type="button" aria-pressed={taskView === "chat"} onClick={() => setTaskView("chat")}>任务详情</button>
          <button type="button" aria-pressed={taskView === "execution"} onClick={showExecution}>执行面板</button>
        </div>}
        <div className={`ad-body${isTaskCenter || task ? " task-center-body" : ""}${task ? " task-detail-panes" : ""}`}
          data-task-view={taskView} data-execution-open={executionOpen} data-list-open={listOpen}>
          {task && <nav className="task-center-list" aria-label="任务列表">
            {listOpen ? <>
              <div className="detail-index-head">
                <button type="button" onClick={returnToOrigin}>
                  <ChevronLeft size={15} />{route.fromWorkbench ? "返回我的工作台" : sourceWorkspace ? "返回工作空间" : "返回任务中心"}
                </button>
                <div>
                  {sourceWorkspace ? (
                    <strong className="detail-space-name">{sourceName || "当前工作空间"}</strong>
                  ) : <>
                    <strong>{history ? "历史任务" : listScope ? "空间任务" : "全部任务"}</strong>
                    <select aria-label="切换任务范围" value={history ? "@history" : listScope} onChange={(event) => {
                      const value = event.target.value;
                      setHistoryByScope(scopes => ({ ...scopes, [scopeKey]: value === "@history" }));
                      setDetailScope(value === "@history" ? undefined : value);
                    }}>
                      <option value="">全部任务</option>
                      {board.workspaces.map((space) => <option key={space.id} value={space.id}>{space.name}</option>)}
                      <option value="@history">历史任务</option>
                    </select>
                  </>}
                  <button type="button" aria-label="收起任务列表" onClick={() => { setListOpen(false); setTaskView("chat"); }}><PanelLeft size={15} /></button>
                </div>
                <small>{listScope ? "按更新时间倒序" : "按优先级排序"}</small>
              </div>
              <div className="detail-index">
                {topTasks.map(item => {
                  const children = item.main && item.group ? listTasks.filter(child => !child.main && child.group === item.group) : [];
                  return <div className="task-list-tree" key={item.id}>
                    <div className="detail-parent">{nestedTaskRow(item)}
                      {!!children.length && <button type="button" aria-expanded={!collapsedGroups[item.id]}
                        aria-label={collapsedGroups[item.id] ? "展开子任务" : "收起子任务"} onClick={() => toggleGroup(item.id)}>
                        <ChevronDown size={15} />
                      </button>}
                    </div>
                    {!!children.length && !collapsedGroups[item.id] && <div className="detail-children">
                      {children.map(child => <div key={child.id}>{nestedTaskRow(child, item)}</div>)}
                    </div>}
                  </div>;
                })}
                {!listTasks.length && <p>{history ? "暂无历史任务。" : "暂无未关闭任务。"}</p>}
              </div>
            </> : <button type="button" aria-label="展开任务列表" className="task-list-reopen" onClick={() => setListOpen(true)}><PanelLeft size={17} /></button>}
          </nav>}
          <main
            className={
              isChat && !isWorkspaceOverview
                ? `ad-chat-main ${route.page === "start" ? "ad-chat-start" : ""}`
                : `ad-main ${isLanding ? "homepage-main" : ""}`
            }
          >
            {isWorkspaceOverview && workspace ? (
              <div className="task-center-frame">
                <div className="task-overview-content workspace-task-overview" ref={listElement}
                  onScroll={event => { listScroll.current[scopeKey + history] = event.currentTarget.scrollTop; }}>
                  <header className="sc-page-heading homepage-heading">
                    <div>
                      <span className="ad-kicker">WORKSPACE</span>
                      <div className="center-title">
                        <h1>{workspace.shortName} · {workspace.name}</h1>
                        {can("chat") && <button type="button" className="center-chat-toggle" aria-expanded={showWorkspaceChat}
                          onClick={() => setWorkspaceChat(showWorkspaceChat ? undefined : workspace.id)}>
                          <AgentAvatar />{showWorkspaceChat ? "收起对话" : "和 Breela 对话"}
                        </button>}
                      </div>
                      <p>{workspace.description || "按创建日期查看本工作空间的任务。"}</p>
                    </div>
                    <div className="task-page-actions">
                      <button type="button" className="homepage-heading-action" onClick={() => setViewingKnowledge(workspace)}><BookOpen size={15} />知识库</button>
                      <button type="button" className="ad-primary homepage-heading-action" aria-label="新任务" disabled={busy || workspace.paused || !can("task.create")}
                        onClick={() => newTask()}><Plus size={16} />新建任务</button>
                    </div>
                  </header>
                  <div className="skill-center-demo task-center-query">
                    {taskSearchField(workspaceTaskSearch, setWorkspaceTaskSearch, statusButtons(spaceTasks, spaceStatus, setSpaceStatus))}
                  </div>
                  {workspace.paused && <div className="workspace-state-notice">
                    <Pause size={15} /><span>工作空间已停用。</span>
                    <button type="button" disabled={busy || !can("workspace.write")} onClick={() =>
                      void mutate(() => api.saveWorkspace({ paused: false, expectedRevision: workspace.revision }, workspace.id))}>
                      启用工作空间
                    </button>
                  </div>}
                  <section className="task-overview-section" aria-labelledby="space-open-tasks">
                    <div className="task-overview-toolbar"><h2 id="space-open-tasks">未关闭任务</h2><span>{spaceOpen.length} 项</span></div>
                    {spaceOpen.length ? dateRows(spaceOpen) : <p className="task-overview-empty">暂无符合条件的未关闭任务。</p>}
                  </section>
                  {planSection("space-task-plans", selectedSpace.filter(isPlan))}
                </div>
                {showWorkspaceChat && can("chat") && <div className="workbench-frame center-agent">
                  <TaskCenterAgent key={context} context={context} userName={userName}
                    connected={connected && !workspace.paused} canChat={can("chat")} configureModels={() => go("models")}
                    taskGreeting={workspace.name + "当前筛选范围内有 " + selectedSpace.length + " 项未关闭，" + selectedSpace.filter(needsAction).length + " 项需要你处理。"} />
                </div>}
              </div>
            ) : isChat && (
              <>
                {task && <header className="task-detail-title">
                  <div className="task-detail-heading-line">
                    <h1>
                      <button type="button" className="task-detail-title-button" aria-expanded={expandedTitle}
                        onClick={() => setExpandedTitle(!expandedTitle)}>
                        {isRelated(task) ? <GitBranch size={17} aria-label="关联任务" /> : <CircleDot size={17} aria-label="独立任务" />}
                        <span className="task-detail-id">{task.id}</span>
                        <span className={expandedTitle ? "task-detail-full" : "task-detail-ellipsis"}>{task.title}</span>
                      </button>
                    </h1>
                    {isRelated(task) && <span className="task-kind">{groupRole(task) || "关联任务"}</span>}
                    <TaskBadge task={task} />
                  </div>
                  <div className="detail-meta">
                    <strong><PriorityDot priority={task.priority ?? "medium"} />{priorityLabels[task.priority ?? "medium"]}优先级</strong>
                    {" · "}{workspace?.shortName ?? workspace?.name} 工作空间 · 引用{task.skill ? "技能" : "工作流"}<b>「{reference}」</b>
                  </div>
                  {relatedTasks.map(item => <div key={item.id} className="detail-link">
                    <strong>{relationLabel(item) === "主任务" ? "所属主任务" : relationLabel(item)}</strong>
                    <button type="button" title={item.title} onClick={() => openRelatedTask(item)}>
                      {item.id} <b>{item.title}</b><TaskBadge task={item} />
                    </button>
                  </div>)}
                  {task.closedAt && <p className="task-closed-note">任务已关闭，产物和执行记录仍可查看。</p>}
                  <div className="ad-execution-actions task-detail-actions">
                    {can("task.manage") && <button type="button"
                      disabled={busy || !!task.closedAt || !task.allowedActions.includes("close")}
                      onClick={() => requestCloseTask(task)}>关闭任务</button>}
                    {(isRelated(task) || canEditTask) && <button type="button" onClick={() => setDialog("task-relations")}>关联任务</button>}
                    <button type="button" className="detail-more" aria-expanded={expandedScope} onClick={() => setExpandedScope(!expandedScope)}>
                      详细信息
                    </button>
                    {!executionOpen && <button type="button" className="open-task-execution" onClick={showExecution}>
                      <PanelRight size={15} />打开执行面板
                    </button>}
                  </div>
                  {expandedScope && <div className="task-detail-information">
                    <p>{task.description || "需求见附件。"}</p>
                          {task.attachments?.map((a) => (
                            <a
                              className="production-attachment"
                              key={a.id}
                              href={`/api/v1/tasks/${encodeURIComponent(task.id)}/attachments/${encodeURIComponent(a.id)}`}
                              download
                            >
                              {a.name}
                            </a>
                          ))}
                    <dl>
                      {task.expectedDeliveryAt && (
                        <div><dt>预计交付时间</dt><dd><time dateTime={task.expectedDeliveryAt}>{task.expectedDeliveryAt.replace("T", " ")}</time></dd></div>
                      )}
                      <div><dt>所属产品</dt><dd>{task.products?.join("、") || "—"}</dd></div>
                      <div><dt>所属项目</dt><dd>{task.projects?.join("、") || "—"}</dd></div>
                      <div><dt>所属工作空间</dt><dd>{workspace?.name ?? task.workspace}</dd></div>
                      {task.outputDirectory && <div><dt>产物目录</dt><dd>{task.outputDirectory}</dd></div>}
                    </dl>
                    {canEditPriority && <button type="button" disabled={busy} onClick={() => setDialog("edit-task")}>
                      {canEditTask ? "编辑任务" : "编辑优先级"}
                    </button>}
                    {can("task.create") && <button type="button" disabled={busy} onClick={() => newTask(task)}>复制任务</button>}
                  </div>}
                </header>}
                <div className="ad-chat-scroll">
                  {!workspace || !task ? (
                    <div className="ad-welcome">
                      <h1>
                        {board.workspaces.length
                          ? "工作空间不可用"
                          : "创建你的第一个工作空间"}
                      </h1>
                      <p>
                        {board.workspaces.length
                          ? "请从左侧选择工作空间。"
                          : "创建工作空间，组织任务和常用知识。"}
                      </p>
                      <button
                        className="ad-primary"
                        disabled={!can("workspace.write")}
                        onClick={() => {
                          setEditingWorkspace(undefined);
                          setDialog("workspace");
                        }}
                      >
                        创建工作空间
                      </button>
                    </div>
                  ) : (
                    <div className="detail-intro">
                      <AgentAvatar />
                      <div><strong>{agentName}</strong>
                        <p>{task.closedAt ? "这项任务已关闭，你可以查看执行记录和产物。" :
                          task.configurationIssue || task.statusReason || ({
                            pending: "任务已准备好。你可以先核对执行步骤，也可以告诉我你想了解什么。",
                            running: "任务正在执行，我可以帮你梳理当前进展。",
                            review: "有事项需要你确认，先看看下面的提示吧。",
                            paused: "任务已暂停，你可以查看进度，再决定何时继续。",
                            failed: "任务执行失败了。你可以查看出错的步骤，我也可以帮你分析原因。",
                            completed: "任务已完成，请核对执行结果和产物，再决定是否关闭任务。",
                            closed: "任务已关闭。",
                          })[task.status]}</p>
                      </div>
                    </div>
                  )}
                  {(task ? timeline : []).map((m) => {
                    if (task && m.role === "user") {
                      return <div className="ad-message task-user-message" key={m.id}>
                        <div className="task-user-bubble">
                          <p>{m.text}</p>
                          {m.createdAt && <time dateTime={m.createdAt}>{eventTime(m.createdAt)}</time>}
                        </div>
                      </div>;
                    }
                    return <div className={`ad-message ${m.role}`} key={m.id}>
                      {m.role === "user" ? <AccountAvatar name={userName} /> : (
                        <span className="ad-message-avatar" aria-hidden="true"><AgentAvatar /></span>
                      )}
                      <div className="workspace-message-bubble">
                        <span className="workspace-message-author">
                          {m.role === "user"
                            ? session.user?.name || "你"
                            : <AgentName />}
                          {task && m.createdAt && <time dateTime={m.createdAt}>{eventTime(m.createdAt)}</time>}
                        </span>
                        <p>{m.text}</p>
                        {m.role === "assistant" && m.model && (
                          <small>模型：{m.model}</small>
                        )}
                      </div>
                    </div>;
                  })}
                  {task && <div className="task-conversation-notice" ref={setTaskNotice} />}
                </div>
                {workspace && task && !task.closedAt && can("chat") && (
                  <div className="workspace-composer">
                    <form
                      className="ad-composer"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void send();
                      }}
                    >
                      <textarea
                        id="workspace-message-input"
                        aria-label={`发送给 ${agentName}`}
                        placeholder={"和 " + agentName + " 说点什么…"}
                        value={prompt}
                        disabled={busy || !connected || workspace.paused}
                        onChange={(e) => setPrompt(e.target.value)}
                        onKeyDown={(e) => {
                          if (
                            e.key === "Enter" &&
                            !e.shiftKey &&
                            !e.nativeEvent.isComposing && chatReady
                          ) {
                            e.preventDefault();
                            void send();
                          }
                        }}
                      />
                      <details className="detail-tools">
                        <summary aria-label="对话模型与任务资料" title="对话模型与任务资料"><Paperclip size={16} /></summary>
                        <div>
                          <ChatModelPicker context={context} busy={busy} ready={setChatReady}
                            onError={setChatError} configure={() => go("models")} />
                          {canEditTask && <button type="button" disabled={busy} onClick={() => setDialog("edit-task")}>补充任务资料</button>}
                        </div>
                      </details>
                        <button
                          className="ad-send"
                          aria-label="发送消息"
                          disabled={
                            busy ||
                            !prompt.trim() ||
                            workspace.paused ||
                            !chatReady
                          }
                        >
                          <Send size={16} />
                        </button>
                    </form>
                    <small className="detail-hint">Enter 发送，Shift+Enter 换行</small>
                    {chatError && (
                      <div className="production-chat-error">
                        <TriangleAlert size={16} aria-hidden="true" />
                        <div role="alert">{chatError}</div>
                        <button type="button" aria-label="关闭对话提示" onClick={() => setChatError("")}>
                          <X size={15} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            {route.page === "workbench" && (
              <Workbench
                key={session.user?.id}
                board={board}
                userName={userName}
                connected={connected}
                canCreateTask={can("task.create") && board.workspaces.some((space) => !space.paused)}
                canCreateWorkspace={can("workspace.write")}
                canChat={can("chat")}
                canReadReports={can("documents.manage")}
                openTask={(id, runId) => {
                  setRequestedRun(runId);
                  go("task", id, "@workbench");
                }}
                createTask={() => {
                  setFiles([]);
                  setDraft(undefined);
                  setDialog("task");
                }}
                createWorkspace={() => {
                  setEditingWorkspace(undefined);
                  setDialog("workspace");
                }}
                configureModels={() => go("models")}
                openTaskCenter={() => {
                  setTaskStatusFilter("active");
                  setTaskSpaceFilter([]);
                  setTaskSearch("");
                  go("home");
                }}
              />
            )}
            {route.page === "home" && <div className="task-center-frame">
            <div className="task-overview-content" ref={listElement}
              onScroll={(event) => { listScroll.current[scopeKey + history] = event.currentTarget.scrollTop; }}>
              <header className="sc-page-heading homepage-heading">
                <div>
                  <span className="ad-kicker">TASK CENTER</span>
                  <div className="center-title">
                    <h1>任务中心</h1>
                    {can("chat") && <button type="button" className="center-chat-toggle" aria-expanded={centerChat}
                      onClick={() => setCenterChat(!centerChat)}><AgentAvatar />{centerChat ? "收起对话" : "和 Breela 对话"}</button>}
                  </div>
                  <p>集中查看各工作空间的任务，按优先级推进工作。</p>
                </div>
                <button type="button" className="ad-primary homepage-heading-action" disabled={busy || !can("task.create") || !board.workspaces.some((space) => !space.paused)}
                  onClick={() => newTask()}><Plus size={17} />新建任务</button>
              </header>
              <div className="skill-center-demo task-center-query">
                {taskSearchField(taskSearch, setTaskSearch,
                  <>
                    <details className="center-spaces"
                      onBlur={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.currentTarget.open = false;
                          event.currentTarget.querySelector("summary")?.focus();
                        }
                      }}>
                      <summary><Layers size={15} />
                        <span>{!taskSpaceFilter.length ? "全部工作空间" : taskSpaceFilter.length === 1
                          ? board.workspaces.find((space) => space.id === taskSpaceFilter[0])?.name
                          : "已选 " + taskSpaceFilter.length + " 个工作空间"}</span>
                        <ChevronDown size={14} />
                      </summary>
                      <div role="group" aria-label="工作空间筛选" tabIndex={-1}>
                        <button type="button" onClick={() => setTaskSpaceFilter([])}>全部工作空间</button>
                        {board.workspaces.map((space) =>
                          <label key={space.id} onMouseDown={(event) => event.preventDefault()}>
                            <input type="checkbox" checked={taskSpaceFilter.includes(space.id)}
                              onChange={() => setTaskSpaceFilter((ids) => ids.includes(space.id)
                                ? ids.filter((id) => id !== space.id) : [...ids, space.id])} />
                            <b>{space.shortName}</b>{space.name}
                          </label>)}
                      </div>
                    </details>
                    {statusButtons(centerTasks, taskStatusFilter, setTaskStatusFilter, true)}
                  </>
                )}
              </div>
              {taskStatusFilter !== "completed" && <section className="task-overview-section" aria-labelledby="center-open-tasks">
                <div className="task-overview-toolbar">
                  <h2 id="center-open-tasks">{taskStatusFilter === "closed" ? "已关闭任务" : "待处理任务"}</h2>
                  <span>{centerVisible.length} 项</span>
                  {taskStatusFilter !== "closed" && centerStatusGroups.map(([status, items]) => (
                    <h3 className="center-count" key={status} data-state={status}>{statusLabels[status]} <span>{items.length}</span></h3>
                  ))}
                </div>
                {centerVisible.length ? rows(centerVisible) : <p className="task-overview-empty">没有符合条件的任务。</p>}
              </section>}
              {(doneTasks.length > 0 || ["active", "completed"].includes(taskStatusFilter)) && <section className="task-overview-section" aria-label="待关闭任务">
                <div className="task-overview-toolbar"><h2>待关闭任务</h2><span>{doneTasks.length} 项</span><small>确认结果无误后，请手动关闭任务。</small></div>
                {doneTasks.length ? rows(doneTasks, true) : <p className="task-overview-empty">没有待关闭的已完成任务。</p>}
              </section>}
              {["active", "pending"].includes(taskStatusFilter) && planSection("task-plans-title", selectedTasks.filter(isPlan))}
            </div>
            {centerChat && can("chat") && <div className="workbench-frame center-agent">
              <TaskCenterAgent key={session.user?.id} userName={userName} connected={connected} canChat={can("chat")}
                configureModels={() => go("models")}
                taskGreeting={`当前筛选范围内有 ${selectedTasks.filter(needsTaskAttention).length} 项未关闭，${selectedTasks.filter(needsAction).length} 项需要你处理。`} />
            </div>}
            </div>}
            {route.page === "task" && !task && <p className="task-center-empty">找不到该任务，或当前账号无法访问。</p>}
            {route.page === "analytics" && (
              <>
                <div className="ad-page-title homepage-heading">
                  <span className="ad-kicker">ANALYTICS</span>
                  <h1>分析统计</h1>
                  <p>查看任务完成情况，了解各工作空间的进展。</p>
                </div>
                <section className="task-statistics" aria-label="任务统计">
                  <div className="ad-section-label">
                    任务统计
                    <div className="ad-filters">
                      <input type="search" aria-label="搜索统计任务" placeholder="搜索任务、产品或项目"
                        value={metricQuery} onChange={(event) => setMetricQuery(event.target.value)} />
                      <select
                        aria-label="统计时间"
                        value={period}
                        onChange={(e) => setPeriod(e.target.value)}
                      >
                        <option value="all">全部时间</option>
                        <option value="7">近7天</option>
                        <option value="30">近30天</option>
                      </select>
                      <select
                        aria-label="统计工作空间"
                        value={metricWs}
                        onChange={(e) => setMetricWs(e.target.value)}
                      >
                        <option value="all">全部工作空间</option>
                        {board.workspaces.map((w) => (
                          <option value={w.id} key={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="ad-metrics">
                    <div>
                      <strong>{filtered.length}</strong>
                      <span>任务总数</span>
                    </div>
                    <div>
                      <strong>
                        {filtered.filter((t) => !needsTaskAttention(t)).length}
                      </strong>
                      <span>已关闭</span>
                    </div>
                    <div>
                      <strong>{filtered.filter(needsTaskAttention).length}</strong>
                      <span>未关闭</span>
                    </div>
                  </div>
                </section>
              </>
            )}
            {route.page === "workspaces" && (
              <>
                <div className="ad-page-title homepage-heading">
                  <span className="ad-kicker">WORKSPACES</span>
                  <h1>我的工作空间</h1>
                  <p>{board.workspaces.some((w) => !w.paused)
                    ? "双击卡片进入您的工作空间，与 Agent 一起推进任务。"
                    : "暂无已启用的工作空间，请创建或启用一个工作空间。"}</p>
                  <button
                    className="ad-primary homepage-heading-action"
                    disabled={!can("workspace.write")}
                    onClick={() => {
                      setEditingWorkspace(undefined);
                      setDialog("workspace");
                    }}
                  >
                    <Plus size={16} />
                    新建工作空间
                  </button>
                </div>
                <div className="wcd-grid">
                  {board.workspaces.map((w) => (
                    <WorkspaceCard
                      key={w.id}
                      workspace={{
                        id: w.shortName ?? w.id,
                        name: w.name,
                        description: w.description ?? w.subtitle,
                        productNames: w.products,
                        projectNames: w.projects,
                        directories: [
                          ...(w.knowledgeSources ?? []).map((source) => source.name),
                          ...(w.knowledgeDirectories ?? (w.knowledge ? [w.knowledge] : [])),
                        ],
                        enabled: !w.paused,
                        pending: tasksIn(w.id).map((t) => ({
                          related: isRelated(t),
                        })),
                      }}
                      canManage={can("workspace.write")}
                      busy={busy}
                      editLabel={`配置 ${w.name}`}
                      edit={() => {
                        if (tasksIn(w.id).length) return;
                        setEditingWorkspace(w);
                        setDialog("workspace");
                      }}
                      toggle={() => {
                        if (w.paused)
                          void mutate(() =>
                            api.saveWorkspace(
                              { paused: false, expectedRevision: w.revision },
                              w.id,
                            ),
                          );
                        else if (!tasksIn(w.id).length) {
                          setDisableError("");
                          setDisableWorkspaceId(w.id);
                        }
                      }}
                      viewKnowledge={() => setViewingKnowledge(w)}
                      open={() => go("workspace", w.id)}
                    />
                  ))}
                </div>
              </>
            )}
            {route.page === "knowledge" && can("configuration.manage") && <KnowledgeSettings />}
            {["skills", "models", "workflows"].includes(route.page) && (
              <SkillCenter embedded page={route.page} navigate={go} sessionRole={session.role} />
            )}
          </main>
          {task && <aside id="task-execution-panel" className="ad-execution task-detail-execution" aria-label="执行面板">
            <div className="detail-run-header"><div className="ad-execution-heading">
              <span>执行面板 <TaskBadge task={task} /></span>
              <button type="button" aria-label="收起执行面板" title="收起执行面板" onClick={closeExecution}><PanelRight size={15} /></button>
            </div>
            <div>{task.skill ? "技能" : "工作流"}<b>「{reference}」</b> · {task.steps.length} 步</div>
            {task.outputDirectory && <div>产物目录 {task.outputDirectory}</div>}
            </div>
            {task.configurationIssue && <div className="ad-error">{task.configurationIssue}</div>}
            {can("task.read") && <RunPanel key={task.id} task={task} requestedRun={requestedRun}
              taskPage canExecute={can("task.execute")} noticeTarget={taskNotice} changed={refresh} />}
            {!task.runId && !task.closedAt && can("task.manage") && task.allowedActions
              .filter((verb) => ["pause", "resume"].includes(verb))
              .map((verb) => <button key={verb} type="button" disabled={busy} onClick={() =>
                void mutate(() => api.action(task.id, verb, task.revision, crypto.randomUUID()))}>
                {verb === "pause" ? "暂停任务" : "恢复任务"}
              </button>)}
            {!!task.history.length && <details className="ad-history task-management-history">
              <summary>任务操作记录</summary>
              {task.history.map((record, index) => <p key={index}>{record}</p>)}
            </details>}
          </aside>}
        </div>
      </div>
      {can("task.execute") && (
        <RunNotifications
          openTask={(id, run) => {
            setRequestedRun(run);
            go("task", id, taskOrigin);
          }}
        />
      )}
      {dialog === "task" && can("task.create") && (
        <TaskForm
          board={board}
          initial={route.page === "workspace" ? workspace?.id : undefined}
          draft={draft}
          initialFiles={files}
          close={() => setDialog("")}
          saved={refresh}
          created={(id) => {
            setPrompt("");
            setFiles([]);
            openScopedTask(id);
          }}
        />
      )}
      {viewingKnowledge && (
        <WorkspaceKnowledgeDialog key={viewingKnowledge.id} id={viewingKnowledge.id}
          name={viewingKnowledge.name} savedWithWarnings={viewingKnowledge.savedWithWarnings}
          canCheck={can("workspace.write")} close={() => setViewingKnowledge(undefined)} />
      )}
      {disableWorkspaceId &&
        (() => {
          const target = board.workspaces.find(
            (w) => w.id === disableWorkspaceId,
          );
          if (!target) return null;
          const pending = tasksIn(target.id).length;
          return (
            <Dialog
              title="停用工作空间"
              className="wcd-confirm"
              close={() => {
                if (!busy) setDisableWorkspaceId("");
              }}
            >
              <div className="wcd-confirm-body">
                <div className="wcd-confirm-intro">
                  <span className="wcd-icon">
                    <Pause size={22} />
                  </span>
                  <section>
                    <h3>暂时停用 {target.shortName ?? target.id}？</h3>
                    <p>停用后保留工作空间配置和历史资料，可随时重新启用。</p>
                  </section>
                </div>
                <div>
                  <span>{target.name}</span>
                  <b>{pending} 项未关闭任务</b>
                </div>
                {pending > 0 && (
                  <p role="alert">
                    出现了未关闭任务，请先处理全部任务后再停用。
                  </p>
                )}
                {disableError && <p role="alert">{disableError}</p>}
              </div>
              <footer className="mr-footer">
                <button
                  disabled={busy}
                  onClick={() => setDisableWorkspaceId("")}
                >
                  取消
                </button>
                <button
                  className="ad-primary"
                  disabled={busy || pending > 0 || !can("workspace.write")}
                  onClick={async () => {
                    setBusy(true);
                    setDisableError("");
                    try {
                      await api.saveWorkspace(
                        { paused: true, expectedRevision: target.revision },
                        target.id,
                      );
                      await refresh();
                      setDisableWorkspaceId("");
                    } catch (e) {
                      setDisableError((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {busy ? "停用中…" : "确认停用"}
                </button>
              </footer>
            </Dialog>
          );
        })()}
      {dialog === "workspace" && can("workspace.write") && (
        <WorkspaceForm
          workspace={editingWorkspace}
          workspaces={board.workspaces}
          tasks={board.tasks}
          close={() => setDialog("")}
          onKnowledgeWarning={(id, name) => setViewingKnowledge({ id, name, savedWithWarnings: true })}
          saved={refresh}
        />
      )}
      {dialog === "task-relations" && task && <Dialog title="关联任务" close={() => setDialog("")}>
        <div className="dialog-body task-relation-chips">
          {board.tasks.filter((item) => item.id !== task.id &&
            (members.includes(item) || task.relationships?.some((link) => link.taskId === item.id)))
            .map((item) => <button type="button" key={item.id} onClick={() => { setDialog(""); openRelatedTask(item); }}>
              <span>{relationLabel(item)}</span> {item.id} · {item.title}
            </button>)}
          {!isRelated(task) && <p>暂无关联任务。</p>}
        </div>
        {canEditTask && <footer className="mr-footer"><button type="button" onClick={() => setDialog("edit-task")}>编辑关联</button></footer>}
      </Dialog>}
      {dialog === "close-task" && closingTask && !closingTask.closedAt && can("task.manage") && (
        <Dialog title="关闭任务" className="mr-dialog" close={() => { if (!busy) setDialog(""); }}>
          <form onSubmit={async (event) => {
            event.preventDefault();
            if (busy || pendingChildren(closingTask).length) return;
            const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
            const revision = closeTaskRevision.current;
            const signature = JSON.stringify([closingTask.id, revision, reason]);
            if (closeTaskRequest.current?.signature !== signature)
              closeTaskRequest.current = { signature, key: crypto.randomUUID() };
            setBusy(true);
            setCloseTaskError("");
            try {
              await api.action(closingTask.id, "close", revision, closeTaskRequest.current.key, reason, closingTask.runId);
              await refresh();
              setDialog("");
            } catch (error) {
              setCloseTaskError((error as Error).message);
            } finally {
              setBusy(false);
            }
          }}>
            <div className="mr-dialog-body">
              <p>关闭「{closingTask.title}」后无法重新执行。任务、产物和运行记录仍可查看。</p>
              {!!pendingChildren(closingTask).length && <p role="alert">请先关闭子任务：{pendingChildren(closingTask).map((child) => child.id).join("、")}。</p>}
              <label>关闭说明（选填）<input name="reason" maxLength={500} disabled={busy} /></label>
              {closeTaskError && <p role="alert">{closeTaskError}</p>}
            </div>
            <footer className="mr-footer">
              <button type="button" disabled={busy} onClick={() => setDialog("")}>取消</button>
              <button className="ad-primary" disabled={busy || !!pendingChildren(closingTask).length}>{busy ? "关闭中…" : "确认关闭"}</button>
            </footer>
          </form>
        </Dialog>
      )}
      {dialog === "edit-task" && task && canEditPriority && (
        <TaskEdit
          task={task}
          priorityOnly={!canEditTask}
          workflows={board.workflows}
          board={board}
          close={() => setDialog("")}
          saved={refresh}
        />
      )}
      {["skills", "workflows"].includes(dialog) &&
        can("configuration.manage") && (
          <ConfigurationLibrary
            initialKind={dialog as "skills" | "workflows"}
            close={() => {
              setDialog("");
              void refresh();
            }}
          />
        )}
      {dialog === "account" && (
        <Dialog title="个人账户" close={() => setDialog("")}>
          <AccountSettings session={session} changed={refresh} />
        </Dialog>
      )}
      {dialog === "documents" && can("documents.manage") && (
        <DocumentLibrary close={() => setDialog("")} />
      )}
      {dialog === "settings" && (
        <Dialog title="设置" close={() => setDialog("")}>
          <div className="ad-form">
            <button
              onClick={() => {
                setDialog("");
                go("models");
              }}
            >
              模型配置
            </button>
            <button disabled={!can("configuration.manage")} onClick={() => { setDialog(""); go("knowledge"); }}>
              知识库管理
            </button>
            <button
              disabled={!can("documents.manage")}
              onClick={() => setDialog("documents")}
            >
              产物与工作资产
            </button>
            <OutputPreferences />
          </div>
        </Dialog>
      )}
    </div>
  );
}
