const logo = "../../src/frontend/public/omnialba-logo.svg";
const spaces = {
  HIS: "医院基础信息系统",
  CIS: "临床信息系统",
};
const demoDay = "2026-12-09";
const stepNames = ["需求评审", "测试分析", "测试设计"];
const fixtures = [
  ["HIS", "门诊退费需求测试", "失败", 2, "模型请求超时，未生成新的测试用例。", demoDay, "模型调用超时"],
  ["CIS", "住院医嘱规则评审", "待确认", 0, "缺少医嘱状态流转规则，补齐资料后继续。", demoDay, "缺少必需资料"],
  ["HIS", "挂号流程回归", "已完成", 2, "已完成测试设计，等待验收。", demoDay],
  ["CIS", "护理记录回归", "执行中", 1, "正在整理边界场景。", demoDay],
  ["HIS", "医保结算接口验证", "已关闭", 2, "已验收并关闭。", "2026-12-08"],
  ["HIS", "预约改签测试设计", "已关闭", 2, "用例已交付。", "2026-12-04"],
  ["CIS", "出院记录规则测试", "已关闭", 2, "评审完成，结果已交付。", "2026-12-02"],
  ["HIS", "门诊接口日检", "待执行", 0, "等待今天 17:00 执行。", demoDay],
  ["CIS", "护理表单验收", "待确认", 2, "执行记录只说明等待资料，尚未记录缺项名称。", "2026-12-07"],
];
const tasks = fixtures.map(([space, name, status, index, detail, date, cause], position) => ({
  id: `TASK-2026-${String(21 + position).padStart(5, "0")}`, space, name, status, index, detail,
  product: space, project: "12 月版本", created: date, attempts: 1,
  finished: ["已完成", "已关闭"].includes(status) ? date : "",
  closed: status === "已关闭" ? date : "",
  schedule: position === 7 ? { label: "每个工作日 17:00", next: `${demoDay} 17:00` } : null,
  depends: position === 8 ? ["TASK-2026-00022"] : [],
  inputs: [`${name}需求说明.md`],
  steps: stepNames.map((title, step) => {
    const complete = step < index || (step === index && ["已完成", "已关闭"].includes(status));
    return {
      title, status: complete ? "已通过" : step === index ? status : "未执行",
      date: complete || (step === index && status !== "待执行") ? date : "",
      cause: step === index ? cause : "", note: step === index ? detail : "",
      output: complete ? `${name} · ${title}.md` : "",
      attempts: complete || (step === index && status !== "待执行") ? 1 : 0,
    };
  }),
}));
const previousRun = tasks[7];
const previousExample = tasks[4];
tasks.push({
  ...previousExample, id: "TASK-2026-00030", name: "门诊接口日检 · 12 月 8 日",
  inputs: ["门诊接口检查清单.md"], steps: previousExample.steps.map((step) => ({ ...step, output: `门诊接口日检 · ${step.title}.md` })),
});
previousRun.previous = tasks.at(-1).id;
const stepRecords = tasks.flatMap((task) => task.steps.flatMap((step, index) =>
  step.date ? [{ ...step, id: task.id, index }] : []));
const completions = tasks.flatMap((task) => task.finished ? [{ id: task.id, date: task.finished }] : []);
const spaceDetails = {
  HIS: { description: "管理门诊、结算和预约的测试工作。", enabled: true },
  CIS: { description: "管理住院、护理和医嘱的测试工作。", enabled: true },
};
const accountName = "Madderli";
const notificationTypes = { "失败": "执行失败", "待确认": "需要确认", "已完成": "待验收" };
const notifications = tasks.filter((task) => notificationTypes[task.status]).map((task) => ({
  id: task.id, taskId: task.id, type: notificationTypes[task.status], step: task.index,
  time: `${task.created} 10:35`, reason: task.detail, read: task.closed !== "",
}));
notifications.push({ id: "archived-message", taskId: tasks[4].id, type: "待验收", step: 2,
  time: "2026-12-08 16:10", reason: "结果已提交验收，任务随后关闭。", read: true });
const documents = [
  { id: "his-doc", space: "HIS", name: "门诊退费规则" },
  { id: "cis-doc", space: "CIS", name: "住院医嘱状态说明" },
];
const icons = {
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8m-8 3h5"/>',
  tasks: '<path d="M10 6h10m-10 6h10m-10 6h10M4 6l1 1 2-2m-3 7 1 1 2-2m-3 7 1 1 2-2"/>',
  spaces: '<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  library: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8m-8 5h8"/>',
  send: '<path d="M12 20V5m-6 6 6-6 6 6"/>',
};
const state = { view: "workbench", task: tasks[0].id, space: "", agentOpen: false,
  chat: newConversation(), taskFilter: "open", search: "", spaceFilter: "", statusFilter: "",
  productFilter: "", projectFilter: "", timeFilter: "", messageFilter: "pending", taskTab: "steps", selectedStep: null };
const sidebar = document.querySelector("#sidebar");
const page = document.querySelector("#page");
const dialog = document.querySelector("#dialog");
const toast = document.querySelector("#toast");
let toastTimer;
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const byId = (id) => tasks.find((task) => task.id === id);
const currentTask = () => byId(state.task);
const pendingTasks = () => tasks.filter((task) => task.status !== "已关闭");
const needsAction = (task) => Boolean(notificationTypes[task.status]);
const chat = () => state.chat;
const isPending = (notice) => notificationTypes[byId(notice.taskId)?.status] === notice.type;
const labelStatus = (status) => status === "已完成" ? "已完成 · 待关闭" : status;

function newConversation() {
  return {
    messages: [{ text: "我可以和你讨论问题、整理资料，或根据已引用的任务一起排查阻碍。", at: new Date() }],
    refs: [], files: [], model: "默认", text: "",
  };
}
const statusClass = (status) => ["失败", "待确认"].includes(status) ? "warn" : status === "已关闭" ? "gray" : "";
const badge = (status) => `<span class="badge ${statusClass(status)}">${escapeHtml(labelStatus(status))}</span>`;
const taskRef = (task) => `${task.space} · ${task.name}`;
const nav = (view, label, glyph, active, data = "") => `<button class="nav ${active ? "active" : ""} ${view === "space" ? "nav-sub" : ""}" data-action="${view}" ${data} ${active ? 'aria-current="page"' : ""}>${glyph ? icon(glyph) : ""}${label}</button>`;

function renderSidebar() {
  sidebar.innerHTML = `<div class="brand"><img src="${logo}" alt="OmniAlba"></div>
    <div class="nav-block"><p class="nav-label">工作台</p>
      ${nav("workbench", "我的工作台", "chat", state.view === "workbench")}
      ${nav("tasks", `任务中心 <span class="nav-count">${pendingTasks().length}</span>`, "tasks", state.view === "tasks")}
      ${nav("spaces", "我的工作空间", "spaces", state.view === "spaces")}
      ${Object.keys(spaces).filter((space) => spaceDetails[space].enabled).map((space) => nav("space", space, "", state.view === "space" && state.space === space, `data-id="${space}"`)).join("")}
    </div>
    <div class="nav-block tools"><p class="nav-label">工具</p>
      <button class="nav" disabled>${icon("library")}技能中心</button>
      <button class="nav" disabled>${icon("library")}工作流</button>
      <button class="nav" disabled>${icon("library")}分析统计</button>
    </div>
    <div class="account"><span class="avatar">M</span><div><strong>${accountName}</strong><small>测试工程师</small></div></div>`;
}

function header(english, title, description) {
  return `<div class="hero"><span class="eyebrow">${english}</span><h1>${title}</h1><p>${description}</p></div>`;
}

function taskRow(task, description = task.schedule?.label || task.steps[task.index]?.title || task.id) {
  return `<div class="row"><span class="chip">${task.space}</span><div class="row-info"><strong>${escapeHtml(task.name)}</strong><small>${escapeHtml(description)}</small></div>
    ${badge(task.status)}<button class="quiet" data-action="task" data-id="${task.id}">查看任务</button></div>`;
}

function referenceLabel(id) {
  if (id.startsWith("space:")) {
    const code = id.slice(6);
    return `${code} · ${spaces[code]}`;
  }
  const item = byId(id) ?? documents.find((entry) => entry.id === id);
  return item ? taskRef(item) : id;
}

function renderChat() {
  const session = chat();
  const context = session.refs.map((id) => `<span class="chip">${escapeHtml(referenceLabel(id))}<button type="button" data-action="remove-ref" data-id="${id}" aria-label="移除引用 ${escapeHtml(referenceLabel(id))}">×</button></span>`).join("");
  return `<section class="chat" aria-label="Agent">
    <div class="agent-heading"><h2>Agent</h2><div class="actions">
      <button class="quiet" data-action="new-chat">新对话</button><button class="quiet" data-action="close-panel" aria-label="收起 Agent">×</button>
    </div></div>
    <div class="scope">${context}<button class="quiet" data-action="refs">引用任务</button><button class="quiet" data-action="knowledge">选用知识</button></div>
    <div class="scroll" id="messages" aria-live="polite">${session.messages.map(message).join("")}</div>
    <div class="suggestions">${["这个任务为什么卡住？", "比较已引用任务的进度", "整理工作小结"].map((prompt) => `<button data-action="prompt" data-text="${prompt}">${prompt}</button>`).join("")}</div>
    <form class="composer" id="composer">
      <div class="compose-box"><div class="file-list">${session.files.map((file, index) => `<span class="chip">${escapeHtml(file)}<button type="button" data-action="remove-file" data-id="${index}" aria-label="移除附件">×</button></span>`).join("")}</div>
        <textarea name="text" aria-label="对话内容" placeholder="告诉 OmniAlba 您想完成什么…">${escapeHtml(session.text)}</textarea>
        <div class="compose-bar"><label for="model" class="muted">模型</label><select id="model">${["默认","qwen3:8b","gpt-6-luna"].map((model) => `<option ${model === session.model ? "selected" : ""}>${model}</option>`).join("")}</select>
          <input id="attachments" type="file" multiple hidden>
          <button class="quiet" type="button" data-action="attach">上传附件</button>
          <button class="quiet" type="button" data-action="draft">整理为任务</button>
          <button class="primary send" type="submit" aria-label="发送">${icon("send")}</button>
        </div>
      </div><span class="avatar" aria-label="我的账户">M</span>
    </form>
  </section>`;
}

const messageClock = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function addMessage(entry) {
  chat().messages.push({ ...entry, at: new Date() });
}

function message(entry, index) {
  const actions = entry.actions?.map(({ key, id = "", step = "", scope = "", label }) =>
    `<button data-action="${key}" data-id="${escapeHtml(id)}" data-step="${step}" data-scope="${escapeHtml(scope)}" data-message="${index}">${escapeHtml(label)}</button>`).join("") ?? "";
  const name = entry.user ? accountName : "OmniAlba";
  const bubble = `<div class="bubble"><small class="message-meta"><span>${name}</span><time datetime="${entry.at.toISOString()}">${messageClock.format(entry.at)}</time></small>${escapeHtml(entry.text)}${actions ? `<div class="actions">${actions}</div>` : ""}</div>`;
  return entry.user
    ? `<div class="message user">${bubble}<span class="avatar" aria-label="${accountName}">M</span></div>`
    : `<div class="message"><span class="avatar assistant"><img src="${logo}" alt=""></span>${bubble}</div>`;
}

const periods = {
  day: { label: "今天", start: demoDay },
  week: { label: "本周", start: "2026-12-07" },
  month: { label: "本月", start: "2026-12-01" },
};

function tabs(options, value, action, label) {
  return `<div class="tabs" aria-label="${label}">${options.map(([key, title]) => `<button data-action="${action}" data-id="${key}" aria-pressed="${key === value}">${title}</button>`).join("")}</div>`;
}

function summaryData(space, period) {
  const { start } = periods[period];
  const inPeriod = (date) => Boolean(date && date >= start && date <= demoDay);
  const pool = tasks.filter((task) => !space || task.space === space);
  const ids = new Set(pool.map((task) => task.id));
  const records = stepRecords.filter((step) => ids.has(step.id) && inPeriod(step.date));
  const finishedIds = new Set(completions.filter((event) => inPeriod(event.date)).map((event) => event.id));
  return {
    metrics: [
      ["created", "新建任务", pool.filter((task) => inPeriod(task.created))],
      ["finished", "完成执行", pool.filter((task) => finishedIds.has(task.id))],
      ["closed", "已关闭", pool.filter((task) => inPeriod(task.closed))],
      ["pending", "当前待处理", pool.filter(needsAction)],
    ],
    strong: records.filter((record) => record.title === "需求评审" && record.status === "已通过" && record.attempts === 1),
    weak: records.filter((record) => record.cause === "缺少必需资料" || record.status === "待确认"),
    timedOut: records.filter((record) => record.cause === "模型调用超时"),
    outputs: records.filter((record) => record.output && byId(record.id).steps[record.index].output === record.output)
      .sort((first, second) => second.date.localeCompare(first.date))
      .filter((record, index, all) => all.findIndex((other) => other.id === record.id && other.index === record.index) === index),
  };
}

function summaryEntry(space) {
  return `<section class="section"><div class="bar section-heading"><div><h2>${space ? "工作空间小结" : "工作小结"}</h2>
    <p class="muted">按日、周或月回顾任务进展、产出和改进机会。</p></div>
    <button data-action="summary-guide" data-id="${space}">生成小结</button></div></section>`;
}

function summaryGuide(space) {
  return {
    text: `要整理${space ? spaces[space] : "全部工作空间"}的哪个周期？我会汇总完成情况、主要产出、做得稳定的环节和需要改进的地方。`,
    actions: Object.entries(periods).map(([key, period]) => ({ key: "summary-period", id: key, scope: space, label: period.label })),
  };
}

function summaryReply(space, period) {
  const { metrics, strong, weak, timedOut, outputs } = summaryData(space, period);
  const known = weak.filter((record) => record.cause === "缺少必需资料");
  const unknown = weak.filter((record) => !record.cause);
  const causes = [
    known.length ? `${known.length} 条记录明确指出缺少必需资料。建议在启动预览提前核对。` : "",
    timedOut.length ? "超时记录表明调用未完成。建议先做连接测试，具体原因待排查。" : "",
    unknown.length ? `${unknown.length} 条等待记录的原因待核实。` : "",
  ].filter(Boolean);
  return {
    text: [
      `${space ? spaces[space] : "全部工作空间"} · ${periods[period].label}小结（示例 ${periods[period].start} 至 ${demoDay}）`,
      `完成情况｜${metrics.map(([, label, items]) => `${label} ${items.length} 项`).join("，")}。`,
      `主要产出｜${outputs.slice(0, 3).map((output) => output.output).join("、") || "暂无"}。`,
      `表现稳定｜${strong.length ? `需求评审一次通过 ${strong.length} 次。` : "本期暂无足够记录。"}${strong.length && period === "day" ? "单日样本仅用于回顾。" : ""}`,
      `薄弱环节｜资料等待或确认 ${weak.length} 条，模型超时 ${timedOut.length} 次。`,
      `原因与建议｜${causes.join("") || "本期暂无可归因的问题。"}`,
    ].join("\n\n"),
    actions: [...weak, ...timedOut, ...strong].slice(0, 4).map((record) => ({
      key: "trace-step", id: record.id, step: record.index, label: `查看依据 · ${byId(record.id).name} / ${record.title}`,
    })),
  };
}

const workbench = { space: "", period: "day", expanded: new Set(), summary: null };

function workbenchTaskCard(task, kind) {
  const step = task.steps[task.index];
  const passed = task.steps.filter((item) => item.status === "已通过").length;
  const percent = Math.round(passed / task.steps.length * 100);
  const action = (name, label, style = "") => `<button class="${style}" data-action="${name}" data-id="${task.id}">${label}</button>`;
  const detail = action("task", "查看详情");
  const buttons = kind === "running" ? action("pause", "暂停") + detail
    : task.status === "失败" ? action("rerun", "重跑本步", "primary") + action("close-task", "放弃", "wb-danger")
    : task.status === "已完成" ? action("close-task", "验收关闭", "primary") + detail
    : step.cause === "缺少必需资料" ? action("register", "补充资料", "primary") + detail
    : action("approve", "确认继续", "primary") + detail;
  return `<article class="wb-task-card ${kind === "attention" ? "wb-attention" : ""} ${task.status === "失败" ? "wb-failed" : ""}">
    <div class="wb-task-main"><div class="wb-task-title"><strong>${escapeHtml(task.name)}</strong>${badge(task.status)}</div>
      <p class="wb-meta">${escapeHtml(task.resource || "标准需求测试")} · ${kind === "running" ? `已完成 ${passed}/${task.steps.length} 步 · ` : ""}第 ${task.index + 1} 步 ${escapeHtml(step.title)} · ${escapeHtml(spaces[task.space])}</p>
      ${kind === "running" ? `<progress max="100" value="${percent}" aria-label="执行进度"></progress>` : ""}</div>
    <div class="actions wb-task-actions">${buttons}</div></article>`;
}

function workbenchTodo(task) {
  const expanded = workbench.expanded.has(task.id);
  return `<article class="wb-task-card wb-todo">
    <div class="wb-todo-line">
      <button class="wb-todo-head" data-action="wb-expand" data-id="${task.id}" aria-expanded="${expanded}">
        <span><strong>${escapeHtml(task.name)}</strong><small>${escapeHtml(task.schedule?.label || task.resource || "标准需求测试")} · 共 ${task.steps.length} 步</small></span>
        ${badge(task.status)}<span class="wb-chevron" aria-hidden="true">⌄</span>
      </button>
      ${task.status === "已暂停" ? `<button class="primary" data-action="resume" data-id="${task.id}">继续</button>` : ""}
    </div>
    ${expanded ? `<div class="wb-step-chain">${task.steps.map((step, index) => `<button data-action="trace-step" data-id="${task.id}" data-step="${index}" class="${step.status === "已通过" ? "wb-step-done" : ""}">${index + 1} · ${escapeHtml(step.title)}</button>`).join('<span aria-hidden="true">›</span>')}</div>` : ""}</article>`;
}

function workbenchSummary(items) {
  const stats = ["待执行", "执行中", "待确认", "已暂停", "已完成"].map((status) => [
    status, items.filter((task) => task.status === status).length,
  ]);
  const generated = workbench.summary?.space === workbench.space && workbench.summary.period === workbench.period;
  const finished = summaryData(workbench.space, workbench.period).metrics.find(([key]) => key === "finished")[2].length;
  const text = generated ? workbench.summary.text : `${periods[workbench.period].label}完成执行 ${finished} 项任务，目前有 ${stats[2][1]} 项待确认、${stats[3][1]} 项已暂停。`;
  return `<section class="wb-block wb-summary" aria-label="工作小结">
    <div class="wb-summary-head"><h2>工作小结</h2>
      <div class="wb-segment" role="group" aria-label="小结周期">
      ${["day", "week"].map((key) => `<button data-action="wb-period" data-id="${key}" aria-pressed="${key === workbench.period}">${periods[key].label}</button>`).join("")}</div>
      <div class="actions"><button data-action="wb-summary">生成小结</button><button data-action="wb-copy">复制</button></div>
    </div>
    <div class="wb-summary-numbers" aria-label="当前任务状态">${stats.map(([label, value]) => `<div class="${label === "待确认" ? "wb-warn" : ""}"><strong>${value}</strong><span>${label}</span></div>`).join("")}</div>
    <div class="wb-note-row">${workbenchAvatar()}<div><p id="wb-summary-text">${escapeHtml(text)}</p><small>以上由 OmniAlba 编写</small></div></div>
  </section>`;
}

function workbenchAvatar() {
  return `<span class="avatar assistant"><img src="${logo}" alt=""></span>`;
}

function renderWorkbench() {
  const items = tasks.filter((task) => !workbench.space || task.space === workbench.space);
  const attention = items.filter(needsAction);
  const running = items.filter((task) => task.status === "执行中");
  const todo = items.filter((task) => ["待执行", "已暂停"].includes(task.status));
  const now = new Date();
  const displayDate = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "full" }).format(now);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "numeric", hourCycle: "h23" }).format(now));
  const greeting = hour < 7 ? "凌晨好" : hour < 12 ? "早上好" : hour < 14 ? "中午好" : hour < 18 ? "下午好" : "晚上好";
  const blockTitle = (title, count, urgent = false) => `<div class="wb-block-head"><h2>${title}</h2><span class="badge ${urgent ? "warn" : ""}">${count}</span></div>`;
  const picker = `<label class="wb-scope"><select data-wb-space aria-label="工作空间筛选"><option value="">全部工作区</option>
      ${Object.entries(spaces).map(([key, name]) => `<option value="${key}" ${workbench.space === key ? "selected" : ""}>${key} ${escapeHtml(name)}</option>`).join("")}</select></label>`;
  return `<div class="wb-title-row">${header("WORKBENCH", "我的工作台", "查看进展、处理待办，或从一个新任务开始。")}</div>
    <div class="wb-zone-head"><h2>今日关注</h2><button class="quiet" id="wb-chat-toggle" data-action="wb-chat" aria-expanded="${state.agentOpen}">${icon("chat")} 和 OmniAlba 对话</button></div>
    <section class="wb-greeting"><h2>${greeting}</h2><p class="wb-meta">${displayDate}</p>
      <div class="wb-note-row">${workbenchAvatar()}<p class="wb-greeting-bubble">${attention.length ? `${greeting}，今天还有 ${attention.length} 项任务需要你的协助。` : "太棒了，当前没有需要你处理的任务！"}</p></div></section>
    <div class="wb-quick"><button data-action="new-space">＋ 创建工作空间</button><button class="primary" data-action="new-task">＋ 新建任务</button>${picker}</div>
    <section class="wb-block" aria-label="需要我处理">${blockTitle("需要我处理", attention.length, true)}
      <div class="wb-list">${attention.map((task) => workbenchTaskCard(task, "attention")).join("") || '<p class="wb-empty">当前没有需要你处理的任务。</p>'}</div></section>
    <section class="wb-block" aria-label="正在进行">${blockTitle("正在进行", running.length)}
      <div class="wb-list">${running.map((task) => workbenchTaskCard(task, "running")).join("") || '<p class="wb-empty">当前没有正在执行的任务。</p>'}</div></section>
    <section class="wb-block" aria-label="今日待办">${blockTitle("今日待办", todo.length)}
      ${Object.entries(spaces).map(([key, name]) => {
        const group = todo.filter((task) => task.space === key);
        if (!group.length) return "";
        return `<div class="wb-group"><div class="wb-group-head"><span class="workspace-mark ${key.toLowerCase()}">${key}</span><strong>${escapeHtml(name)}</strong><small>${group.length} 个任务</small></div>
          <div class="wb-list">${group.map(workbenchTodo).join("")}</div></div>`;
      }).join("") || '<p class="wb-empty">今天没有待办任务。</p>'}
      <button class="quiet wb-view-all" data-action="wb-view-all">查看全部任务 →</button></section>
    ${workbenchSummary(items)}`;
}

function selectFilter(field, label, options, value) {
  return `<select data-filter="${field}" aria-label="${label}">${[["", label], ...options].map(([key, title]) => `<option value="${escapeHtml(key)}" ${key === value ? "selected" : ""}>${escapeHtml(title)}</option>`).join("")}</select>`;
}

function renderTasks() {
  const filtered = tasks.filter((task) => {
    const matchesView = state.taskFilter === "closed" ? task.status === "已关闭" : state.taskFilter === "pending" ? needsAction(task) : task.status !== "已关闭";
    const query = state.search.trim().toLowerCase();
    const date = state.taskFilter === "closed" ? task.closed : task.created;
    return matchesView && (!state.spaceFilter || task.space === state.spaceFilter) &&
      (!state.statusFilter || state.statusFilter === task.status) &&
      (!state.productFilter || state.productFilter === task.product) &&
      (!state.projectFilter || state.projectFilter === task.project) &&
      (!state.timeFilter || date >= periods[state.timeFilter].start) &&
      (!query || `${task.id} ${task.name}`.toLowerCase().includes(query));
  });
  return header("MY TASKS", "任务中心", "集中处理跨工作空间的任务，也可以查找已关闭记录。") +
    `<div><button class="primary" data-action="new-task">＋ 创建任务</button></div>
    ${tabs([["pending", "待我处理"], ["open", "全部未关闭"], ["closed", "已关闭"]], state.taskFilter, "task-filter", "任务范围")}
    <div class="filters"><input aria-label="搜索任务名称或编号" placeholder="搜索任务名称或编号…" data-filter="search" value="${escapeHtml(state.search)}">
      ${selectFilter("spaceFilter", "全部工作空间", Object.entries(spaces), state.spaceFilter)}
      ${selectFilter("statusFilter", "全部状态", (state.taskFilter === "closed" ? ["已关闭"] : ["待执行","执行中","待确认","已暂停","失败","已完成"]).map((status) => [status, labelStatus(status)]), state.statusFilter)}
      ${selectFilter("productFilter", "全部产品", [...new Set(tasks.map((task) => task.product).filter(Boolean))].map((item) => [item, item]), state.productFilter)}
      ${selectFilter("projectFilter", "全部项目", [...new Set(tasks.map((task) => task.project).filter(Boolean))].map((item) => [item, item]), state.projectFilter)}
      ${selectFilter("timeFilter", state.taskFilter === "closed" ? "关闭时间" : "创建时间", Object.entries(periods).map(([key, period]) => [key, period.label]), state.timeFilter)}
    </div><section class="section" id="task-list">${filtered.map((item) => `${taskRow(item, `${item.id} · ${item.schedule?.label || item.steps[item.index]?.title || "单次任务"}`)}
    ${item.schedule ? `<details class="task-relation"><summary>查看周期执行</summary><p>最近执行 · 2026-12-08 17:00 · 已关闭</p><button class="quiet" data-action="task" data-id="${item.previous}">查看历史执行</button><p>下次执行 · ${item.schedule.next}</p></details>` : ""}
    ${item.depends?.length ? `<details class="task-relation"><summary>查看前置任务</summary>${item.depends.map((id) => taskRow(byId(id))).join("")}</details>` : ""}`).join("") || '<p class="muted">没有符合当前条件的任务。</p>'}</section>`;
}

function renderSpaces() {
  return header("WORKSPACES", "我的工作空间", "管理工作空间、默认设置与知识来源。") +
    `<div><button class="primary" data-action="new-space">＋ 创建工作空间</button></div>
    <div class="cards">${Object.entries(spaces).map(([key, name]) => {
      const { enabled, description } = spaceDetails[key];
      const count = pendingTasks().filter((task) => task.space === key).length;
      return `<article class="card"><div class="task-head"><span class="workspace-mark ${key.toLowerCase()}">${key}</span><div><small>${key}</small><h2>${escapeHtml(name)}</h2></div><span class="badge">${enabled ? "已启用" : "已停用"}</span></div>
        <p class="muted">${escapeHtml(description || "暂无描述")}</p><p>${count} 项未关闭任务</p>
        ${count ? '<small>有未关闭任务，暂不能编辑或停用。</small>' : ""}
        <div class="actions"><button data-action="space" data-id="${key}" ${enabled ? "" : "disabled"}>打开</button><button data-action="edit-space" data-id="${key}" ${count ? "disabled" : ""}>编辑</button><button data-action="space-knowledge" data-id="${key}">查看知识</button>
        <button data-action="toggle-space" data-id="${key}" ${count ? "disabled" : ""}>${enabled ? "停用" : "启用"}</button></div></article>`;
    }).join("")}</div>`;
}

function renderSpace() {
  const code = state.space;
  const items = pendingTasks().filter((item) => item.space === code);
  return `<div class="task-head"><span class="workspace-mark ${code.toLowerCase()}">${code}</span><h1 class="task-title">${escapeHtml(spaces[code])}</h1></div>
    <div class="workbench-actions"><button class="primary" data-action="new-task">＋ 创建任务</button>
    <button data-action="space-history">查看已关闭任务</button><button data-action="space-knowledge" data-id="${code}">查看知识来源</button></div>
    <section class="section"><div class="bar section-heading"><h2>未关闭任务</h2><small>${items.filter(needsAction).length} 项待我处理</small></div>${items.map((item) => taskRow(item)).join("") || '<p class="muted">暂无未关闭任务。</p>'}</section>${summaryEntry(code)}`;
}

function renderTask(task) {
  const choices = {
    "待执行": [["start", "启动"]],
    "执行中": [["finish-step", "模拟步骤完成"], ["pause", "请求暂停"]],
    "待确认": [["register", "补充资料"], ["approve", "确认继续"]],
    "已暂停": [["resume", "继续执行"], ["rerun", "从指定步骤重跑"]],
    "失败": [["register", "补充资料"], ["rerun", "从指定步骤重跑"]],
    "已完成": [["rerun", "从指定步骤重跑"]],
  };
  const available = choices[task.status] ?? [];
  const close = !["已关闭", "执行中"].includes(task.status) ? [["close-task", "关闭任务"]] : [];
  const outputs = task.steps.filter((step) => step.output);
  const archived = task.archived ?? [];
  const section = state.taskTab === "steps"
    ? `<ol class="timeline">${task.steps.map((step, index) => `<li class="${state.selectedStep === index ? "highlight" : ""}"><div class="bar"><strong>步骤 ${index + 1} · ${step.title}</strong>${badge(step.status)}</div><p>${escapeHtml(step.note || "等待执行记录。")}</p>${step.output ? `<button class="quiet link" data-action="artifact" data-id="${task.id}" data-step="${index}">${escapeHtml(step.output)}</button>` : ""}</li>`).join("")}</ol>`
    : state.taskTab === "inputs" ? `<ul>${task.inputs.map((input) => `<li>${escapeHtml(input)}</li>`).join("") || "<li>暂无任务资料。</li>"}</ul>`
    : state.taskTab === "outputs" ? `<div class="artifact-list">${outputs.map((step) => `<button class="quiet link" data-action="artifact" data-id="${task.id}" data-step="${task.steps.indexOf(step)}">${escapeHtml(step.output)}</button>`).join("") || '<p class="muted">暂无当前产出。</p>'}</div>
      ${archived.length ? `<h3>已保留的旧结果</h3><div class="artifact-list">${archived.map((step, index) => `<button class="quiet link" data-action="artifact" data-id="${task.id}" data-archive="${index}">${escapeHtml(step.output)}</button>`).join("")}</div>` : ""}`
    : `<ul>${[...stepRecords.filter((step) => step.id === task.id).map((step) => `${step.date} · ${step.title} · ${labelStatus(step.status)}${step.note ? ` · ${step.note}` : ""}`), ...(task.log ?? [])].map((line) => `<li>${escapeHtml(line)}</li>`).join("") || "<li>暂无运行记录。</li>"}</ul>`;
  return `<div><small>${task.space} · ${task.id}</small><div class="task-head"><h1 class="task-title">${escapeHtml(task.name)}</h1>${badge(task.status)}</div></div>
    <section class="section"><h2>执行概览</h2><p>${escapeHtml(task.detail)}</p><small>${escapeHtml(task.resource || "标准需求测试")} · ${escapeHtml(task.schedule?.label || task.scheduleLabel || "手动启动")} · ${task.attempts} 次执行尝试</small>
    ${task.depends?.length ? `<p>前置任务：${task.depends.map((id) => `<button class="quiet" data-action="task" data-id="${id}">${escapeHtml(byId(id).name)}</button>`).join("")}</p>` : ""}
    <div class="actions detail-actions">
    ${[...available, ...close].map(([key, label]) => `<button data-action="${key}" data-id="${task.id}">${label}</button>`).join("")}</div></section>
    ${tabs([["steps","执行步骤"],["inputs","任务资料"],["outputs","产出物"],["logs","运行记录"]], state.taskTab, "task-tab", "任务详情")}
    <section class="section">${section}</section>`;
}

function renderInbox() {
  const items = notifications.filter((notice) => state.messageFilter === "pending" ? isPending(notice) : state.messageFilter === "unread" ? !notice.read : true);
  return '<div><button class="quiet" data-action="settings">← 返回设置</button></div>' +
    header("MESSAGES", "消息中心", "查看本机消息并跳转到需要处理的任务步骤。") +
    tabs([["pending","待处理"],["unread","未读"],["all","全部"]], state.messageFilter, "message-filter", "消息范围") +
    `<section class="section">${items.map((notice) => {
      const task = byId(notice.taskId);
      return `<article class="row message-row"><div class="row-info"><div class="actions"><strong>${escapeHtml(task.name)}</strong>${badge(notice.type)}${notice.read ? "" : '<span class="badge">未读</span>'}</div>
        <small>${task.space} · 步骤 ${notice.step + 1} · ${notice.time}</small><p>${escapeHtml(notice.reason)}</p></div>
        <div class="actions"><button data-action="open-notice" data-id="${notice.id}">查看步骤</button>
        ${notice.read ? "" : `<button class="quiet" data-action="read" data-id="${notice.id}">标为已读</button>`}</div></article>`;
    }).join("") || '<p class="muted">此处暂无消息。</p>'}</section>`;
}

function renderSettings() {
  const unread = notifications.filter((notice) => !notice.read).length;
  return header("SETTINGS", "设置", "管理本机消息与应用设置。") +
    `<section class="section"><div class="row">
      <div class="row-info"><h2>消息中心</h2><p class="muted">查看任务提醒、执行结果和需要处理的事项。</p></div>
      ${unread ? `<span class="badge">${unread} 条未读</span>` : ""}
      <button data-action="inbox">打开消息中心</button>
    </div></section>`;
}

const workbenchAgentResize = new ResizeObserver(alignWorkbenchAgent);

function alignWorkbenchAgent() {
  const layout = page.querySelector(".has-agent");
  const bubble = layout?.querySelector(".wb-greeting-bubble");
  if (!bubble) return;
  const focusColumn = layout.querySelector(".page");
  const top = bubble.getBoundingClientRect().top - focusColumn.getBoundingClientRect().top + focusColumn.scrollTop;
  layout.style.setProperty("--wb-agent-offset", `${top}px`);
}

function render() {
  const shell = page.closest(".shell");
  const previousPage = page.querySelector(".page");
  const scrollTop = state.view === "workbench" && shell.dataset.view === "workbench" ? previousPage?.scrollTop ?? 0 : 0;
  workbenchAgentResize.disconnect();
  renderSidebar();
  shell.dataset.view = state.view;
  const task = currentTask();
  const titles = { workbench: "我的工作台", tasks: "任务中心", spaces: "我的工作空间", space: spaces[state.space], task: task.name, settings: "设置", inbox: "设置 / 消息中心" };
  document.querySelector("#breadcrumb").textContent = titles[state.view];
  document.querySelector("#agent-toggle").setAttribute("aria-expanded", String(state.agentOpen));
  const renderView = { workbench: renderWorkbench, tasks: renderTasks, spaces: renderSpaces, space: renderSpace, task: () => renderTask(task), inbox: renderInbox, settings: renderSettings };
  page.innerHTML = `<div class="work-layout ${state.agentOpen ? "has-agent" : ""}"><div class="page">${renderView[state.view]()}</div>${state.agentOpen ? `<aside class="agent-rail" aria-label="Agent 对话">${renderChat()}</aside>` : ""}</div>`;
  if (state.view === "workbench") {
    const focusColumn = page.querySelector(".page");
    focusColumn.scrollTop = scrollTop;
    if (state.agentOpen) {
      alignWorkbenchAgent();
      workbenchAgentResize.observe(focusColumn);
      workbenchAgentResize.observe(page.querySelector(".wb-greeting"));
    }
  }
  const messages = document.querySelector("#messages");
  if (messages) messages.scrollTop = messages.scrollHeight;
}
function showDialog(title, content, submitLabel = "确定", onSubmit) {
  dialog.innerHTML = `<form method="dialog"><header><h2 id="dialog-title">${title}</h2><button type="button" data-action="close" aria-label="关闭">×</button></header>
    <div class="dialog-content">${content}</div>
    <footer><button type="button" data-action="close">${onSubmit ? "取消" : "关闭"}</button>${onSubmit ? `<button type="submit" class="primary">${submitLabel}</button>` : ""}</footer></form>`;
  dialog.setAttribute("aria-labelledby", "dialog-title");
  dialog.querySelector("form").onsubmit = (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    dialog.close();
    onSubmit?.(data);
    render();
  };
  dialog.showModal();
}

function saveRefs(isKnowledge) {
  const items = isKnowledge ? documents : tasks;
  const session = chat();
  showDialog(isKnowledge ? "选用知识" : "引用任务",
    `<p class="muted" style="margin-bottom:10px">${isKnowledge ? "选择本次对话可使用的资料。" : "可选择不同工作空间的任务，供当前对话分析。"}</p>
    <div class="choices">${items.map((item) => `<label class="choice"><input type="checkbox" name="reference" value="${item.id}" ${session.refs.includes(item.id) ? "checked" : ""}>${escapeHtml(taskRef(item))}</label>`).join("")}</div>`,
    "应用", (data) => {
      session.refs = session.refs.filter((id) => !items.some((item) => item.id === id)).concat(data.getAll("reference"));
    });
}

function draftForm(fromChat = false) {
  const session = chat();
  const source = fromChat ? session.text.trim() || session.messages.findLast((entry) => entry.user)?.text || "" : "";
  const weekly = /每周/.test(source);
  const daily = /每日|每天/.test(source);
  const time = source.match(/\d{1,2}[:：]\d{2}/)?.[0] ?? "";
  showDialog("任务草稿", `<div class="fields">
    <label>任务名称<input name="name" required value="${escapeHtml(source.slice(0, 34))}"></label>
    <label>工作空间<select name="space">${Object.entries(spaces).filter(([id]) => spaceDetails[id].enabled).map(([id, name]) => `<option value="${id}" ${id === state.space && state.view === "space" ? "selected" : ""}>${id} · ${escapeHtml(name)}</option>`).join("")}</select></label>
    <label>启动方式<select name="schedule"><option>手动启动</option><option>一次性预约</option><option ${weekly ? "selected" : ""}>每周</option><option ${daily ? "selected" : ""}>每天</option></select></label>
    <label>运行时间<input name="time" value="${escapeHtml(time)}" placeholder="预约或周期任务填写，例如 17:00"></label>
    <label>执行内容<select name="resource" required><option value="">选择技能或工作流</option><option>技能 · 需求评审</option><option>工作流 · 标准需求测试</option></select></label>
    <label>产品<input name="product"></label><label>项目<input name="project"></label>
    <label>任务目标<textarea name="goal" required>${escapeHtml(source)}</textarea></label></div>`, "确认创建", (data) => {
      const id = `TASK-2026-${String(21 + tasks.length).padStart(5, "0")}`;
      const scheduleLabel = [data.get("schedule"), data.get("time")].filter(Boolean).join(" ");
      const resource = data.get("resource");
      const steps = (resource.startsWith("技能") ? stepNames.slice(0, 1) : stepNames).map((title) => ({ title, status: "未执行", attempts: 0 }));
      tasks.push({ id, space: data.get("space"), name: data.get("name").trim(), status: "待执行", index: 0,
        scheduleLabel, schedule: data.get("time") && data.get("schedule") !== "手动启动" ? { label: scheduleLabel, next: `${demoDay} ${data.get("time")}` } : null, resource,
        product: data.get("product").trim(), project: data.get("project").trim(), created: demoDay, attempts: 0,
        detail: data.get("goal"), steps, inputs: fromChat ? [...session.files] : [] });
      go("task", id);
      announce("已在 Demo 中创建任务");
    });
}

function respond(text, session) {
  if (/每周|每天|每日|创建.+任务|整理.+任务草稿/.test(text)) {
    return { text: "可以把这段安排整理为任务草稿。请核对目标、执行内容和启动方式。", actions: [{ key: "draft", label: "查看任务草稿" }] };
  }
  if (/小结|工作总结|工作回顾/.test(text)) {
    const scope = Object.keys(spaces).find((code) => text.toUpperCase().includes(code) || text.includes(spaces[code]));
    const context = session.refs.findLast((id) => id.startsWith("space:"))?.slice(6);
    const space = /全部|整体/.test(text) ? "" : scope ?? (state.view === "space" ? state.space : context ?? "");
    const period = /今日|今天|按日|按天/.test(text) ? "day" : /本周|这周|按周/.test(text) ? "week" : /本月|这个月|按月/.test(text) ? "month" : "";
    return period ? summaryReply(space, period) : summaryGuide(space);
  }
  const selected = tasks.filter((task) => session.refs.includes(task.id));
  if (selected.length && /任务|卡住|进度|步骤|失败|结果/.test(text)) {
    const actions = selected.length === 1 ? selected.flatMap((task) =>
      task.status === "失败" ? [{ key: "rerun", label: "查看重跑选项", id: task.id }] :
      task.status === "待确认" ? [{ key: "register", label: "登记补充资料", id: task.id }] : []) : [];
    return { text: selected.map((task) => `${taskRef(task)}（${labelStatus(task.status)}）
${task.detail}`).join("\n\n"), actions };
  }
  if (/比较|进度|为什么卡住/.test(text)) {
    return { text: "请选择要分析的任务。我会根据引用范围整理进度和阻碍。", actions: [{ key: "refs", label: "引用任务" }] };
  }
  const selectedDocs = session.refs.filter((id) => !byId(id));
  if (selectedDocs.length || session.files.length) {
    return { text: `当前讨论已引用 ${[...selectedDocs.map(referenceLabel), ...session.files].join("、")}。可以继续说明你希望分析的重点。` };
  }
  return { text: "可以把资料添加到对话里，也可以告诉我希望得到什么结果，例如列出待核实问题或整理一份工作计划。" };
}

function send(text) {
  const session = chat();
  const request = text.trim();
  if (!request && !session.files.length) return;
  addMessage({ user: true, text: [request, ...session.files.map((file) => `附件：${file}`)].filter(Boolean).join("\n") });
  addMessage(respond(request, session));
  session.text = "";
  render();
  page.querySelector("textarea")?.focus({ preventScroll: true });
}

function go(view, id, step = null) {
  if (dialog.open) dialog.close();
  state.view = view;
  if (view === "space") state.space = id;
  if (view === "task") {
    state.task = id;
    state.taskTab = "steps";
    state.selectedStep = step;
  }
  render();
  window.scrollTo(0, 0);
}

function openAgent(reference, focus = true) {
  if (dialog.open) dialog.close();
  if (reference && !chat().refs.includes(reference)) chat().refs.push(reference);
  state.agentOpen = true;
  render();
  const input = page.querySelector(".agent-rail textarea");
  if (focus && state.view !== "workbench" && matchMedia("(max-width: 860px)").matches) input.closest(".agent-rail").scrollIntoView({ block: "start" });
  if (focus) input.focus({ preventScroll: true });
}

function createSpace(id) {
  const editing = Boolean(id);
  showDialog(editing ? "编辑工作空间" : "创建工作空间", `<div class="fields">
    <label>工作空间简称<input name="code" required maxlength="4" pattern="(?=.*[A-Z])[A-Z0-9]{1,4}" value="${id ?? ""}" ${editing ? "readonly" : ""}></label>
    <label>工作空间名称<input name="name" required maxlength="40" value="${escapeHtml(spaces[id] ?? "")}"></label>
    <label>描述<textarea name="description">${escapeHtml(spaceDetails[id]?.description ?? "")}</textarea></label>
  </div>`, "保存工作空间", (data) => {
    const code = data.get("code");
    const name = data.get("name").trim();
    if ((!editing && Object.hasOwn(spaces, code)) || !name) {
      announce(!name ? "请填写工作空间名称" : "工作空间简称已存在");
      return;
    }
    spaces[code] = name;
    spaceDetails[code] = { enabled: spaceDetails[code]?.enabled ?? true, description: data.get("description").trim() };
    if (!editing) go("space", code);
    announce("工作空间已保存");
  });
}

function showTaskList(filter = "open", space = "") {
  Object.assign(state, { taskFilter: filter, spaceFilter: space, search: "", statusFilter: "", productFilter: "", projectFilter: "", timeFilter: "" });
  go("tasks");
}

function recordChange(task, status, detail) {
  task.status = status;
  task.detail = detail;
  const step = task.steps[task.index];
  if (step && !["已关闭", "已完成"].includes(status)) {
    Object.assign(step, { status, note: detail, date: demoDay });
  }
  task.log ??= [];
  task.log.push(`${demoDay} · ${labelStatus(status)} · ${detail}`);
  if (status === "已关闭") task.closed = demoDay;
}

function announce(text) {
  toast.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ""; }, 3000);
}

const actions = {
  workbench: () => go("workbench"),
  "wb-chat": () => openAgent(workbench.space ? `space:${workbench.space}` : ""),
  "wb-expand": (button) => {
    const { id } = button.dataset;
    const wasOpen = workbench.expanded.delete(id);
    if (!wasOpen) workbench.expanded.add(id);
    render();
    page.querySelector(`[data-action="wb-expand"][data-id="${id}"]`).focus({ preventScroll: true });
  },
  "wb-view-all": () => showTaskList("open", workbench.space),
  "wb-period": (button) => { workbench.period = button.dataset.id; render(); },
  "wb-summary": () => {
    const { space, period } = workbench;
    const reply = summaryReply(space, period);
    workbench.summary = { space, period, text: reply.text };
    addMessage({ user: true, text: `整理${space ? spaces[space] : "全部工作空间"}${periods[period].label}的工作小结。` });
    addMessage(reply);
    openAgent(space ? `space:${space}` : "", false);
  },
  "wb-copy": async () => {
    try {
      await navigator.clipboard.writeText(page.querySelector("#wb-summary-text").textContent);
      announce("已复制小结");
    } catch {
      announce("无法访问剪贴板，可以选中小结文字手动复制");
    }
  },
  general: () => openAgent(state.view === "task" ? state.task : state.view === "space" ? `space:${state.space}` : null),
  "new-chat": () => { state.chat = newConversation(); render(); },
  "new-task": () => draftForm(),
  "new-space": () => createSpace(),
  "edit-space": (button) => createSpace(button.dataset.id),
  "close-panel": () => {
    state.agentOpen = false;
    render();
    if (state.view === "workbench") page.querySelector("#wb-chat-toggle")?.focus({ preventScroll: true });
  },
  "toggle-space": (button) => {
    const id = button.dataset.id;
    if (pendingTasks().some((task) => task.space === id)) return;
    const newState = !spaceDetails[id].enabled;
    showDialog(newState ? "启用工作空间" : "停用工作空间", `<p>${escapeHtml(spaces[id])}</p>`,
      "确认", () => { spaceDetails[id].enabled = newState; });
  },
  "space-knowledge": (button) => {
    const id = button.dataset.id;
    const items = documents.filter((entry) => entry.space === id);
    showDialog(`${escapeHtml(spaces[id])} · 知识来源`, items.map((item) => `<p>${escapeHtml(item.name)}</p>`).join("") || "<p>暂无知识来源。</p>");
  },
  tasks: () => showTaskList(),
  "work-pending": () => showTaskList("pending"),
  "space-history": () => showTaskList("closed", state.space),
  spaces: () => go("spaces"),
  space: (button) => go("space", button.dataset.id),
  task: (button) => go("task", button.dataset.id),
  "trace-step": (button) => go("task", button.dataset.id, Number(button.dataset.step)),
  "task-tab": (button) => { state.taskTab = button.dataset.id; render(); },
  "task-filter": (button) => { state.taskFilter = button.dataset.id; state.statusFilter = ""; render(); },
  "message-filter": (button) => { state.messageFilter = button.dataset.id; render(); },
  close: () => dialog.close(),
  refs: () => saveRefs(false),
  knowledge: () => saveRefs(true),
  "remove-ref": (button) => {
    chat().refs = chat().refs.filter((id) => id !== button.dataset.id);
    render();
  },
  "remove-file": (button) => {
    chat().files.splice(Number(button.dataset.id), 1);
    render();
  },
  attach: () => page.querySelector("#attachments").click(),
  prompt: (button) => send(button.dataset.text),
  draft: () => draftForm(true),
  settings: () => go("settings"),
  inbox: () => go("inbox"),
  read: (button) => { notifications.find((notice) => notice.id === button.dataset.id).read = true; render(); },
  "open-notice": (button) => {
    const notice = notifications.find((item) => item.id === button.dataset.id);
    notice.read = true;
    go("task", notice.taskId, notice.step);
  },
  "summary-guide": (button) => {
    const space = button.dataset.id;
    addMessage(summaryGuide(space));
    openAgent(space ? `space:${space}` : "");
  },
  "summary-period": (button) => {
    const { id: period, scope: space, message: index } = button.dataset;
    delete chat().messages[Number(index)].actions;
    addMessage({ user: true, text: `整理${space ? spaces[space] : "全部工作空间"}${periods[period].label}的工作小结。` });
    addMessage(summaryReply(space, period));
    render();
  },
  artifact: (button) => {
    const task = byId(button.dataset.id);
    const step = button.dataset.archive === undefined ? task.steps[Number(button.dataset.step)] : task.archived[Number(button.dataset.archive)];
    const content = `# ${step.output}\n\n任务：${task.name}\n步骤：${step.title}\n记录：本次步骤已通过。\n来源：${task.inputs.join("、") || "任务说明"}\n`;
    showDialog(escapeHtml(step.output), `<pre class="artifact-preview">${escapeHtml(content)}</pre>
      <a download="${escapeHtml(step.output)}" href="data:text/plain;charset=utf-8,${encodeURIComponent(content).replace(/'/g, "%27")}">下载 Markdown</a>`);
  },
  start: (button) => {
    const task = byId(button.dataset.id);
    if (task.depends?.some((id) => !byId(id)?.finished)) { announce("前置任务尚未完成"); return; }
    task.attempts += 1;
    task.steps[task.index].attempts += 1;
    recordChange(task, "执行中", "本次执行已启动。");
    render();
  },
  "finish-step": (button) => {
    const task = byId(button.dataset.id);
    if (task.status !== "执行中") return;
    const step = task.steps[task.index];
    Object.assign(step, { status: "已通过", output: `${task.name} · ${step.title}.md`, note: "示例步骤已完成。", date: demoDay });
    stepRecords.push({ ...step, id: task.id, index: task.index });
    if (task.index === task.steps.length - 1) {
      task.finished = demoDay;
      completions.push({ id: task.id, date: demoDay });
      recordChange(task, "已完成", "全部步骤完成，等待验收。");
      notifications.push({ id: `${task.id}-complete-${task.attempts}`, taskId: task.id, type: "待验收", step: task.index, time: `${demoDay} 16:30`, reason: task.detail, read: false });
    } else {
      task.index += 1;
      task.steps[task.index].attempts += 1;
      recordChange(task, "执行中", "已进入下一步骤。");
    }
    render();
  },
  pause: (button) => {
    const task = byId(button.dataset.id);
    showDialog("请求暂停", "<p>当前步骤到达安全点后，暂停后续调度。</p>", "确认请求", () => recordChange(task, "已暂停", "已在安全点暂停。"));
  },
  resume: (button) => { recordChange(byId(button.dataset.id), "执行中", "已恢复当前执行。"); render(); },
  approve: (button) => {
    const task = byId(button.dataset.id);
    if (task.steps[task.index].cause === "缺少必需资料") { announce("缺少必需资料，请先登记补充资料"); return; }
    showDialog("确认继续", `<p>${escapeHtml(task.detail)}</p>`, "确认继续", () => recordChange(task, "待执行", "已确认处理方式，等待继续执行。"));
  },
  "close-task": (button) => {
    const task = byId(button.dataset.id);
    showDialog("关闭任务", `<p>${escapeHtml(task.name)}关闭后可查看历史记录。</p><div class="fields"><label>关闭原因<textarea name="reason" required></textarea></label></div>`, "确认关闭",
      (data) => recordChange(task, "已关闭", `关闭原因：${data.get("reason")}`));
  },
  rerun: (button) => {
    const task = byId(button.dataset.id);
    if (!task || !["失败", "已完成", "已暂停"].includes(task.status)) return;
    showDialog("确认重跑", `<p>${escapeHtml(task.name)}</p><div class="fields">
    <label>起始步骤<select name="step">${task.steps.slice(0, task.index + 1).map((step, index) => `<option value="${index}" ${index === task.index ? "selected" : ""}>步骤 ${index + 1} · ${step.title}</option>`).join("")}</select></label>
    <p class="muted">保留起始步骤之前的结果，起始步骤及后续将重新执行。</p>
    <label class="choice"><span><input type="checkbox" name="keep" checked> 保留上次结果</span></label></div>`, "确认重跑", (data) => {
      task.index = Number(data.get("step"));
      task.finished = "";
      for (const step of task.steps.slice(task.index)) {
        step.status = "未执行";
        step.note = "";
        if (step.output && data.has("keep")) {
          task.archived ??= [];
          const suffix = `_v${task.archived.length + 1}_${demoDay.replaceAll("-", "")}-1630`;
          task.archived.push({ ...step, output: step.output.replace(/\.md$/, `${suffix}.md`) });
        }
        step.output = "";
        step.date = "";
        step.cause = "";
      }
      recordChange(task, "待执行", data.has("keep") ? "重跑已提交，保留上次结果。" : "重跑已提交，替换本次范围的旧结果。");
    });
  },
  register: (button) => {
    const task = byId(button.dataset.id);
    if (!task || task.status === "已关闭") return;
    const session = chat();
    showDialog("登记任务资料", `<p>${escapeHtml(task.name)}</p><div class="fields"><label>补充说明<textarea name="note" ${session.files.length ? "" : "required"}>${escapeHtml(session.text)}</textarea></label>
      ${session.files.map((file) => `<span class="chip">${escapeHtml(file)}</span>`).join("")}</div>`, "确认登记", (data) => {
      task.inputs.push(...[...session.files, data.get("note").trim()].filter(Boolean));
      const step = task.steps[task.index];
      if (step?.cause === "缺少必需资料") {
        step.cause = "";
        task.detail = "已收到补充资料，等待确认继续。";
      }
      session.text = "";
      session.files = [];
      announce("已登记任务资料");
    });
  },
};

document.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  actions[button.dataset.action]?.(button);
});
page.addEventListener("input", (event) => {
  if (event.target.dataset.filter === "search") {
    state.search = event.target.value;
    const result = document.createRange().createContextualFragment(renderTasks());
    document.querySelector("#task-list").replaceWith(result.querySelector("#task-list"));
  }
  if (event.target.name === "text") chat().text = event.target.value;
});
page.addEventListener("change", (event) => {
  if (event.target.hasAttribute("data-wb-space")) {
    workbench.space = event.target.value;
    render();
    page.querySelector("[data-wb-space]").focus({ preventScroll: true });
    return;
  }
  const filter = event.target.dataset.filter;
  if (filter && filter !== "search") {
    state[filter] = event.target.value;
    render();
  }
  if (event.target.id === "model") chat().model = event.target.value;
  if (event.target.id === "attachments") {
    chat().files = [...new Set([...chat().files, ...Array.from(event.target.files, (file) => file.name)])];
    render();
  }
});
page.addEventListener("submit", (event) => {
  if (event.target.id !== "composer") return;
  event.preventDefault();
  send(chat().text);
});
render();
