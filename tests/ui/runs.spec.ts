import { test, expect } from "../../src/frontend/node_modules/@playwright/test";

test("offline browser to real Worker: frozen run, review, artifacts and durable notices", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 850 });
  await page.goto("/");
  await page.getByLabel("显示名称", { exact: true }).fill("运行验收员");
  await page.getByLabel("用户名", { exact: true }).fill("m04@example.com");
  await page.getByLabel("密码", { exact: true }).fill("Secure-Password-123!");
  await page
    .getByLabel("确认密码", { exact: true })
    .fill("Secure-Password-123!");
  await page
    .getByLabel("初始化码", { exact: true })
    .fill("browser-test-initialization");
  await page.getByRole("button", { name: "创建账户", exact: true }).click();
  await page.getByRole("button", { name: "我已保存，返回登录" }).click();
  await page.getByLabel("用户名", { exact: true }).fill("m04@example.com");
  await page.getByLabel("密码", { exact: true }).fill("Secure-Password-123!");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page).toHaveURL(/#workbench$/);
  const { csrfToken } = await (await page.request.get("/api/v1/session")).json();
  const headers = { "X-CSRF-Token": csrfToken, Origin: new URL(page.url()).origin };
  const models = await (await page.request.get("/api/v1/models")).json();
  models.services = [{ id: "offline", name: "离线验收", protocol: "ollama",
    endpoint: "http://127.0.0.1:11434", auth: "none", enabled: true, selfCert: false }];
  models.models = [{ id: "offline-model", serviceId: "offline", identifier: "offline-model",
    name: "离线模型", enabled: true, capabilities: ["text", "structured"], orientation: "均衡", currency: "CNY" }];
  models.defaults.general = "offline-model";
  const configured = await page.request.put("/api/v1/models", { headers, data: models });
  expect(configured.ok(), await configured.text()).toBeTruthy();
  const space = await page.request.post("/api/v1/workspaces", {
    headers, data: { shortName: "PAY", name: "支付产品" },
  });
  expect(space.ok(), await space.text()).toBeTruthy();
  const { id: workspace } = await space.json();
  const created = await page.request.post("/api/v1/tasks", {
    headers: { ...headers, "Idempotency-Key": "browser-running-task" },
    multipart: { title: "支付离线运行验收", workspace, workflow: "m6_test_analysis",
      description: "支付成功更新订单状态", products: '["支付"]', projects: '["支付改版"]' },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { id: task } = await created.json();
  await page.goto("/#home");
  await expect(page.getByRole("heading", { name: "任务中心", exact: true })).toBeVisible();
  await expect(page.locator(".task-detail-title")).toHaveCount(0);
  const overview = page.getByRole("region", { name: "待处理任务" });
  await expect(page.getByRole("region", { name: "计划任务" })).toBeVisible();
  const heading = page.locator(".task-detail-title");
  const stages = page.getByRole("group", { name: "状态筛选" });
  await stages.getByRole("button", { name: /^执行中/ }).click();
  await expect(overview.getByRole("button", { name: /支付离线运行验收/ })).toHaveCount(0);
  await stages.getByRole("button", { name: /^待执行/ }).click();
  await overview.getByRole("button", { name: /支付离线运行验收/ }).click();
  await expect(page).toHaveURL(new RegExp("#task/" + task + "$"));
  await expect(heading.getByRole("heading")).toContainText("支付离线运行验收");
  await expect(heading).toContainText("PAY-AA000");
  const taskList = page.getByRole("navigation", { name: "任务列表" });
  const execution = page.getByRole("complementary", { name: "执行面板" });
  await taskList.getByRole("button", { name: "收起任务列表" }).click();
  await expect(taskList.getByRole("button", { name: "展开任务列表" })).toBeVisible();
  await taskList.getByRole("button", { name: "展开任务列表" }).click();
  await expect(taskList.getByRole("button", { name: /支付离线运行验收/ })).toHaveAttribute("aria-current", "page");
  const widths = await Promise.all([taskList, heading, execution].map((area) => area.boundingBox()));
  expect(widths.every(Boolean)).toBeTruthy();
  expect(widths[0]!.x + widths[0]!.width).toBeLessThanOrEqual(widths[1]!.x);
  expect(widths[1]!.x + widths[1]!.width).toBeLessThanOrEqual(widths[2]!.x + 1);
  await expect(page.locator(".detail-intro img")).toHaveAttribute("src", /breezepal-agent/);
  await taskList.getByRole("button", { name: "返回任务中心" }).click();
  await expect(page).toHaveURL(/#home$/);
  await overview.getByRole("button", { name: /支付离线运行验收/ }).click();
  const title = heading.getByRole("button", { name: /PAY-AA000.*支付离线运行验收/ });
  await title.click();
  await expect(title).toHaveAttribute("aria-expanded", "true");
  const scope = heading.getByRole("button", { name: "详细信息" });
  await scope.click();
  await expect(scope).toHaveAttribute("aria-expanded", "true");
  await expect(heading).toContainText("支付改版");
  await expect(heading.getByRole("button", { name: "复制任务" })).toBeVisible();
  await execution.getByRole("button", { name: "收起执行面板" }).click();
  await expect(execution).toBeHidden();
  await expect(taskList).toBeVisible();
  await heading.getByRole("button", { name: "打开执行面板" }).click();
  await expect(execution).toBeVisible();
  await expect(page.getByText(/步骤 1 · 需求理解/)).toBeVisible();
  const panel = page.locator(".run-panel");
  await panel.getByRole("button", { name: "准备新运行" }).click();
  await expect(
    panel.getByRole("heading", { name: "启动前检查" }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "确认并开始运行" }).click();
  const notice = page.getByRole("region", { name: "执行提示" });
  await expect(notice).toContainText("待确认 · 步骤结果");
  await expect(notice).toHaveCount(1);
  await expect(panel.getByRole("button", { name: "确认通过并继续" })).toHaveCount(0);
  await expect(panel.getByText("执行记录")).toBeVisible();
  const prompt = page.getByRole("textbox", { name: "发送给 Breela" });
  await prompt.fill("这一步为什么停下了？");
  await page.getByRole("button", { name: "发送消息", exact: true }).click();
  await expect(page.getByText("需求理解结果需要确认。", { exact: true })).toBeVisible();
  const bubble = page.locator(".task-user-bubble").filter({ hasText: "这一步为什么停下了？" });
  await expect(bubble).toBeVisible();
  await expect(bubble.locator("img")).toHaveCount(0);
  await expect(notice.getByRole("button", { name: "确认通过并继续" })).toBeVisible();
  await expect(page.getByLabel("任务状态通知")).toContainText(
    "支付离线运行验收",
  );
  await page.reload();
  await expect(notice).toContainText("待确认 · 步骤结果");
  await notice.getByRole("button", { name: "确认通过并继续" }).click();
  await expect(panel).toContainText("已处理 1／2 步");
  await expect(
    notice.getByRole("button", { name: "确认通过并继续" }),
  ).toBeEnabled();
  await notice.getByRole("button", { name: "确认通过并继续" }).click();
  await expect(panel).toContainText("已处理 2／2 步");
  await expect(panel.getByRole("button", { name: "停止运行" })).toHaveCount(0);
  await expect(page.getByLabel("任务状态通知")).toContainText("已完成");
  await expect(panel.locator(".detail-step > div > strong")).toHaveText(["步骤 1 · 需求理解", "步骤 2 · 测试分析"]);
  await expect(panel.getByRole("link", { name: /下载/ })).toHaveCount(2);
  await panel.getByRole("button", { name: "预览", exact: true }).first().click();
  await expect(page.getByRole("dialog").locator("pre")).toBeVisible();
  await page.getByRole("button", { name: "关闭弹窗" }).click();
  const download = page.waitForEvent("download");
  await panel.getByRole("link", { name: /下载 requirement_understanding/ }).click();
  expect((await download).suggestedFilename()).toBe("requirement_understand.md");
  await page.setViewportSize({ width: 600, height: 800 });
  const tabs = page.getByRole("group", { name: "任务视图" });
  await tabs.getByRole("button", { name: "执行面板" }).click();
  await expect(panel).toBeVisible();
  await tabs.getByRole("button", { name: "任务详情" }).click();
  await expect(panel).toBeHidden();
  await expect(heading).toBeVisible();
  await tabs.getByRole("button", { name: "任务列表" }).click();
  await expect(taskList).toBeVisible();
  await taskList.getByRole("button", { name: /支付离线运行验收/ }).click();
  await expect(heading).toBeVisible();
});
