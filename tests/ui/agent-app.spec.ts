import { test, expect } from "../../src/frontend/node_modules/@playwright/test";
import { boardFixture, session } from "./fixtures";

for (const [scenario, route] of [
  ["open task", "#home"],
  ["completed task awaiting closure", "#home"],
  ["closed tasks only", "#workbench"],
  ["no available workspace", "#workbench"],
] as const) {
  test(`login routes to the correct page with ${scenario}`, async ({ page }) => {
    const board = boardFixture();
    board.tasks = board.tasks.slice(0, 1);
    if (scenario.includes("completed") || scenario.includes("closed")) board.tasks[0].status = "completed";
    if (scenario === "closed tasks only") board.tasks[0].closedAt = "2026-11-28T00:00:00Z";
    if (scenario === "no available workspace") {
      board.workspaces = [];
      board.tasks = [];
    }
    let signedIn = false;
    await page.route("**/api/v1/**", (req) => {
      const path = new URL(req.request().url()).pathname;
      if (path.endsWith("/session")) {
        if (req.request().method() === "POST") signedIn = true;
        return req.fulfill({ json: signedIn ? session : { authenticated: false, capabilities: [] } });
      }
      return req.fulfill({ json: path.endsWith("/workbench") ? board : [] });
    });
    await page.goto("/#skills");
    const logo = page.getByRole("img", { name: "BreezePal", exact: true });
    await expect(logo).toHaveAttribute("src", "/breezepal-logo.png");
    await logo.evaluate((img: HTMLImageElement) => img.decode());
    await page.getByLabel("用户名", { exact: true }).fill("test-user");
    await page.getByLabel("密码", { exact: true }).fill("not-a-real-password");
    await page.getByRole("button", { name: "登录", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(route + "$"));
    await expect(logo).toHaveAttribute("src", "/breezepal-home-logo.png");
    await logo.evaluate((img: HTMLImageElement) => img.decode());
    await expect(page.locator(".ps-account-copy small")).toHaveText("测试工程师");
    await expect(page.getByRole("complementary", { name: "产品导航" })).toHaveCSS("width", "250px");
    await expect(page.getByRole("button", { name: "进入 Agent" })).toHaveCount(0);
    if (scenario === "completed task awaiting closure") {
      await expect(page.getByText("待关闭", { exact: true })).toBeVisible();
      await expect(page.getByText(board.tasks[0].title, { exact: true })).toBeVisible();
    }
  });
}

test("chat avatars and composer focus, with tools fixed below the workspace list", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const board = boardFixture();
  board.workspaces = Array.from({ length: 12 }, (_, index) => ({
    ...board.workspaces[0], id: `W${index}`, name: `工作空间 ${index}`,
  }));
  board.tasks = [];
  await page.route("**/api/v1/**", (req) => {
    const path = new URL(req.request().url()).pathname;
    if (path.endsWith("/messages") && req.request().method() === "POST") {
      return req.fulfill({ status: 422, json: { message: "模型暂时无法响应，请稍后重试。" } });
    }
    if (path.endsWith("/models/lifecycle")) return req.fulfill({ json: { models: {} } });
    if (path.endsWith("/models")) return req.fulfill({ json: {
      services: [{ id: "local", name: "本机", configured: true, enabled: true, protocol: "ollama" }],
      models: [{ id: "model", name: "本机模型", serviceId: "local", enabled: true, capabilities: ["chat"] }],
      defaults: { chat: "model" },
      tiers: {},
      backups: {},
    } });
    if (path.endsWith("/model")) return req.fulfill({ json: { model: "" } });
    return req.fulfill({ json: path.endsWith("/session") ? session : path.endsWith("/workbench") ? board
      : path.endsWith("/messages") ? [
        { id: "m1", role: "user", text: "整理待办" },
        { id: "m2", role: "assistant", text: "好的" },
      ] : [] });
  });
  await page.goto("/#workspace/W0");
  const composer = page.getByLabel("发送给 Breela", { exact: true });
  await composer.click();
  await expect(composer).toBeFocused();
  await expect(composer).toHaveCSS("outline-style", "none");
  await expect(composer).toHaveCSS("box-shadow", "none");
  const composerAvatar = page.locator(".workspace-composer-avatar");
  await expect(composerAvatar).toBeVisible();
  await expect(composerAvatar).toHaveText(session.user!.name[0]);
  const sidebarAvatar = page.locator(".ps-account .ps-avatar");
  for (const property of ["background-color", "border-radius", "width", "height"]) {
    await expect(composerAvatar).toHaveCSS(property, await sidebarAvatar.evaluate(
      (element, cssProperty) => getComputedStyle(element).getPropertyValue(cssProperty), property,
    ));
  }
  const form = page.locator(".ad-composer");
  const assistantPanel = page.locator(".workspace-conversation-intro .task-reminder-bubble");
  const assistantAvatar = page.locator(".workspace-conversation-intro .task-reminder-avatar");
  async function expectWorkspacePanelsAligned() {
    const input = (await form.boundingBox())!;
    const panel = (await assistantPanel.boundingBox())!;
    const ai = (await assistantAvatar.boundingBox())!;
    const user = (await composerAvatar.boundingBox())!;
    expect(input.x).toBeCloseTo(panel.x, 0);
    expect(input.width).toBeCloseTo(panel.width, 0);
    expect(ai.width).toBe(user.width);
    expect(ai.height).toBe(user.height);
    expect(ai.x + ai.width).toBeLessThan(panel.x);
    expect(user.x).toBeGreaterThan(input.x + input.width);
    expect(panel.x - (ai.x + ai.width)).toBeCloseTo(user.x - (input.x + input.width), 0);
  }
  const formBox = (await form.boundingBox())!;
  await expectWorkspacePanelsAligned();
  for (const role of ["user", "assistant"] as const) {
    const row = page.locator(`.ad-message.${role}`);
    const avatar = row.locator(role === "user" ? ".ps-avatar" : ".ad-message-avatar img");
    await expect(avatar).toBeVisible();
    if (role === "assistant") {
      await expect(avatar).toHaveAttribute("src", "/breezepal-agent-morning.png");
      await expect(row.locator(".ad-message-avatar")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      expect((await avatar.boundingBox())!.width).toBeGreaterThanOrEqual(56);
      await expect(row.locator(".workspace-message-author")).toHaveText("Breela");
      const name = row.locator(".agent-name");
      await expect(name).toHaveCSS("font-family", "Parisienne, cursive");
      expect(await name.evaluate(async () =>
        (await document.fonts.load("400 16px Parisienne", "Breela"))
          .some((font) => font.status === "loaded"),
      )).toBe(true);
    }
    const avatarBox = (await avatar.boundingBox())!;
    const bubbleBox = (await row.locator(".workspace-message-bubble").boundingBox())!;
    expect(role === "user" ? avatarBox.x > bubbleBox.x : avatarBox.x < bubbleBox.x).toBe(true);
  }
  const inputBox = await composer.boundingBox();
  await composer.fill("保留这条未发送的消息");
  await page.getByRole("button", { name: "发送消息" }).click();
  await expect(page.getByRole("alert")).toHaveText("模型暂时无法响应，请稍后重试。");
  expect(await form.boundingBox()).toEqual(formBox);
  expect(await composer.boundingBox()).toEqual(inputBox);
  await expect(composer).toHaveValue("保留这条未发送的消息");
  await page.getByRole("button", { name: "关闭对话提示" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  const area = page.locator(".ps-workbench");
  const tools = page.locator(".ps-tools");
  const original = (await tools.boundingBox())!.y;
  const fourthWorkspace = (await page.locator(".ps-workspace-row").nth(3).boundingBox())!;
  expect(fourthWorkspace.y + fourthWorkspace.height).toBeLessThan(original);
  const toolsBox = (await tools.boundingBox())!;
  const lastTool = (await tools.locator(".ps-tool-item").last().boundingBox())!;
  expect(toolsBox.y + toolsBox.height - (lastTool.y + lastTool.height)).toBeCloseTo(lastTool.height);
  await area.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  expect(await area.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect((await tools.boundingBox())!.y).toBe(original);
  await page.getByRole("button", { name: "收起工作空间列表" }).click();
  expect((await tools.boundingBox())!.y).toBe(original);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectWorkspacePanelsAligned();
});
test("production shell uses server data, not demo storage; completed tasks remain read-only", async ({
  page,
}) => {
  const board = boardFixture();
  board.tasks[0].status = "completed";
  board.tasks.forEach((task) => { task.closedAt = "2026-11-28T00:00:00Z"; });
  await page.addInitScript(() =>
    localStorage.setItem(
      "breezepal-agent-design-demo-v1",
      JSON.stringify({ tasks: [{ name: "不能显示的模拟任务" }] }),
    ),
  );
  await page.route("**/api/v1/session", (r) => r.fulfill({ json: session }));
  await page.route("**/api/v1/workbench", (r) =>
    r.fulfill({ json: board }),
  );
  await page.route("**/api/v1/notifications", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/v1/tasks/*/runs", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/v1/conversations/**", (r) =>
    r.fulfill({ json: [] }),
  );
  await page.goto("/");
  await expect(page).toHaveURL(/#workbench$/);
  await expect(page.locator("body")).not.toContainText("不能显示的模拟任务");
  await expect(page.getByText(board.tasks[0].title, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "工作空间", exact: true }).click();
  await expect(
    page.getByText("已完成任务 · 查看历史或复制", { exact: true }),
  ).toHaveCount(0);
  // Completed-task deep links still preserve read-only history access.
  await page.evaluate((id) => {
    location.hash = `task/${id}`;
  }, board.tasks[0].id);
  await expect(page.getByRole("button", { name: "准备新运行" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "复制任务" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "删除任务" })).toHaveCount(0);
});
test("manually closing a completed task unlocks its workspace", async ({ page }) => {
  const board = boardFixture();
  const task = board.tasks[0];
  task.status = "completed";
  task.allowedActions = ["close"];
  board.tasks = [task];
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/actions")) {
      expect(route.request().postDataJSON()).toEqual({
        action: "close", expectedRevision: task.revision, reason: "已核对结果",
      });
      task.closedAt = "2026-12-07T05:00:00Z";
      task.allowedActions = [];
      return route.fulfill({ json: { id: task.id, closed: true } });
    }
    return route.fulfill({ json: path.endsWith("/session")
      ? { ...session, capabilities: [...session.capabilities, "task.manage"] }
      : path.endsWith("/workbench") ? board : [] });
  });
  const title = page.getByRole("heading", { name: board.workspaces[0].name, exact: true });
  const card = page.locator(".wcd-card").filter({ has: title });
  const edit = card.getByRole("button", { name: /编辑|配置/ });
  await page.goto("/#workspaces");
  await expect(edit).toBeDisabled();
  await page.goto(`/#task/${task.id}`);
  await page.getByRole("button", { name: "关闭任务", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "关闭任务" });
  await dialog.getByLabel("关闭说明（选填）").fill("已核对结果");
  await dialog.getByRole("button", { name: "确认关闭" }).click();
  await expect(page.locator(".ad-execution").getByText("已关闭", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "编辑任务" })).toBeDisabled();
  await expect(page.getByLabel("发送给 Breela", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "工作空间", exact: true }).click();
  await expect(edit).toBeEnabled();
});

test("task detail and statistics use the task's own products and projects", async ({ page }) => {
  const board = boardFixture();
  board.tasks[0].products = ["门诊收费", "移动支付"];
  board.tasks[0].projects = ["二期试点"];
  board.tasks[1].products = ["住院收费"];
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.endsWith("/session") ? session : path.endsWith("/workbench") ? board : [] });
  });
  await page.goto(`/#task/${board.tasks[0].id}`);
  await expect(page.getByText("产品 · 门诊收费、移动支付", { exact: true })).toBeVisible();
  await expect(page.getByText("项目 · 二期试点", { exact: true })).toBeVisible();
  await page.goto("/#analytics");
  const search = page.getByRole("searchbox", { name: "搜索统计任务" });
  const total = page.locator(".ad-metrics > div").first().locator("strong");
  await expect(total).toHaveText("2");
  await search.fill("二期");
  await expect(total).toHaveText("1");
  await search.fill("收费");
  await expect(total).toHaveText("2");
});

test("unavailable API cannot authenticate or create tasks", async ({
  page,
}) => {
  await page.route("**/api/**", (r) =>
    r.fulfill({ status: 503, json: { message: "服务未启动" } }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "登录", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".ad-task-list")).toHaveCount(0);
});

test("HTML fallback is not treated as a successful API response", async ({
  page,
}) => {
  await page.route("**/api/**", (r) =>
    r.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<html>frontend</html>",
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("后端接口未接通");
  await expect(
    page.getByRole("button", { name: "登录", exact: true }),
  ).toBeDisabled();
});
test("credentials go to the API, failed login never creates a browser session", async ({
  page,
}) => {
  let sent: unknown;
  await page.route("**/api/v1/session", (route) => {
    if (route.request().method() === "POST") {
      sent = route.request().postDataJSON();
      return route.fulfill({
        status: 401,
        json: { message: "账号或密码错误" },
      });
    }
    return route.fulfill({ json: { authenticated: false, capabilities: [] } });
  });
  await page.goto("/");
  await page.getByLabel("用户名").fill("test-user");
  await page.getByLabel("密码", { exact: true }).fill("not-a-real-password");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("账号或密码错误");
  expect(sent).toEqual({
    username: "test-user",
    password: "not-a-real-password",
    role: "tester",
  });
  expect(
    await page.evaluate(() => sessionStorage.getItem("beivy-demo-session")),
  ).toBeNull();
  await expect(page.getByLabel("密码", { exact: true })).toHaveValue("");
});

test("sidebar aligns the logo and uses one highlight across each navigation row", async ({ page }) => {
  const board = boardFixture();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.endsWith("/session") ? session : path.endsWith("/workbench") ? board : [] });
  });
  await page.goto("/#home");
  const sidebar = page.getByRole("complementary", { name: "产品导航" });
  const workspace = sidebar.locator(".ps-workspace-heading");
  await workspace.hover();
  const workbench = await sidebar.getByRole("button", { name: "我的工作台" }).boundingBox();
  const row = await workspace.boundingBox();
  expect(row?.x).toBe(workbench?.x);
  expect(row?.width).toBe(workbench?.width);
  const icon = await workspace.locator('[data-sidebar-icon="workspaces"]').boundingBox();
  const chevron = await workspace.locator('[data-sidebar-icon="chevron"]').boundingBox();
  expect(icon!.x + icon!.width).toBeLessThan(chevron!.x);
  await expect(workspace).toHaveCSS("background-color", "rgb(242, 246, 238)");
  await workspace.getByRole("button", { name: "工作空间", exact: true }).click();
  await expect(workspace).toHaveCSS("background-color", "rgb(233, 240, 228)");
  const tool = sidebar.getByRole("button", { name: "工作流", exact: true });
  await tool.click();
  await expect(tool).toHaveCSS("background-color", "rgb(233, 240, 228)");
  const head = await sidebar.locator(".ps-topbar").boundingBox();
  const logo = await sidebar.getByRole("img", { name: "BreezePal" }).boundingBox();
  expect(logo!.x - head!.x).toBeCloseTo(head!.x + head!.width - logo!.x - logo!.width, 0);
  expect(logo!.y - head!.y).toBeGreaterThan(10);
  expect(Math.abs((logo!.y - head!.y) - (head!.y + head!.height - logo!.y - logo!.height))).toBeLessThanOrEqual(1);
  const dimensions = await sidebar.getByRole("img", { name: "BreezePal" }).evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  expect(dimensions).toEqual([2172, 724]);
});

test("workbench greeting and all Breela avatars share the local daypart", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const board = boardFixture();
  board.tasks = board.tasks.filter((task) => task.status === "pending");
  await page.route("**/api/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/conversations/global/messages") && route.request().method() === "POST") {
      return route.fulfill({ status: 502, json: { message: "模型调用失败，请检查密钥和连接。" } });
    }
    if (path.includes("/workbench/summaries/")) return route.fulfill({ body: "null", contentType: "application/json" });
    if (path.endsWith("/documents")) return route.fulfill({ json: { items: [] } });
    const catalog = {
      defaults: { general: "chat" },
      services: [{ id: "local", name: "本机", enabled: true, configured: true }],
      models: [{ id: "chat", name: "测试模型", serviceId: "local", enabled: true }],
    };
    return route.fulfill({ json: path.endsWith("/session") ? session : path.endsWith("/workbench") ? board :
      path.endsWith("/models") ? catalog : path.endsWith("/models/lifecycle") ? { models: {} } : path.endsWith("/model") ? { model: "" } : [] });
  });
  for (const [hour, daypart, greeting, taskDay, taskTime] of [
    [7, "morning", "早上好", 24, "今天"],
    [12, "noon", "中午好", 23, "昨天"],
    [15, "afternoon", "下午好", 19, "5天前"],
    [18, "evening", "晚上好", 24, "今天"],
    [2, "night", "凌晨好", 19, "5天前"],
  ] as const) {
    board.tasks[0].history = [`${new Date(2026, 11, taskDay, 6, 5).toISOString()} · 创建任务`];
    board.tasks[0].expectedDeliveryAt = "2026-12-25T17:00";
    await page.clock.setFixedTime(new Date(2026, 11, 24, hour));
    await page.goto("/#workbench");
    await page.reload();
    const workbench = page.locator(".workbench-frame");
    await expect(workbench.locator(".shared-task-deadline")).toHaveText("明天到期");
    await expect(workbench.locator(".workbench-task-open")).toHaveAttribute("title", new RegExp(taskTime + " 06:05"));
    await expect(workbench.getByRole("heading", { level: 1 })).toContainText(greeting);
    await expect(workbench.locator(".workbench-intro .agent-daypart-avatar")).toHaveAttribute("data-daypart", daypart);
    await expect(workbench.locator(".workbench-agent header .agent-daypart-avatar")).toHaveAttribute("data-daypart", daypart);
  }
  for (const path of ["/breezepal-home-logo.png", "/breezepal-agent-dayparts-transparent.png"]) {
    const alpha = await page.evaluate(async (url) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d")!;
      context.drawImage(img, 0, 0);
      return context.getImageData(0, 0, 1, 1).data[3];
    }, path);
    expect(alpha).toBe(0);
  }
  const agent = page.getByRole("complementary", { name: "Breela 对话" });
  await expect(agent.getByText("在线 · 随时为你答疑")).toBeVisible();
  await expect(page.locator(".workbench-intro")).toContainText("有 1 件重点工作");
  const opening = agent.locator(".workbench-agent-welcome");
  await expect(opening).toContainText("我是 Breela，有什么想问的随时找我。今天有 1 件重点工作");
  await expect(opening).toContainText("今天没有需要确认的报告。");
  await expect(opening).toHaveCSS("font-size", "13px");
  await expect(agent.getByRole("textbox", { name: "对话内容" })).toHaveCSS("font-size", "13px");
  const welcome = await agent.locator(".workbench-agent-welcome").boundingBox();
  const question = await agent.getByRole("button", { name: "今天先处理什么？" }).boundingBox();
  const editor = await agent.getByRole("textbox", { name: "对话内容" }).boundingBox();
  const picker = await agent.getByRole("combobox", { name: "模型" }).boundingBox();
  expect(question!.y - welcome!.y - welcome!.height).toBeLessThan(24);
  expect(picker!.y - editor!.y - editor!.height).toBeGreaterThanOrEqual(10);
  await expect(agent.getByLabel("模型", { exact: true }).locator("option:checked")).toHaveText("测试模型");
  await agent.getByRole("button", { name: "今天先处理什么？" }).click();
  await expect(agent.getByRole("textbox", { name: "对话内容" })).toHaveValue("今天先处理什么？");
  const send = agent.getByRole("button", { name: "发送消息" });
  await expect(send).toHaveCSS("background-color", "rgb(44, 112, 85)");
  await expect(send).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(agent.getByRole("combobox", { name: "模型" })).toHaveCSS("font-size", "13px");
  await send.click();
  const connection = agent.locator(".workbench-agent-connection");
  await expect(connection.getByText("掉线")).toBeVisible();
  await expect(connection.getByRole("alert")).toHaveText("模型调用失败，请检查密钥和连接。");
  await expect(agent.locator("form").getByRole("alert")).toHaveCount(0);
  await page.setViewportSize({ width: 420, height: 820 });
  const row = page.locator(".workbench-list .shared-task-row").first();
  await expect(row.locator(".shared-task-chevron")).toBeVisible();
  expect(await row.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBeTruthy();
});
