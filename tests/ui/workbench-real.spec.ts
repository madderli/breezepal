import { test, expect } from "../../src/frontend/node_modules/@playwright/test";

test("formal workbench shows real tasks and workspace filters", async ({
  page,
}) => {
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
  await navigation
    .getByRole("button", { name: "我的工作台", exact: true })
    .click();
  const workbench = page.locator(".workbench-layout");
  await expect(
    workbench.getByRole("heading", { level: 1, name: /好，工作台验收/ }),
  ).toBeVisible();
  await expect(
    workbench.getByRole("heading", { name: "我的工作台", exact: true }),
  ).toHaveCount(0);
  for (const name of [/急需处理/, /正在进行/, /今日待办/]) {
    await expect(workbench.getByRole("region", { name })).toBeVisible();
  }
  await expect(
    workbench.getByRole("region", { name: "当日报告" }),
  ).toContainText("今天暂无报告");
  await expect(workbench.getByRole("complementary")).toHaveCount(0);
  await workbench.getByRole("button", { name: "创建工作空间" }).click();
  const form = page.getByRole("dialog");
  await expect(form.getByText(/默认工作空间/)).toHaveCount(0);
  await form.getByLabel("工作空间简称", { exact: true }).fill("QA");
  await form.getByLabel("工作空间名称", { exact: true }).fill("工作台测试空间");
  await form.getByRole("button", { name: /创建工作空间/ }).click();
  const filter = workbench.getByRole("combobox", { name: "工作空间筛选" });
  await filter.selectOption({ label: "QA · 工作台测试空间" });
  await workbench
    .getByRole("button", { name: "新建任务", exact: true })
    .click();
  await form.getByLabel("任务名称", { exact: true }).fill("工作台创建的任务");
  await form.getByLabel("目标版本", { exact: true }).fill("1.0");
  await form.getByLabel("需求与工作目标").fill("验证工作台的真实任务创建");
  await form.getByRole("button", { name: "创建任务", exact: true }).click();
  await navigation
    .getByRole("button", { name: "我的工作台", exact: true })
    .click();
  await expect(
    workbench.getByRole("region", { name: /今日待办/ }),
  ).toContainText("工作台创建的任务");
  const board = await (await page.request.get("/api/v1/workbench")).json();
  expect(board).not.toHaveProperty("defaultWorkspace");
  const task = board.tasks.find(
    (item: { title: string }) => item.title === "工作台创建的任务",
  );
  await page.route("**/api/v1/documents?output=test_report", (route) =>
    route.fulfill({
      json: {
        items: [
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
  await reports.getByRole("button", { name: "查看报告" }).click();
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
    text: "本周工作小结已整理。",
  };
  await page.route("**/api/v1/conversations/global/messages", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    expect(route.request().postDataJSON().text).toContain("整理今天工作小结");
    return route.fulfill({ json: summaryReply });
  });
  await expect(summary.getByRole("button", { name: "打开 Agent" })).toHaveCount(
    0,
  );
  await summary.getByRole("button", { name: "生成小结", exact: true }).click();
  await expect(summary).toContainText(summaryReply.text);
  await expect(workbench.getByRole("complementary")).toHaveCount(0);
  await workbench
    .getByRole("button", { name: "和 Breela 对话", exact: true })
    .click();
  await expect(
    workbench.getByRole("complementary", { name: "Breela 对话" }),
  ).toBeVisible();
  await expect(
    workbench.getByRole("button", { name: "发送消息" }),
  ).toBeDisabled();
  const center = workbench.locator(".workbench-content");
  const agent = workbench.getByRole("complementary", { name: "Breela 对话" });
  const initialAgent = await agent.boundingBox();
  await center.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect
    .poll(() => center.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  expect(await agent.boundingBox()).toEqual(initialAgent);
  await expect(
    workbench.getByRole("region", { name: "工作小结" }),
  ).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(1440);
  await workbench.getByRole("button", { name: "进入任务中心" }).click();
  await expect(page.locator(".task-home-top")).toBeVisible();
});
