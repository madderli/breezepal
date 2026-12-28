const kinds = ["全部", "独立任务", "关联任务", "预约任务", "周期任务"];
const screen = document.querySelector("#screen");
const dialog = document.querySelector("#dialog");
const safe = (text = "") => String(text).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const avatar = '<img class="avatar" alt="" src="../../src/frontend/public/breezepal-agent-morning.png">';
let task = tasks[0];
let filter = "全部";
let statusFilter = "";
let workspaceFilter = "";
let query = "";
let pane = "chat";
let panelOpen = true;
let chatWidth = 62;
let focusedStep = null;

function badge(state) {
  return `<span class="badge ${state}">${taskStates[state]}</span>`;
}
function flowName(item) {
  return item.skill || flows[item.flow].name;
}
function stepsOf(item) {
  return item.skill ? [item.skill] : flows[item.flow].steps;
}
function openDialog(title, html) {
  document.querySelector("#dialog-title").textContent = title;
  document.querySelector("#dialog-content").innerHTML = html;
  if (!dialog.open) dialog.showModal();
}
function now() {
  return new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit" }).format(new Date());
}
function matches(item) {
  const text = [item.id, item.title, item.products, item.projects, flowName(item)].join(" ").toLowerCase();
  const kind = item.trigger.startsWith("周期") ? "周期任务" : item.trigger.startsWith("一次性预约") ? "预约任务" : item.kind;
  return (!workspaceFilter || item.id.startsWith(workspaceFilter + "-")) &&
    (filter === "全部" || filter === kind || filter === item.kind) &&
    (!statusFilter || item.status === statusFilter) && text.includes(query.trim().toLowerCase());
}
function renderNavigation() {
  const workspace = task ? task.id.split("-")[0] : workspaceFilter;
  const centerLink = document.querySelector(".sidebar [data-center]");
  centerLink.classList.toggle("active", !workspace);
  document.querySelector("#workspace-nav").innerHTML = Object.entries(spaces).map(([id, name]) =>
    `<button type="button" data-workspace="${id}" class="${workspace === id ? "active" : ""}">
      <b>${id}</b><span>${safe(name)}</span><small>${tasks.filter((item) => item.id.startsWith(id + "-")).length}</small>
    </button>`
  ).join("");
}
function taskRoles(item) {
  const children = childrenOf(item);
  const labels = [];
  if (children.length) labels.push(`主任务 · ${children.length} 个子任务，${unfinishedChildren(item).length} 个未关闭`);
  if (item.parentId) labels.push("子任务");
  return labels.length ? labels.join(" ｜ ") : item.kind;
}

function allocateTaskId(workspace) {
  let number = tasks.length;
  while (tasks.some((item) => item.id === workspace + "-ZZ" + String(number).padStart(3, "0"))) number++;
  return workspace + "-ZZ" + String(number).padStart(3, "0");
}

function taskRelationships(item, linked = false, includeParallel = true) {
  const relationships = new Map();
  if (item.parentId) relationships.set(item.parentId, { role: "主任务" });
  for (const child of childrenOf(item)) relationships.set(child.id, { role: "子任务" });
  for (const [direction, id] of item.relations || []) {
    if (!includeParallel && direction === "并行") continue;
    relationships.set(id, { ...relationships.get(id), direction });
  }
  if (!relationships.size) return "";
  return `<span class="task-relationship-list" aria-label="关联关系">
    ${[...relationships].map(([id, { role, direction }]) => {
      const relation = direction ? `<span class="relationship-direction">${direction}</span>` : "";
      const text = `${role ? role + " " : ""}<b>${id}</b>${relation}`;
      const related = tasks.find((candidate) => candidate.id === id);
      return linked
        ? `<button type="button" data-open="${id}" title="${safe(related?.title ?? id)}">${text}</button>`
        : `<span>${text}</span>`;
    }).join("")}
  </span>`;
}
function renderCatalog() {
  const list = tasks.filter(matches);
  document.querySelector("#task-list").innerHTML = list.length ? list.map((item) => `
    <button type="button" class="catalog-row" data-open="${item.id}">
      <span><small>${item.id} · ${taskRoles(item)}</small><strong>${safe(item.title)}</strong>
        <small>${item.skill ? "技能" : "工作流"} · ${safe(flowName(item))}　｜　${safe(item.trigger)}</small>
        ${taskRelationships(item)}</span>${badge(item.status)}
    </button>`).join("") : "<p class='empty'>没有匹配的任务。</p>";
}
function renderCenter() {
  task = null;
  document.querySelector("#breadcrumb").textContent = workspaceFilter ? spaces[workspaceFilter] : "";
  screen.innerHTML = `<section class="catalog">
    <h1>任务中心</h1>
    <div class="filters">
      <input id="catalog-search" aria-label="搜索任务" placeholder="搜索任务名称、编号或执行配置" value="${safe(query)}">
      <select id="catalog-space" aria-label="工作空间"><option value="">全部工作空间</option>
        ${Object.entries(spaces).map(([id, name]) => `<option value="${id}" ${id === workspaceFilter ? "selected" : ""}>${id} · ${name}</option>`).join("")}
      </select>
    </div>
    <div class="filter-actions">${kinds.map((kind) => `<button type="button" data-filter="${kind}" aria-pressed="${filter === kind}">${kind}</button>`).join("")}</div>
    <div class="filter-actions" aria-label="任务状态">
      ${[["", "全部状态"], ...Object.entries(taskStates)].map(([status, label]) =>
        `<button type="button" data-status="${status}" aria-pressed="${status === statusFilter}">${label} <small>${tasks.filter((item) => !status || item.status === status).length}</small></button>`).join("")}
    </div>
    <div id="task-list" class="catalog-list"></div>
  </section>`;
  renderNavigation();
  renderCatalog();
}
function timelineEntry(item) {
  if (item.role === "user") return `<div class="user-message"><div>
    <header>你 <time>${item.at}</time></header><p>${safe(item.body)}</p>
  </div></div>`;
  if (item.role === "agent") return `<div class="agent-message">${avatar}<div>
    <header>Breela <time>${item.at}</time></header><p>${safe(item.body)}</p>
  </div></div>`;
}
function renderNotice(item) {
  if (!item && !["review", "failed", "completed"].includes(task.status)) return "";
  const position = currentStep(task);
  const outputs = task.steps[position].outputs;
  const review = task.status === "review";
  const failed = task.status === "failed";
  const materials = review && task.reviewKind === "materials";
  const title = materials ? "补充必要资料" : review ? "确认本步结果" : failed ? "执行遇到问题" : "本次执行已完成";
  const body = item?.body || task.steps[position].note || "执行结果已保存到任务目录。";
  const actions = materials ? '<button type="button" class="primary" data-run="supply">补充原型并继续</button>'
    : review ? '<button type="button" data-run="rerun">调整后重跑</button><button type="button" class="primary" data-run="approve">确认通过</button>'
    : failed ? '<button type="button" class="primary" data-run="rerun">重新执行</button>' : "";
  const file = outputs.findIndex((output) => output.delivered);
  return `<section class="event ${review ? "needs-action" : failed ? "has-error" : "has-result"}" aria-label="${title}">
    <div class="event-copy">
      <div class="event-title"><strong>${title}</strong>${item ? `<time>${item.at}</time>` : ""}</div>
      ${review || failed ? `<small>步骤 ${position + 1} · ${safe(stepsOf(task)[position])}</small>` : ""}
      <p>${safe(body)}</p>
    </div>
    <div class="notice-actions">
      ${!materials && !failed && outputs.length ? `<button type="button" data-preview="${position}:${Math.max(file, 0)}">${review ? "查看本步产物" : "查看结果"}</button>` : ""}
      ${actions}
    </div>
  </section>`;
}
function conversationNotice(item) {
  if (item.status === "review") return item.timeline.findLast((entry) => entry.action === "review" && entry.step === currentStep(item));
  if (item.status === "failed") return item.timeline.findLast((entry) => entry.visibility === "attention" && entry.step === currentStep(item));
  if (item.status === "completed" || (item.status === "closed" && item.outcome === "completed")) {
    return item.timeline.findLast((entry) => entry.visibility === "result" && Number.isInteger(entry.step));
  }
  return undefined;
}
function artifactRow(item, stepIndex, index) {
  return `<li><div><strong>${safe(item.name)}</strong>
    ${item.delivered ? `<small>交付物${item.directory ? " · " + safe(item.directory) : ""}</small>` : ""}</div>
    <button type="button" data-preview="${stepIndex}:${index}">预览</button><button type="button" data-download="${stepIndex}:${index}">下载</button></li>`;
}
function execution() {
  const waiting = task.status === "pending" && !canStart(task);
  const index = currentStep(task);
  const actions = task.status === "running"
      ? (task.pauseRequested ? [["safe", "模拟到达安全点"]] : [["pause", "请求暂停"], ["finish", "模拟步骤完成"], ["review", "模拟待确认"], ["materials", "模拟缺资料"], ["fail", "模拟失败"]])
    : task.status === "paused" ? [["resume", "恢复运行"], ["rerun", "重新执行"]]
    : task.status === "completed" ? [["rerun", "重新执行"]] : [];
  const completed = task.steps.filter((item) => item.state === "completed").length;
  return `<aside class="execution" id="task-execution" aria-label="执行面板">
    <div class="execution-heading">
      <header>执行面板</header>
      <button type="button" data-panel="close" aria-label="收起执行面板" title="收起执行面板">›</button>
    </div>
    <h2><button class="plain flow-title" type="button" data-reference>${safe(flowName(task))}</button></h2>
    <div class="execution-meta"><span>${task.skill ? "技能" : "工作流"} · ${safe(task.trigger)}</span><span>${completed} / ${task.steps.length} 步</span></div>
    <progress aria-label="执行进度" max="${task.steps.length}" value="${completed}"></progress>
    ${waiting ? `<div class="callout">${predecessorReady(task) ? "等待后置任务到达安全点。" : "等待前置任务完成。"}</div>` : ""}
    ${task.nextRun && task.status === "pending" ? `<div class="callout">${safe(task.nextRun)}</div>` : ""}
    ${task.pauseRequested ? "<div class='callout'>暂停请求已提交，正在等待安全点。</div>" : ""}
    ${task.status === "pending" && !waiting && !task.autoRerun ? `<div class="execution-prepare">
      <button type="button" class="primary" data-run="start">${task.nextRun ? "模拟计划触发" : "开始执行"}</button></div>` : ""}
    <ol class="steps">${stepsOf(task).map((name, position) => {
      const item = task.steps[position];
      const stepActions = position === index ? actions : [];
      const note = ["review", "failed"].includes(item.state) ? "" : item.note;
      const hasDetails = note || item.outputs.length || stepActions.length;
      const open = position === focusedStep || ["running", "review", "failed"].includes(item.state) || (position === index && ["paused", "completed"].includes(task.status));
      const summary = `<span class="step-number ${item.state}">${item.state === "completed" ? "✓" : position + 1}</span>
        <strong><small>步骤 ${position + 1}</small>${safe(name)}</strong>
        <span class="step-status ${item.state}">${stepStates[item.state]}</span>`;
      return hasDetails ? `<li><details id="step-${position}" ${open ? "open" : ""}>
        <summary class="step-line">${summary}</summary>
        ${note ? `<p>${safe(note)}</p>` : ""}
        ${item.outputs.length ? `<ul>${item.outputs.map((output, fileIndex) => artifactRow(output, position, fileIndex)).join("")}</ul>` : ""}
        ${stepActions.length ? `<div class="step-action">${stepActions.map(([action, label], actionIndex) =>
          `<button class="${actionIndex ? "" : "primary"}" type="button" data-run="${action}">${label}</button>`).join("")}</div>` : ""}
      </details></li>` : `<li id="step-${position}"><div class="step-line">${summary}</div></li>`;
    }).join("")}</ol>
    ${task.timeline.some((entry) => !entry.role) ? `<details class="relations run-log"><summary>执行记录</summary>
      <ol>${task.timeline.filter((entry) => !entry.role).map((entry) => `<li>
        <time>${entry.at}</time><div><strong>${safe(entry.title)}</strong><p>${safe(entry.body)}</p></div>
      </li>`).join("")}</ol>
    </details>` : ""}
    ${task.archives?.length ? `<details class="relations"><summary>重跑历史 · ${task.archives.length} 次</summary>
      ${task.archives.map((archive, version) => `<div><small>第 ${version + 1} 版 · ${safe(archive.at)}</small>
        ${archive.outputs.map((file, index) => `<button type="button" data-archive="${version}:${index}">${safe(file.name)}</button>`).join("")}</div>`).join("")}
    </details>` : ""}
    ${task.cycles ? `<details class="relations" open><summary>周期运行记录</summary>${task.cycles.map((cycle, index) => `<button type="button" data-cycle="${index}">${cycle}　查看日报</button>`).join("")}</details>` : ""}
  </aside>`;
}
function renderTask() {
  document.querySelector("#breadcrumb").textContent = `${task.id.split("-")[0]} · ${spaces[task.id.split("-")[0]]}`;
  const unclosed = unfinishedChildren(task).length;
  const related = taskRelationships(task, true, false);
  const associated = task.kind === "关联任务" || !!task.parentId || childrenOf(task).length > 0 || !!task.relations?.length;
  const closeDisabled = !!unclosed || ["closed", "running"].includes(task.status);
  const notice = conversationNotice(task);
  const previousTimeline = screen.querySelector(".timeline");
  const scrollTop = previousTimeline?.dataset.task === task.id ? previousTimeline.scrollTop : 0;
  const draft = previousTimeline?.dataset.task === task.id ? screen.querySelector(".composer textarea")?.value : "";
  const logOpen = previousTimeline?.dataset.task === task.id && screen.querySelector(".run-log")?.open;
  const roleSummary = unclosed ? `主任务 · ${unclosed} 个子任务未关闭` : taskRoles(task);

  screen.innerHTML = `<div class="task-layout" data-view="${pane}" data-panel-open="${panelOpen}" style="--chat-width:${chatWidth}%">
    <section class="conversation" aria-label="任务对话">
      <div class="task-header">
        <div class="title-line">
          <h1><button type="button" class="title-expand" data-task-info
            title="查看任务详细信息">
            <span class="task-id-icon ${associated ? "linked" : "single"}" role="img" aria-label="${associated ? "关联任务" : "独立任务"}">${associated ? "🔗" : "○"}</span>
            <small>${task.id}</small><span class="title-text">${safe(task.title)}</span>
          </button></h1>
          ${badge(task.status)}
        </div>
        <div class="task-meta">
          <span class="task-role${unclosed ? " closure-pending" : ""}" ${unclosed ? 'role="status"' : ""}>${roleSummary}</span>
          <span class="task-reference">${task.skill ? "技能" : "工作流"} · ${safe(flowName(task))}</span>
        </div>
        ${related ? `<div class="task-relationship-summary">${related}</div>` : ""}
        <div class="task-actions">
            <button type="button" data-task-info>详细信息</button>
            <button type="button" data-task-links>关联任务</button>
            <button type="button" data-run="close" ${closeDisabled ? "disabled" : ""}>关闭任务</button>
            <button type="button" class="open-execution" data-panel="open" aria-controls="task-execution" aria-expanded="false">打开执行面板</button>
        </div>
      </div>
      ${renderNotice(notice)}
      <div class="timeline" data-task="${task.id}" aria-label="任务消息">
        <div class="user-message"><div><header>你 · 任务说明</header><p>${safe(task.description)}</p>
          ${task.files?.length ? `<div class="attachments">${task.files.map((file, index) => `<button type="button" data-attachment="${index}">${safe(file.name)}</button>`).join("")}</div>` : ""}
        </div></div>
        ${task.timeline.filter((entry) => entry.role).map(timelineEntry).join("")}
      </div>
      ${task.status !== "closed" ? `<form class="composer">
        <textarea aria-label="发送给 Breela" name="message" placeholder="和 Breela 讨论这个任务…" required></textarea>
        <footer><label>模型 <select aria-label="模型"><option>默认：项目助手</option><option>本地文本模型</option></select></label>
        <button type="button" data-edit ${task.status === "completed" ? "disabled" : ""}>补充任务资料</button>
        <button type="submit" class="primary">发送</button></footer>
      </form>` : "<div class='closed-note'>任务已关闭，可以查看执行记录和产出。</div>"}
    </section>
    <button type="button" class="divider" role="separator" aria-orientation="vertical" aria-label="调整对话与执行区宽度" aria-valuemin="38" aria-valuemax="72" aria-valuenow="${chatWidth}"></button>
    ${execution()}
  </div>`;
  renderNavigation();
  const timeline = screen.querySelector(".timeline");
  timeline.scrollTop = scrollTop;
  if (draft) screen.querySelector(".composer textarea").value = draft;
  if (logOpen && screen.querySelector(".run-log")) screen.querySelector(".run-log").open = true;
  const divider = document.querySelector(".divider");
  const resize = (value) => {
    chatWidth = Math.max(38, Math.min(72, Math.round(value)));
    divider.parentElement.style.setProperty("--chat-width", chatWidth + "%");
    divider.setAttribute("aria-valuenow", chatWidth);
  };
  divider.onpointerdown = (event) => divider.setPointerCapture(event.pointerId);
  divider.onpointermove = (event) => {
    if (!divider.hasPointerCapture(event.pointerId)) return;
    const bounds = divider.parentElement.getBoundingClientRect();
    resize(100 * (event.clientX - bounds.left) / bounds.width);
  };
  divider.onkeydown = (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    resize(chatWidth + (event.key === "ArrowLeft" ? -2 : 2));
  };
}
function openTask(id) {
  task = tasks.find((item) => item.id === id);
  focusedStep = null;
  pane = "chat";
  if (location.hash !== "#" + id) location.hash = id;
  else renderTask();
}
function download(file) {
  const blob = new Blob([file.body], { type: file.name.endsWith(".csv") ? "text/csv;charset=utf-8" : "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function run(action) {
  const index = currentStep(task);
  const name = stepsOf(task)[index];
  if (action === "close") {
    if (task.status === "running" || task.status === "closed" || unfinishedChildren(task).length) return;
    const dependency = task.relations?.some(([direction]) => direction === "前置");
    openDialog("关闭任务", `<form id="close-task-form">
      <p>关闭后，此任务只能查看或复制，无法恢复或重新执行。</p>
      ${dependency ? "<p>前置任务以后重新执行时，此任务的历史结果仍可查看。</p>" : ""}
      <label>关闭原因<textarea name="reason" ${task.status === "completed" ? "" : "required"} placeholder="${task.status === "completed" ? "结果已验收" : "请说明取消或放弃的原因"}"></textarea></label>
      <button type="submit" class="primary">确认关闭</button>
    </form>`);
    return;
  }
  if (action === "rerun") {
    const affected = downstreamOf(task);
    openDialog("重新执行", `<form id="rerun-form">
      <label>开始步骤<select name="step">${stepsOf(task).slice(0, index + 1).map((label, position) =>
        `<option value="${position}" ${position === index ? "selected" : ""}>${position + 1}. ${label}</option>`).join("")}</select></label>
      <label><input type="checkbox" name="keep" checked> 保留受影响步骤的旧产出</label>
      ${affected.length ? `<ul>${affected.map((item) => `<li>${item.id} · ${safe(item.title)} · ${item.status === "closed" ? "已关闭，保留历史" : item.status === "running" ? "立即请求暂停" : "等待前置完成后执行"}</li>`).join("")}</ul>` : ""}
      <button type="submit" class="primary">确认重新执行</button>
    </form>`);
    return;
  }
  if ((action === "start" || action === "resume") && canStart(task)) startStep(task);
  if (action === "pause") requestPause(task);
  if (action === "safe") reachPause(task);
  if (action === "approve") record(task, name + " · 已确认", "已确认本步结果。", index);
  if (action === "finish" || action === "approve") finishStep(task);
  if (action === "materials" || action === "review") {
    const materials = action === "materials";
    task.status = "review";
    task.reviewKind = materials ? "materials" : "result";
    task.steps[index].state = "review";
    task.steps[index].note = materials ? "缺少页面原型，请补充后继续。" : "结果已保存到任务目录，请核对。";
    if (!materials && !task.steps[index].outputs.length) task.steps[index].outputs.push(demoOutput(task, index));
    record(task, name + " · 待确认", task.steps[index].note, index, "review", "attention");
  }
  if (action === "supply" && task.reviewKind === "materials") {
    task.files = [...(task.files || []), inputs.prototype];
    task.reviewKind = "";
    record(task, "已补充页面原型", "从原步骤继续。", index);
    startStep(task);
  }
  if (action === "fail") {
    task.status = "failed";
    task.steps[index].state = "failed";
    task.steps[index].note = "模型服务连接失败。";
    record(task, name + " · 失败", task.steps[index].note, index, "", "attention");
  }
  focusedStep = currentStep(task);
  renderTask();
}
function followHash() {
  const id = location.hash.slice(1);
  if (id === "tasks") renderCenter();
  else openTask(tasks.some((item) => item.id === id) ? id : tasks[0].id);
}
window.addEventListener("hashchange", followHash);
followHash();

document.addEventListener("click", (event) => {
  if (event.target.closest("[data-task-info]")) {
    event.preventDefault();
    const fields = [
      ["任务编号", task.id],
      ["所属产品", task.products],
      ["所属项目", task.projects],
      ["任务类型", taskRoles(task)],
      ["启动方式", task.trigger],
    ];
    openDialog("任务详细信息", `<p class="task-info-name">${safe(task.title)}</p>
      <dl class="task-information">${fields.map(([label, value]) =>
      `<div><dt>${label}</dt><dd>${safe(value || "—")}</dd></div>`).join("")}</dl>
      <div class="relation-dialog-actions">
        ${["closed", "completed"].includes(task.status) ? "" : '<button type="button" data-edit>编辑任务</button>'}
        <button type="button" data-copy>复制任务</button>
      </div>`);
    return;
  }
  const button = event.target.closest("button");
  if (!button) return;
  const { dataset } = button;
  if ("dismiss" in dataset) dialog.close();
  else if ("center" in dataset || "workspace" in dataset) {
    workspaceFilter = dataset.workspace || "";
    filter = "全部";
    statusFilter = "";
    query = "";
    if (location.hash === "#tasks") renderCenter();
    else location.hash = "tasks";
  } else if (dataset.open) {
    if (dialog.open) dialog.close();
    openTask(dataset.open);
  }
  else if (dataset.filter) { filter = dataset.filter; renderCenter(); }
  else if ("status" in dataset) { statusFilter = dataset.status; renderCenter(); }
  else if (dataset.panel) {
    panelOpen = dataset.panel === "open";
    pane = panelOpen ? "execution" : "chat";
    renderTask();
    screen.querySelector(panelOpen ? '[data-panel="close"]' : '[data-panel="open"]').focus();
  } else if ("library" in dataset) {
    const isWorkflow = dataset.library === "workflow";
    openDialog(isWorkflow ? "我的工作流" : "我的技能库", isWorkflow
      ? Object.values(flows).map((flow) => `<h3>${flow.name}</h3><p>${flow.steps.join(" → ")}</p>`).join("")
      : `<ul>${skills.map((skill) => `<li>${skill}</li>`).join("")}</ul>`);
  } else if ("reference" in dataset) {
    openDialog(flowName(task), `<ol>${stepsOf(task).map((name) => `<li>${name}</li>`).join("")}</ol>`);
  } else if ("archive" in dataset) {
    const [version, index] = dataset.archive.split(":").map(Number);
    const file = task.archives[version].outputs[index];
    openDialog(file.name, "<pre>" + safe(file.body) + "</pre>");
  } else if ("preview" in dataset || "download" in dataset || "attachment" in dataset || "cycle" in dataset) {
    let file;
    if ("attachment" in dataset) file = task.files[Number(dataset.attachment)];
    else if ("cycle" in dataset) file = documents.daily;
    else {
      const [stepIndex, fileIndex] = (dataset.preview || dataset.download).split(":").map(Number);
      file = task.steps[stepIndex].outputs[fileIndex];
    }
    if ("download" in dataset) download(file);
    else openDialog(file.name, "<pre>" + safe(file.body) + "</pre>");
  } else if ("taskLinks" in dataset) {
    const links = taskRelationships(task, true);
    openDialog("关联任务", `${links || '<p class="muted">暂无关联任务。</p>'}
      ${task.status !== "closed" ? `<div class="relation-dialog-actions">
        <button type="button" data-new-child>添加子任务</button>
        <button type="button" data-link-task>关联其他任务</button>
      </div>` : ""}`);
  } else if ("newChild" in dataset) {
    openDialog("添加子任务", `<form id="create-child-form" class="task-relation-form">
      <p>主任务 ${task.id} · ${safe(task.title)}</p>
      <label>任务名称<input name="title" required maxlength="60"></label>
      <label>所属工作空间<select name="workspace">${Object.entries(spaces).map(([id, name]) =>
        `<option value="${id}" ${task.id.startsWith(id + "-") ? "selected" : ""}>${id} · ${name}</option>`).join("")}</select></label>
      <label>任务描述<textarea name="description" required rows="3"></textarea></label>
      <p class="muted">执行配置沿用主任务。保存后可单独设置前后置或并行关系。</p>
      <p class="form-error" role="alert" hidden></p>
      <button type="submit" class="primary">创建子任务</button>
    </form>`);
  } else if ("linkTask" in dataset) {
    const existing = new Set((task.relations || []).map(([, id]) => id));
    const choices = tasks.filter((item) => item !== task && item.status !== "closed" && !existing.has(item.id));
    openDialog("关联其他任务", `<form id="link-task-form" class="task-relation-form">
      <label>任务<select name="target" aria-label="任务" required><option value="">请选择</option>${choices.map((item) =>
        `<option value="${item.id}">${item.id} · ${safe(item.title)}</option>`).join("")}</select></label>
      <label>相对于当前任务<select name="direction" aria-label="相对于当前任务">
        <option value="前置">前置 · 对方先执行</option>
        <option value="后置">后置 · 当前任务先执行</option>
        <option value="并行" selected>并行 · 无前后置限制</option>
      </select></label>
      <p class="form-error" role="alert" hidden></p>
      <button type="submit" class="primary">保存关联</button>
    </form>`);
  } else if ("run" in dataset) run(dataset.run);
  else if ("edit" in dataset || "copy" in dataset) {
    const copying = "copy" in dataset;
    openDialog(copying ? "复制任务" : "编辑任务", `<form id="edit-form" data-copy="${copying}">
      <label>任务名称<input name="title" value="${safe(task.title + (copying ? "（副本）" : ""))}" required></label>
      <label>任务描述<textarea name="description" rows="4" required>${safe(task.description)}</textarea></label>
      <label>补充附件<input name="attachment" type="file" multiple></label>
      <p class="muted">修改只在本次演示会话中生效。</p>
      <button type="submit" class="primary">${copying ? "创建副本" : "保存任务"}</button></form>`);
  }
});
document.addEventListener("input", (event) => {
  if (event.target.id === "catalog-search") { query = event.target.value; renderCatalog(); }
});
document.addEventListener("change", (event) => {
  if (event.target.id === "catalog-space") { workspaceFilter = event.target.value; renderCatalog(); }
});
document.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  const showError = (message) => {
    const notice = form.querySelector(".form-error");
    notice.textContent = message;
    notice.hidden = false;
  };
  if (form.id === "create-child-form") {
    const title = data.get("title").trim();
    const description = data.get("description").trim();
    if (!title || !description) return showError("请填写任务名称和描述。");
    const child = {
      id: allocateTaskId(data.get("workspace")),
      parentId: task.id, title, description, status: "pending", kind: "关联任务", trigger: "人工启动",
      flow: task.flow, skill: task.skill, products: task.products, projects: task.projects,
      steps: task.steps.map(() => step("pending")), timeline: [],
    };
    task.kind = "关联任务";
    tasks.push(child);
    dialog.close();
    openTask(child.id);
  } else if (form.id === "link-task-form") {
    const target = tasks.find((item) => item.id === data.get("target"));
    if (!target || target === task || target.status === "closed" || task.relations?.some(([, id]) => id === target.id)) {
      return showError("请选择一项尚未关联且未关闭的任务。");
    }
    const direction = data.get("direction");
    if (direction !== "并行") {
      const [before, after] = direction === "前置" ? [target, task] : [task, target];
      if (downstreamOf(after).includes(before)) return showError("这条关联会形成循环依赖，请调整顺序。");
      if (after.status !== "pending" || after.steps.some((item) => item.state !== "pending")) {
        return showError("后置任务已开始执行，请先处理当前进度。");
      }
    }
    const inverse = { 前置: "后置", 后置: "前置", 并行: "并行" };
    (task.relations ??= []).push([direction, target.id]);
    (target.relations ??= []).push([inverse[direction], task.id]);
    task.kind = "关联任务";
    target.kind = "关联任务";
    dialog.close();
    renderTask();
  } else if (form.id === "close-task-form") {
    if (closeTask(task, data.get("reason").trim() || "结果已验收。")) {
      dialog.close();
      renderTask();
    }
  } else if (form.id === "rerun-form") {
    rerun(task, Number(data.get("step")), data.has("keep"));
    dialog.close();
    renderTask();
  } else if (form.matches(".composer")) {
    const message = data.get("message").trim();
    if (!message) return;
    const active = task.steps.findIndex((item) => item.state === task.status);
    const text = task.status === "review" && task.reviewKind === "materials" ? "请补充页面原型，然后从当前步骤继续。"
      : task.status === "review" ? `当前需要核对「${stepsOf(task)[active]}」的结果。请查看右侧产出，再决定是否继续。`
      : task.status === "failed" ? "当前运行失败。请查看右侧失败原因，补齐资料后再重跑。"
      : `当前任务状态是「${taskStates[task.status]}」。你可以在右侧查看步骤和产出。`;
    task.timeline.push(user(now(), message), agent(now(), text));
    form.reset();
    renderTask();
    document.querySelector(".timeline").scrollTop = document.querySelector(".timeline").scrollHeight;
    document.querySelector(".composer textarea").focus();
  } else if (form.id === "edit-form") {
    const target = task;
    const files = await Promise.all(data.getAll("attachment").filter((file) => file.size).map(async (file) => ({
      name: file.name, body: /\.(txt|md|csv)$/i.test(file.name) ? (await file.slice(0, 12000).text()) : "演示仅预览文本附件。",
    })));
    dialog.close();
    const title = data.get("title").trim();
    const description = data.get("description").trim();
    if (!title || !description) return;
    if (form.dataset.copy === "true") {
      const copy = { ...target, id: allocateTaskId(target.id.split("-")[0]), title, description, files: [...(target.files || []), ...files],
        status: "pending", prepared: false, trigger: "人工启动", kind: "独立任务", relations: [], cycles: undefined, parentId: undefined, archives: undefined, nextRun: undefined,
        outcome: undefined, reviewKind: "", autoRerun: false, waitForPause: [], pauseRequested: false, restartAtSafePoint: null,
        steps: target.steps.map(() => step("pending")), timeline: [event(now(), "任务副本已创建", "可以核对资料后开始执行。")] };
      tasks.push(copy);
      openTask(copy.id);
    } else {
      Object.assign(target, { title, description, files: [...(target.files || []), ...files] });
      renderTask();
    }
  }
});
