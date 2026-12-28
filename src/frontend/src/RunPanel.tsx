import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { request } from "./api";
import { TaskExecutionSteps } from "./TaskExecutionSteps";
import type { Task } from "./model";

export const runLabels: Record<string, string> = {
  prepared: "待执行",
  queued: "执行中",
  running: "执行中",
  waiting_review: "待确认 · 步骤结果",
  waiting_authorization: "待确认 · 执行授权",
  waiting_input: "待确认 · 补充执行结果",
  paused: "已暂停",
  completed: "已完成",
  failed: "失败",
  rejected: "已拒绝",
  stopped: "本次运行已中止",
  uncertain: "待确认 · 请核实运行结果",
};
type Run = {
  id: string;
  status: string;
  task: string;
  created: string;
  error: string;
  control?: string;
};
export type RunEvent = { id: number; status: string; message: string; at: string; step?: string };
export type RunDetail = Run & {
  index: number;
  steps: {
    id: string;
    skill: string;
    name?: string;
    review_mode: string;
    analysis_strategy?: string;
  }[];
  subjectHash: string;
  reviewSubject: unknown;
  outputDirectory: string;
  models: Record<string, string>;
  decisions: unknown[];
  events: RunEvent[];
  snapshot: { task: Task };
  warnings?: string[];
  outputRoutes?: Record<string, Record<string, { deliverable: boolean; filename: string; root?: string }>>;
  artifacts: Record<
    string,
    Record<string, { id: string; revision: number; sha256: string }>
  >;
};
const terminal = ["completed", "failed", "rejected", "stopped"];

export function RunPanel({
  task,
  requestedRun,
  changed,
  taskPage = false,
  canExecute = true,
  noticeTarget,
}: {
  task: Task;
  requestedRun?: string;
  changed: () => Promise<void>;
  taskPage?: boolean;
  canExecute?: boolean;
  noticeTarget?: HTMLDivElement | null;
}) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState(requestedRun || "");
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const commandKey = useRef<{ signature: string; key: string } | null>(null);
  const [round, setRound] = useState("");
  useEffect(() => {
    if (requestedRun) setSelected(requestedRun);
  }, [requestedRun]);
  useEffect(() => {
    let active = true;
    let flight = false;
    const load = async () => {
      if (flight) return;
      flight = true;
      try {
        const list = await request<Run[]>(
          `/tasks/${encodeURIComponent(task.id)}/runs`,
        );
        const id = list.some((r) => r.id === selected) ? selected : list[0]?.id;
        const next = id
          ? await request<RunDetail>(`/runs/${encodeURIComponent(id)}`)
          : null;
        if (active) {
          setRuns(list);
          setDetail(next);
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        flight = false;
      }
    };
    void load();
    const timer = setInterval(() => void load(), 1500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [task.id, selected]);
  async function send(path: string, body: object) {
    if (!canExecute || task.closedAt) return;
    const signature = JSON.stringify([path, body]);
    if (commandKey.current?.signature !== signature)
      commandKey.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      const result = await request<{ id?: string }>(path, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "Idempotency-Key": commandKey.current!.key },
      });
      commandKey.current = null;
      if (result.id) setSelected(result.id);
      if (detail && !result.id)
        setDetail(await request<RunDetail>(`/runs/${detail.id}`));
      await changed();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const live = runs.some((r) => !terminal.includes(r.status));
  const latest = detail && detail.id === runs[0]?.id ? detail : null;
  const reviewStatus = latest && ["waiting_review", "waiting_authorization", "waiting_input"].includes(latest.status);
  const action = canExecute && !task.closedAt && reviewStatus;
  const event = latest?.events.slice().reverse().find((item) => item.status === latest.status);
  const outcome = latest && ["completed", "failed"].includes(latest.status) ? latest.status : "";
  const canReview = detail && canExecute && !task.closedAt &&
    ["waiting_review", "waiting_authorization", "waiting_input"].includes(detail.status);
  return (
    <section className="panel run-panel">
      {taskPage && noticeTarget && latest && (reviewStatus || outcome) && createPortal(
        <section className={`task-run-event ${outcome || "review"}`} aria-label="执行提示">
          <header><strong>{outcome === "failed" ? "⚠ 执行失败" : runLabels[latest.status]}</strong>
            {event?.at && <time dateTime={event.at}>{new Date(event.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>}
          </header>
          {latest.steps[latest.index] && <small>步骤 {latest.index + 1} · {latest.steps[latest.index].name || task.steps[latest.index]?.name || latest.steps[latest.index].skill}</small>}
          {(latest.error || event?.message) && <p>{latest.error || event?.message}</p>}
          {action && error && <p role="alert" className="notice error">{error}</p>}
          {action && (latest.status === "waiting_input" ? (
            <div className="task-notice-actions">
              <label>执行轮次 <input aria-label="已完成的执行轮次" value={round} onChange={(e) => setRound(e.target.value)} type="number" min="1" /></label>
              <button type="button" disabled={busy || !round} onClick={() => void send(
                `/runs/${latest.id}/commands`, { action: "supply_execution", round: Number(round) },
              )}>关联执行结果</button>
            </div>
          ) : (
            <>
              {latest.reviewSubject != null && <details>
                <summary>查看确认内容</summary>
                <pre className="run-subject">{JSON.stringify(latest.reviewSubject, null, 2)}</pre>
              </details>}
              <div className="task-notice-actions">
                <button type="button" className="ad-primary" disabled={busy} onClick={() => void send(
                  `/runs/${latest.id}/commands`, { action: "approved", subjectHash: latest.subjectHash },
                )}>{latest.status === "waiting_authorization" ? "授权并继续" : "确认通过并继续"}</button>
                <button type="button" disabled={busy} onClick={() => void send(
                  `/runs/${latest.id}/commands`, { action: "rejected", subjectHash: latest.subjectHash },
                )}>拒绝本次运行</button>
              </div>
            </>
          ))}
        </section>, noticeTarget,
      )}
      {!taskPage && <>
        <h2>后台运行</h2>
        <p>关闭页面或退出登录不会停止后台任务。暂停在安全执行点生效。</p>
      </>}
      {task.blockedBy?.length ? <p>请先完成前置任务 {task.blockedBy.join("、")}。</p> : null}
      {((canExecute && !task.closedAt && (!taskPage || (!live && task.status !== "completed"))) ||
        !taskPage || runs.length > 1) && <div className="run-actions">
        {canExecute && !task.closedAt && (!taskPage || (!live && task.status !== "completed")) && <button
          className="primary"
          disabled={
            busy ||
            live ||
            !!task.closedAt ||
            task.status === "paused" ||
            task.status === "completed" ||
            !!task.configurationIssue ||
            !!task.blockedBy?.length
          }
          onClick={() =>
            void send(`/tasks/${task.id}/runs`, {
              expectedRevision: task.revision,
            })
          }
        >
          准备新运行
        </button>}
        {(!taskPage || runs.length > 1) && <label>
          运行历史
          <select
            value={detail?.id || ""}
            onChange={(e) => {
              setDetail(null);
              setSelected(e.target.value);
            }}
          >
            <option value="" disabled>
              暂无运行
            </option>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {new Date(r.created).toLocaleString()} · {runLabels[r.status]} ·{" "}
                {r.id.slice(0, 8)}
              </option>
            ))}
          </select>
        </label>}
      </div>}
      {error && !(taskPage && noticeTarget && action) && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {taskPage && !detail && <TaskExecutionSteps task={task} detail={null} runLabels={runLabels} />}
      {detail && (
        <>
          <p>
            {detail.id !== runs[0]?.id && <strong>历史运行 · </strong>}
            <strong>{runLabels[detail.status]}</strong>
            {detail.control &&
              " · " + (detail.control === "pause" ? "暂停中" : "停止中")}{" "}
            · 已处理 {detail.index}／{detail.steps.length} 步
            {!taskPage && <> · 运行编号 {detail.id}</>}
          </p>
          {detail.error && (!taskPage || !latest) && <p role="alert">{detail.error}</p>}
          {!taskPage && <ol>
            {detail.steps.map((step, i) => (
              <li key={step.id}>
                {step.name || step.skill} ·{" "}
                {i < detail.index
                  ? "已确认"
                  : i === detail.index
                    ? runLabels[detail.status]
                    : "尚未执行"}
              </li>
            ))}
          </ol>}
          {canExecute && !task.closedAt && detail.status === "prepared" && (
            <div className="review-callout">
              <h3>启动前检查</h3>
              {taskPage ? (
                <p>任务启动前由系统检查资料、模型和产出目录。请核对下方步骤后开始。</p>
              ) : (
                <>
                  <p>输出目录：{detail.outputDirectory}</p>
                  <p>模型：{JSON.stringify(detail.models)}</p>
                  <p>请核对步骤、输入和下方运行快照；本次配置已冻结。</p>
                </>
              )}
              {!!detail.warnings?.length && <details>
                <summary>查看资料提示</summary>
                {detail.warnings.map((text) => <p key={text}>{text}</p>)}
              </details>}
              <button
                disabled={busy || !!task.blockedBy?.length}
                onClick={() =>
                  void send(`/runs/${detail.id}/commands`, { action: "start" })
                }
              >
                确认并开始运行
              </button>
            </div>
          )}
          {taskPage && <>
            {!!detail.steps.length && <progress className="task-run-progress" aria-label="执行进度"
              max={detail.steps.length} value={detail.status === "completed" ? detail.steps.length : detail.index} />}
            {detail.outputDirectory && detail.outputDirectory !== task.outputDirectory && <p className="task-run-directory">产物目录 <span>{detail.outputDirectory}</span></p>}
            <TaskExecutionSteps task={task} detail={detail} runLabels={runLabels} />
          </>}
          {canExecute && !task.closedAt && <div className="run-actions">
            {["queued", "running"].includes(detail.status) && (
              <button
                disabled={busy || !!detail.control}
                onClick={() =>
                  void send(`/runs/${detail.id}/commands`, { action: "pause" })
                }
              >
                暂停运行
              </button>
            )}
            {detail.status === "paused" && (
              <button
                disabled={busy}
                onClick={() =>
                  void send(`/runs/${detail.id}/commands`, { action: "resume" })
                }
              >
                恢复运行
              </button>
            )}
            {detail.status === "uncertain" && (
              <button disabled={busy} onClick={() => {
                if (window.confirm("请核实外部操作是否已完成。结束本次运行后可重新执行，已发生的操作不会撤销。"))
                  void send("/runs/" + detail.id + "/commands", { action: "stop" });
              }}>已核实，结束本次运行</button>
            )}
          </div>}
          {!taskPage && canReview && ["waiting_review", "waiting_authorization"].includes(detail.status) && (
            <div className="review-callout" id={taskPage ? "task-run-action" : undefined} tabIndex={-1}>
              <h3>{runLabels[detail.status]}</h3>
              {detail.reviewSubject != null && (
                <pre className="run-subject">
                  {JSON.stringify(detail.reviewSubject, null, 2)}
                </pre>
              )}
              {detail.status === "waiting_authorization" && (
                <p>
                  授权执行当前步骤：{detail.steps[detail.index]?.name ?? detail.steps[detail.index]?.skill}
                  。请先核对下方运行快照。
                </p>
              )}
              {["approved", "rejected"].map((action) => (
                <button
                  key={action}
                  disabled={busy}
                  onClick={() =>
                    void send(`/runs/${detail.id}/commands`, {
                      action,
                      subjectHash: detail.subjectHash,
                    })
                  }
                >
                  {action === "approved" ? "确认通过并继续" : "拒绝本次运行"}
                </button>
              ))}
            </div>
          )}
          {!taskPage && canReview && detail.status === "waiting_input" && (
            <label id={taskPage ? "task-run-action" : undefined} tabIndex={-1}>
              已完成的执行轮次
              <input
                value={round}
                onChange={(e) => setRound(e.target.value)}
                type="number"
                min="1"
              />
              <button
                disabled={busy || !round}
                onClick={() =>
                  void send(`/runs/${detail.id}/commands`, {
                    action: "supply_execution",
                    round: Number(round),
                  })
                }
              >
                关联执行结果
              </button>
            </label>
          )}
          {!taskPage && (() => {
            const outputs = Object.entries(detail.artifacts).flatMap(([step, items]) =>
              Object.entries(items).map(([name, ref]) => ({ step, name, ref, route: detail.outputRoutes?.[step]?.[name] })),
            );
            const renderLinks = (items: typeof outputs) => items.map(({ step, name, ref, route }) => (
              <a key={ref.id} href={`/api/v1/documents/${ref.id}/content?revision=${ref.revision}&sha256=${ref.sha256}`}>
                下载 {step}／{route?.filename ?? name}
              </a>
            ));
            const delivered = outputs.filter((item) => item.route?.deliverable);
            const process = outputs.filter((item) => !item.route?.deliverable);
            return (
              <>
                {delivered.length > 0 && <section>
                  <h4>交付物</h4>
                  <div className="run-actions">{renderLinks(delivered)}</div>
                </section>}
                {process.length > 0 && <section>
                  <h4>{detail.outputRoutes && Object.keys(detail.outputRoutes).length ? "过程产出" : "运行产出"}</h4>
                  <div className="run-actions">{renderLinks(process)}</div>
                </section>}
              </>
            );
          })()}
          {taskPage ? <details className="task-execution-log">
            <summary>执行记录 <small>{detail.events.length}</small></summary>
            {detail.events.length ? <ol>{[...detail.events].reverse().map((item) => (
              <li key={item.id}>
                <time dateTime={item.at}>{new Date(item.at).toLocaleString()}</time>
                <p>{item.message || runLabels[item.status] || item.status}</p>
              </li>
            ))}</ol> : <p>暂无执行记录。</p>}
          </details> : <details>
            <summary>运行记录</summary>
            <p>运行编号 {detail.id}</p>
            <p>输出目录：{detail.outputDirectory}</p>
            <pre className="run-subject">
              {JSON.stringify(
                {
                  task: detail.snapshot?.task,
                  models: detail.models,
                  artifacts: detail.artifacts,
                  decisions: detail.decisions,
                  events: detail.events,
                },
                null,
                2,
              )}
            </pre>
          </details>}
        </>
      )}
    </section>
  );
}

type Notice = {
  id: number;
  run: string;
  task: string;
  status: string;
  message: string;
  at: string;
  title: string;
  workspace: string;
  step: string;
};
export function RunNotifications({
  openTask,
}: {
  openTask: (task: string, run: string) => void;
}) {
  const [items, setItems] = useState<Notice[]>([]);
  const [hidden, setHidden] = useState<number[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let flight = false;
    async function load() {
      if (flight) return;
      flight = true;
      try {
        const values = await request<Notice[]>("/notifications");
        if (active) setItems(values);
      } catch {
        /* Existing alerts remain visible while the connection is unavailable. */
      } finally {
        flight = false;
      }
    }
    void load();
    const timer = setInterval(() => void load(), 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const completedIds = items.map((item) => item.id).join(",");
  useEffect(() => {
    if (!completedIds) return;
    const timer = setTimeout(
      () =>
        setHidden((old) => [
          ...new Set([...old, ...completedIds.split(",").map(Number)]),
        ]),
      4500,
    );
    return () => clearTimeout(timer);
  }, [completedIds]);
  if (!items.length && !error) return null;
  return (
    <aside className="run-notices" aria-label="任务状态通知">
      <button className="secondary" onClick={() => setExpanded(!expanded)}>
        任务通知（{items.length}）
      </button>
      {expanded && (
        <button
          disabled={!items.length}
          onClick={async () => {
            setError("");
            const results = await Promise.allSettled(
              items.map(async (item) => {
                await request(`/notifications/${item.id}/read`, {
                  method: "POST",
                });
                return item.id;
              }),
            );
            const cleared = results.flatMap((r) =>
              r.status === "fulfilled" ? [r.value] : [],
            );
            setItems((old) => old.filter((i) => !cleared.includes(i.id)));
            setHidden((old) => [...new Set([...old, ...cleared])]);
            if (results.some((r) => r.status === "rejected"))
              setError("部分通知清空失败，请重试。");
          }}
        >
          清空通知
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <div aria-live="polite">
        {(expanded
          ? items
          : items.filter((i) => !hidden.includes(i.id)).slice(0, 3)
        ).map((item) => (
          <section className="panel" key={item.id}>
            <strong>{runLabels[item.status]}</strong>
            <p>
              {item.workspace} · {item.title}
            </p>
            <small>
              {item.task} · {item.step}
            </small>
            <p>{item.message}</p>
            <small>{new Date(item.at).toLocaleString()}</small>
            <div>
              <button onClick={() => openTask(item.task, item.run)}>
                查看任务
              </button>
              <button onClick={() => setHidden([...hidden, item.id])}>
                收起提示
              </button>
              <button
                onClick={async () => {
                  try {
                    await request(`/notifications/${item.id}/read`, {
                      method: "POST",
                    });
                    setHidden((old) => [...old, item.id]);
                    setItems((old) => old.filter((i) => i.id !== item.id));
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                标为已读
              </button>
            </div>
          </section>
        ))}
      </div>
    </aside>
  );
}
