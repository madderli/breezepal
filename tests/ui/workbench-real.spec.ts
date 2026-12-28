import { readFile } from "node:fs/promises";
import { test, expect } from "../../src/frontend/node_modules/@playwright/test";

test("formal workbench shows real tasks and workspace filters", async ({
  page,
}) => {
  async function checkLargeCounts() {
    const fits = await page.getByRole("group", { name: "状态筛选" }).evaluate(group => {
      const counts = Array.from(group.querySelectorAll("button span"));
      const original = counts.map(node => node.textContent);
      counts.forEach(node => { node.textContent = "8888"; });
      const toolbar = group.parentElement!;
      const visible = counts.length > 0 && toolbar.scrollWidth <= toolbar.clientWidth &&
        counts.every(node => node.getBoundingClientRect().right <= toolbar.getBoundingClientRect().right);
      counts.forEach((node, index) => { node.textContent = original[index]; });
      return visible;
    });
    expect(fits).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 720 });
  await page.goto("/");
  await page.getByLabel("显示名称", { exact: true }).fill("工作台验收");
  await page
    .getByLabel("用户名", { exact: true })
    .fill("workbench@example.com");
  await page.getByLabel("密码", { exact: true }).fill("Secure-Password-123!");
  await page
    .getByLabel("确认密码", { exact: true })
    .fill("Secure-Password-123!");
  await page
    .getByLabel("初始化码", { exact: true })
    .fill("browser-test-initialization");
  await page.getByRole("button", { name: "创建账户", exact: true }).click();
  await page.getByRole("button", { name: "我已保存，返回登录" }).click();
  await page
    .getByLabel("用户名", { exact: true })
    .fill("workbench@example.com");
  await page.getByLabel("密码", { exact: true }).fill("Secure-Password-123!");
  await page.getByRole("button", { name: "登录", exact: true }).click();

  await expect(page).toHaveURL(/#workbench$/);
  const navigation = page.getByRole("navigation", { name: "主导航" });
  await expect(navigation.getByRole("button", { name: "分析统计" })).toHaveCount(0);
  await navigation
    .getByRole("button", { name: "我的工作台", exact: true })
    .click();
  const workbench = page.locator(".workbench-frame");
  await expect(
    workbench.getByRole("heading", { level: 1, name: /好，工作台验收/ }),
  ).toBeVisible();
  await expect(
    workbench.getByRole("heading", { name: "我的工作台", exact: true }),
  ).toHaveCount(0);
  for (const name of ["重点工作", "当日报告", "工作小结"]) {
    await expect(workbench.getByRole("region", { name })).toBeVisible();
  }
  await expect(
    workbench.getByRole("region", { name: "当日报告" }),
  ).toContainText("今天暂无需要处理的报告");
  await expect(workbench.getByRole("complementary", { name: "Breela 对话" })).toBeVisible();
  await workbench.getByRole("button", { name: "新建工作空间" }).click();
  const form = page.getByRole("dialog");
  await expect(form.getByText(/默认工作空间/)).toHaveCount(0);
  await form.getByLabel("工作空间简称", { exact: true }).fill("QA");
  await form.getByLabel("工作空间名称", { exact: true }).fill("工作台测试空间");
  await form.getByLabel("关联产品", { exact: true }).fill("门诊 / 住院");
  await form.getByLabel("关联项目", { exact: true }).fill("项目一 / 项目二");
  await form.getByRole("button", { name: /创建工作空间/ }).click();
  await workbench
    .getByRole("button", { name: "新建任务", exact: true })
    .click();
  await form.getByLabel("任务名称", { exact: true }).fill("工作台创建的任务");
  const priorityPicker = form.locator(".task-priority-picker");
  await expect(priorityPicker.locator("summary")).toHaveText("中");
  await form.getByLabel("优先级规则").click();
  await expect(form.getByText("优先级规则（默认中）")).toBeVisible();
  await form.getByLabel("优先级规则").click();
  await priorityPicker.locator("summary").click();
  await priorityPicker.getByRole("button", { name: "高", exact: true }).click();

  await expect(form.getByLabel("任务编号")).toHaveValue("");
  const spaceChoice = form.getByLabel("所属工作空间");
  await expect(spaceChoice).toHaveValue("");
  await spaceChoice.selectOption({ label: "QA · 工作台测试空间" });
  await expect(form.getByLabel("确认方式", { exact: true })).toHaveValue("inherit");
  await form.getByLabel("工作流", { exact: true }).selectOption({ index: 1 });
  await form.getByLabel("任务描述").fill("验证工作台的真实任务创建");
  const delivery = form.getByLabel("预计交付时间", { exact: true });
  await expect(delivery).toHaveValue("");
  const dueToday = await page.evaluate(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}T17:30`;
  });
  await delivery.fill(dueToday);
  await delivery.blur();
  await expect(form.locator(".task-delivery-field > span")).toHaveText(dueToday.replace("T", " "));
  await form.getByRole("button", { name: "创建任务", exact: true }).click();
  await navigation
    .getByRole("button", { name: "我的工作台", exact: true })
    .click();
  await expect(
    workbench.getByRole("region", { name: "重点工作", exact: true }),
  ).toContainText("工作台创建的任务");
  const board = await (await page.request.get("/api/v1/workbench")).json();
  expect(board).not.toHaveProperty("defaultWorkspace");
  expect(board.workspaces).toEqual(expect.arrayContaining([
    expect.objectContaining({ products: ["门诊", "住院"], projects: ["项目一", "项目二"] }),
  ]));
  const task = board.tasks.find(
    (item: { title: string }) => item.title === "工作台创建的任务",
  );
  expect(task?.priority).toBe("high");
  expect(task.expectedDeliveryAt).toBe(dueToday);
  expect(task.id).toBe("QA-AA000");
  expect(task.products).toEqual(["门诊", "住院"]);
  expect(task.projects).toEqual(["项目一", "项目二"]);

  const { csrfToken } = await (await page.request.get("/api/v1/session")).json();
  const headers = { "X-CSRF-Token": csrfToken, Origin: new URL(page.url()).origin };
  const anotherSpace = await page.request.post("/api/v1/workspaces", {
    headers,
    data: { shortName: "UX", name: "跨空间验收" },
  });
  expect(anotherSpace.ok(), await anotherSpace.text()).toBeTruthy();
  const { id: otherWorkspace } = await anotherSpace.json();
  for (const [title, workspace] of [["同空间任务", task.workspace], ["跨空间任务", otherWorkspace]]) {
    const response = await page.request.post("/api/v1/tasks", {
      headers: { ...headers, "Idempotency-Key": title === "同空间任务" ? "same-space" : "other-space" },
      multipart: { title, workspace, description: title, workflow: task.workflow },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
  }
  await page.reload();

  await workbench.getByRole("button", { name: "新建任务", exact: true }).click();
  await form.getByLabel("任务名称", { exact: true }).fill("工作台后置任务");
  await form.getByLabel("任务描述").fill("跟进前置任务");
  await form.getByLabel("所属工作空间").selectOption(task.workspace);
  await form.getByText("选择关联任务").click();
  await form.getByLabel("搜索任务", { exact: true }).fill(task.id);
  await form.getByRole("checkbox", { name: /工作台创建的任务.*QA-AA000/ }).check();
  await form.getByLabel("搜索任务", { exact: true }).fill("");
  await form.getByRole("checkbox", { name: /同空间任务/ }).check();
  await form.getByLabel("搜索任务", { exact: true }).fill("跨空间验收");
  await form.getByRole("checkbox", { name: /跨空间任务/ }).check();
  await expect(form.getByRole("list", { name: "已选关联任务" }).getByRole("listitem")).toHaveCount(3);
  await form.getByLabel("与 工作台创建的任务 的执行顺序").selectOption("predecessor");
  await form.getByLabel("工作流", { exact: true }).selectOption({ index: 1 });
  await form.getByLabel("确认方式", { exact: true }).selectOption("combination");
  await form.locator('select[name="review-step-0"]').selectOption("manual");
  await form.getByRole("button", { name: "创建任务", exact: true }).click();
  await expect(form).toBeHidden();
  const updated = await (await page.request.get("/api/v1/workbench")).json();
  expect(updated.tasks).toHaveLength(4);
  expect(updated.tasks.find((item: { id: string }) => item.id === "QA-AA002").relationships)
    .toEqual(expect.arrayContaining([
      { taskId: "QA-AA000", direction: "predecessor" },
      { taskId: "QA-AA001", direction: "parallel" },
      { taskId: "UX-AA000", direction: "parallel" },
    ]));
  expect(updated.tasks.find((item: { id: string }) => item.id === "QA-AA002"))
    .toEqual(expect.objectContaining({ blockedBy: [task.id], reviewMode: "combination" }));
  await page.getByRole("button", { name: "详细信息", exact: true }).click();
  await page.getByRole("button", { name: "编辑任务", exact: true }).click();
  await expect(form.getByLabel("任务编号")).toHaveValue("QA-AA002");
  await expect(form.getByLabel("所属工作空间")).not.toBeEditable();
  await expect(delivery).toHaveValue("");
  await delivery.fill("2026-12-31T18:00");
  await delivery.blur();
  await expect(form.locator(".task-delivery-field > span")).toHaveText("2026-12-31T18:00".replace("T", " "));
  await expect(priorityPicker.locator("summary")).toHaveText("中");
  await priorityPicker.locator("summary").click();
  await priorityPicker.getByRole("button", { name: "紧急", exact: true }).click();
  const description = form.getByLabel("任务描述");
  await description.focus();
  await expect(description).toHaveCSS("outline-style", "none");
  await expect(description).toHaveCSS("resize", "none");
  await expect(form.locator(".task-description-box")).toContainText("添加附件");
  await form.getByLabel("任务附件").setInputFiles({
    name: "补充资料.md", mimeType: "text/markdown", buffer: Buffer.from("补充说明"),
  });
  await form.getByText("更多配置").click();
  await form.getByLabel("目标版本").fill("1.0 / 2.0");
  await form.getByLabel("交付语言").selectOption("en-US");
  await form.getByRole("button", { name: "保存任务" }).click();
  await expect(form).toBeHidden();
  const edited = await (await page.request.get("/api/v1/workbench")).json();
  expect(edited.tasks.find((item: { id: string }) => item.id === "QA-AA002")).toEqual(expect.objectContaining({
    expectedDeliveryAt: "2026-12-31T18:00", priority: "urgent", version: "1.0 / 2.0", locale: "en-US", attachments: [expect.objectContaining({ name: "补充资料.md" })],
  }));
  await page.evaluate((id) => { location.hash = `workspace/${encodeURIComponent(id)}`; }, task.workspace);
  const spaceTasks = page.locator(".workspace-task-overview");
  await expect(spaceTasks.getByRole("button", { name: /跨空间任务/ })).toHaveCount(0);
  const spaceRows = spaceTasks.locator(".task-overview-item");
  await expect(spaceRows.first()).toContainText("QA-AA002");
  await spaceRows.first().click();
  const scopedList = page.getByRole("navigation", { name: "任务列表" });
  await expect(scopedList.getByRole("combobox")).toHaveCount(0);
  await expect(scopedList.locator(".detail-index-head")).toContainText("工作台测试空间");
  await expect(scopedList.getByRole("button", { name: /QA-AA002/ })).toHaveAttribute("aria-current", "page");
  await expect(scopedList.getByRole("button", { name: /跨空间任务/ })).toHaveCount(0);
  await page.getByRole("button", { name: "返回工作空间" }).click();
  await expect(spaceTasks.getByRole("region", { name: "已关闭任务" })).toHaveCount(0);
  await expect(spaceTasks.locator(".center-spaces")).toHaveCount(0);
  const spaceFilters = spaceTasks.getByRole("group", { name: "状态筛选" });
  await expect(spaceFilters.getByRole("button")).toHaveText([/^待执行/, /^执行中/, /^待确认/, /^已暂停/, /^失败/, /^已完成/]);
  const searchRect = await spaceTasks.locator(".sc-search").boundingBox();
  await expect(spaceTasks.locator('input[type="date"]')).toHaveCount(0);
  for (const control of await spaceFilters.getByRole("button").all()) {
    const rect = await control.boundingBox();
    expect(rect!.y).toBeCloseTo(searchRect!.y, 0);
    expect(rect!.height).toEqual(searchRect!.height);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(1440);
  }
  await spaceTasks.getByRole("button", { name: "和 Breela 对话" }).click();
  await expect(page.locator(".center-agent textarea")).toBeVisible();
  await checkLargeCounts();
  await expect(page.locator(".workspace-composer")).toHaveCount(0);
  await spaceTasks.getByRole("button", { name: "收起对话" }).click();
  const spaceSearch = spaceTasks.getByRole("searchbox", { name: "搜索任务" });
  await spaceSearch.fill("QA-AA002");
  await expect(spaceRows).toHaveCount(1);
  await spaceSearch.clear();
  await expect(spaceRows.first()).toBeVisible();
  await expect(spaceTasks.getByRole("region", { name: "计划任务" })).toBeVisible();
  await page.getByRole("button", { name: "新任务", exact: true }).click();
  await expect(form.getByLabel("所属工作空间")).toHaveValue("工作台测试空间");
  await expect(form.getByLabel("所属工作空间")).not.toBeEditable();
  await form.getByRole("button", { name: "取消", exact: true }).click();
  await navigation.getByRole("button", { name: "我的工作台", exact: true }).click();

  await page.route("**/api/v1/documents?reports=true", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            ref: { id: "confirmed-report", revision: 1, sha256: "b".repeat(64) },
            origin: { task: task.id, run: "report-run" },
            policy: { id: "test_report", filename: "confirmed.md" },
            confirmed_by: "tester", lifecycle: "active",
            revisionCreatedAt: new Date().toISOString(),
          },
          {
            ref: { id: "report-preview", revision: 2, sha256: "a".repeat(64) },
            origin: { task: task.id, run: "report-run" },
            policy: { id: "test_report", filename: "report.md" },
            confirmed_by: null,
            lifecycle: "draft",
            revisionCreatedAt: new Date(Date.now() - 1000).toISOString(),
          },
        ],
      },
    }),
  );
  await page.route("**/api/v1/documents/report-preview/text?**", (route) =>
    route.fulfill({
      json: { content: "# 回归测试报告" },
    }),
  );
  await page.reload();
  const reports = workbench.getByRole("region", { name: /当日报告/ });
  await expect(reports).toContainText("已生成 · 待确认");
  await expect(reports).toContainText("待处理 1");
  const confirmed = reports.locator("article").filter({ hasText: "confirmed.md" });
  await expect(confirmed).toContainText("已确认");
  await expect(confirmed.getByRole("button", { name: "确认", exact: true })).toHaveCount(0);
  await reports.locator("article").filter({ hasText: "report.md" }).getByRole("button", { name: "查看报告" }).click();
  await expect(form).toContainText("回归测试报告");
  await expect(form.getByRole("link", { name: "下载报告" })).toHaveAttribute(
    "href",
    /revision=2/,
  );
  await page.keyboard.press("Escape");
  const summary = workbench.getByRole("region", { name: "工作小结" });
  const summaryReply = {
    id: "summary-preview",
    role: "assistant",
    text: "今日工作小结已整理。",
  };
  let summaryFailure = false;
  await page.route("**/api/v1/conversations/global/messages", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    expect(route.request().postDataJSON().text).toMatch(/整理(今日|本周)工作小结/);
    if (summaryFailure) return route.fulfill({ status: 502, json: { message: "模型连接失败" } });
    return route.fulfill({ json: summaryReply });
  });
  await expect(summary.getByRole("button", { name: "打开 Agent" })).toHaveCount(
    0,
  );
  await summary.getByRole("button", { name: "生成小结", exact: true }).click();
  const editor = summary.getByRole("textbox", { name: "编辑工作小结" });
  await expect(editor).toHaveValue(summaryReply.text);
  await expect(editor).toBeEditable();
  await expect(summary.getByRole("button", { name: /^(编辑|复制)$/ })).toHaveCount(0);
  await expect(summary.locator(".workbench-stats > div")).toHaveCount(7);
  await expect(summary.locator("article footer")).toHaveText(/报告由 Breela 于 \d{4}\/\d{2}\/\d{2} \d{2}:\d{2} 生成 · 可编辑后复制去汇报/);
  const generated = await summary.locator("article footer").textContent();
  await editor.fill("已核对工作小结");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    summary.getByRole("button", { name: "下载", exact: true }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^今日工作小结-.*[.]md$/);
  expect(await readFile(await file.path(), "utf8")).toBe("已核对工作小结");
  await summary.getByRole("button", { name: "保存", exact: true }).click();
  await expect(editor).toHaveValue("已核对工作小结");
  await expect(summary.locator("article footer")).toHaveText(generated!);
  await summary.getByRole("button", { name: "周", exact: true }).click();
  await expect(summary.getByRole("button", { name: "周", exact: true })).toHaveAttribute("aria-pressed", "true");
  summaryFailure = true;
  await summary.getByRole("button", { name: "生成小结", exact: true }).click();
  await expect(summary.getByRole("alert")).toHaveText("小结生成失败");
  await summary.getByRole("button", { name: "查看详情", exact: true }).click();
  await expect(summary.getByText("模型连接失败", { exact: true })).toBeVisible();
  summaryFailure = false;
  await summary.getByRole("button", { name: "重试", exact: true }).click();
  await expect(summary.getByRole("alert")).toHaveCount(0);
  await summary.getByRole("button", { name: "日", exact: true }).click();
  await expect(editor).toHaveValue("已核对工作小结");
  await expect(summary.locator("article footer")).toHaveText(generated!);
  await expect(workbench.getByRole("complementary", { name: "Breela 对话" })).toBeVisible();
  await expect(
    workbench.getByRole("complementary", { name: "Breela 对话" }),
  ).toBeVisible();
  await expect(
    workbench.getByRole("button", { name: "发送消息" }),
  ).toBeDisabled();
  const center = workbench.locator(".workbench-content");
  const agent = workbench.getByRole("complementary", { name: "Breela 对话" });
  const initialAgent = await agent.boundingBox();
  const fixedHeader = workbench.locator(".workbench-fixed-header");
  const initialHeader = await fixedHeader.boundingBox();
  await expect(agent.getByLabel("模型", { exact: true })).toBeVisible();
  await center.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect
    .poll(() => center.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  expect(await agent.boundingBox()).toEqual(initialAgent);
  expect(await fixedHeader.boundingBox()).toEqual(initialHeader);
  await expect(
    workbench.getByRole("region", { name: "工作小结" }),
  ).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(1440);
  const allTasksButton = workbench.getByRole("button", { name: "查看全部任务" });
  await allTasksButton.hover();
  await expect(allTasksButton).toHaveCSS("text-decoration-line", "none");
  await expect(allTasksButton.locator("span")).toHaveCSS("text-decoration-line", "none");
  await allTasksButton.click();
  await expect(page.getByRole("heading", { name: "任务中心", exact: true })).toBeVisible();
  const search = page.getByRole("searchbox", { name: "搜索任务" });
  const filters = page.getByRole("group", { name: "状态筛选" });
  await expect(filters.getByRole("button")).toHaveText([/^待执行/, /^执行中/, /^待确认/, /^已暂停/, /^失败/, /^已完成/, /^已关闭/]);
  const active = filters.getByRole("button", { name: /待执行/ });
  await expect(active).toContainText("4");
  const spaces = page.locator(".center-spaces");
  const searchBox = await page.locator(".task-center-query .sc-search").boundingBox();
  for (const control of [spaces.locator("summary"), active, filters.getByRole("button").last()]) {
    const box = await control.boundingBox();
    expect(box!.y).toBeCloseTo(searchBox!.y, 0);
    expect(box!.height).toBe(searchBox!.height);
  }
  await spaces.locator("summary").click();
  await spaces.getByRole("checkbox", { name: /UX/ }).check();
  await expect(active).toContainText("1");
  await spaces.getByRole("checkbox", { name: /QA/ }).check();
  await expect(active).toContainText("4");
  await spaces.getByRole("button", { name: "全部工作空间" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".center-number").first()).toHaveText("QA-AA002");
  await expect(page.locator(".task-center-frame .shared-task-chevron")).toHaveCount(0);
  await page.setViewportSize({ width: 420, height: 820 });
  const compactTask = page.locator(".center-task").first();
  await expect(compactTask).toBeVisible();
  expect(await compactTask.evaluate(row => row.scrollWidth <= row.clientWidth &&
    row.querySelector(".shared-task-status")!.getBoundingClientRect().top >=
    row.querySelector(".task-overview-item")!.getBoundingClientRect().bottom)).toBeTruthy();
  await page.setViewportSize({ width: 1440, height: 720 });
  await filters.getByRole("button", { name: /已完成/ }).click();
  await expect(page.getByRole("region", { name: "待关闭任务" })).toBeVisible();
  await filters.getByRole("button", { name: /已完成/ }).click();
  await page.getByRole("button", { name: "和 Breela 对话" }).click();
  await expect(page.locator(".center-agent textarea")).toBeVisible();
  await checkLargeCounts();
  await page.getByRole("button", { name: "收起对话" }).click();
  await search.fill("QA-AA000");
  await expect(active).toContainText("1");
  await expect(page.getByRole("region", { name: "待处理任务" }).locator(".task-overview-item")).toHaveCount(1);
  await search.clear();
  await expect(page.getByRole("region", { name: "待处理任务" }).locator(".task-overview-item")).toHaveCount(4);
  await expect(page.getByRole("region", { name: "计划任务" })).toBeVisible();
  await expect(page.locator(".task-detail-title")).toHaveCount(0);
  const groupResponse = await page.request.post("/api/v1/tasks", {
    headers: { ...headers, "Idempotency-Key": "workspace-task-group" },
    multipart: { title: "跨空间联合验收", workspace: task.workspace,
      description: "验证主子任务层级", workflow: task.workflow,
      expectedDeliveryAt: dueToday, relatedWorkspaces: JSON.stringify([otherWorkspace]) },
  });
  expect(groupResponse.ok(), await groupResponse.text()).toBeTruthy();
  const group = await groupResponse.json();
  await page.goto("/#start");
  await expect(page).toHaveURL(/#workbench$/);
  await expect(workbench.getByText("今天到期").first()).toBeVisible();
  const branch = workbench.locator(".workbench-task-branch").filter({ has: page.getByRole("button", { name: "收起子任务：跨空间联合验收" }) });
  const child = branch.locator(".workbench-subtasks .workbench-task-open");
  await expect(child).toBeVisible();
  await child.click();
  await expect(page).toHaveURL(/#task\/UX-.*@workbench$/);
  await expect(navigation.locator(".active, [aria-current=page]")).toHaveCount(0);
  await page.getByRole("button", { name: "返回我的工作台" }).click();
  await navigation.getByRole("button", { name: "任务中心", exact: true }).click();
  const overview = page.getByRole("region", { name: "待处理任务" });
  await expect(overview.getByRole("button", { name: /跨空间联合验收/ })).toHaveCount(2);
  await overview.getByRole("button", { name: new RegExp(group.id) }).click();
  const tree = page.getByRole("navigation", { name: "任务列表" }).locator(".task-list-tree")
    .filter({ has: page.getByRole("button", { name: new RegExp(group.id) }) });
  await expect(tree.getByRole("button")).toHaveCount(3);
  await tree.getByRole("button", { name: "收起子任务" }).click();
  await expect(tree.locator(".child-task")).toHaveCount(0);
  await tree.getByRole("button", { name: "展开子任务" }).click();
  await expect(tree.locator(".child-task")).toContainText("子任务");

  for (const planType of ["scheduled", "recurring"]) {
    const response = await page.request.post("/api/v1/tasks", {
      headers: { ...headers, "Idempotency-Key": "plan-" + planType },
      multipart: { title: "计划验收-" + planType, workspace: task.workspace,
        workflow: task.workflow, description: "验证计划分区", planType,
        planAt: "2030-12-18T09:00", planInterval: planType === "recurring" ? "weekly" : "" },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
  }
  await page.goto("/#home");
  await page.reload();
  const plans = page.getByRole("region", { name: "计划任务" });
  await expect(plans.locator(".task-overview-item")).toHaveCount(2);
  await expect(plans).toContainText("每周");
  await expect(overview).not.toContainText("计划验收");
  await page.evaluate(id => { location.hash = "workspace/" + encodeURIComponent(id); }, task.workspace);
  await expect(spaceTasks.locator("#space-task-plans")).toBeVisible();
  await expect(plans.locator(".task-overview-item")).toHaveCount(2);
  await expect(spaceTasks.getByRole("region", { name: "未关闭任务" })).not.toContainText("计划验收");
});
