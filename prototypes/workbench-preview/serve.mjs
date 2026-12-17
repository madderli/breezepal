// Local, read-only design preview. This module is outside the product build.
import { createServer } from "../../src/frontend/node_modules/vite/dist/node/index.js";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../src/frontend/", import.meta.url));
const now = new Date();
const date = now.toISOString();
const workspaces = [
  { id: "HIS", shortName: "HIS", name: "医院信息系统" },
  { id: "CIS", shortName: "CIS", name: "临床信息系统" },
].map((space) => ({
  ...space,
  paused: false,
  revision: "preview",
  color: "teal",
  knowledge: "",
  subtitle: "",
}));
const flowSteps = [
  { id: "review", name: "需求评审", skill: "requirement_understand" },
  { id: "analysis", name: "测试分析", skill: "test_analysis" },
  { id: "report", name: "测试报告", skill: "test_report" },
];
const examples = [
  ["HIS", "门诊退费需求评审", "review", 2],
  ["CIS", "医嘱退回异常场景", "failed", 1],
  ["HIS", "住院结算回归", "running", 1],
  ["CIS", "护理记录审核", "pending", 0],
  ["HIS", "预约挂号兼容性检查", "paused", 1],
  ["CIS", "出院带药验证", "completed", 2],
];
const tasks = examples.map(([workspace, title, status, step], index) => {
  const id = `TASK-PREVIEW-${index + 1}`;
  const runId = status === "pending" ? undefined : `preview-run-${index + 1}`;
  return {
    id,
    workspace,
    title,
    status,
    runId,
    workflow: "standard",
    group: id,
    main: true,
    revision: "preview",
    createdAt: date,
    history: [],
    allowedActions: [],
    description: "用于查看工作台布局的示例任务。",
    version: "1.0",
    environment: "",
    locale: "zh-CN",
    ...(status === "completed" ? { closedAt: date } : {}),
    steps: flowSteps.map((item, position) => ({
      ...item,
      status:
        status === "completed" || position < step
          ? "completed"
          : position === step
            ? status
            : "pending",
      detail: "",
      review: true,
    })),
    runs: runId
      ? [
          {
            id: runId,
            status,
            startedAt: date,
            ...(status === "completed" ? { finishedAt: date } : {}),
          },
        ]
      : [],
  };
});
const reports = [tasks[0], tasks[5]].map((task, index) => ({
  ref: {
    id: `preview-report-${index + 1}`,
    revision: 1,
    sha256: "a".repeat(64),
  },
  origin: { task: task.id, run: task.runId },
  policy: {
    id: "test_report",
    filename: index === 0 ? "门诊退费测试报告.md" : "出院带药验证报告.md",
  },
  revisionCreatedAt: date,
  confirmed_by: index === 0 ? null : "preview",
  lifecycle: "draft",
}));
const session = {
  authenticated: true,
  role: "tester",
  roleName: "测试工程师",
  csrfToken: "preview-only",
  user: { id: "preview", name: "林晓" },
  capabilities: [
    "workbench.read",
    "task.read",
    "task.create",
    "workspace.write",
    "documents.manage",
    "chat",
  ],
};
const reportText =
  "# 测试报告示例\n\n- 已完成主要路径验证。\n- 手工复核两项边界场景。\n";
const contentFor = (pathname) => {
  if (pathname === "/api/v1/session") return session;
  if (pathname === "/api/v1/workbench")
    return {
      workspaces,
      tasks,
      workflows: [{ id: "standard", name: "标准需求测试", steps: flowSteps }],
      models: [],
    };
  if (pathname === "/api/v1/documents") return { items: reports };
  if (pathname.endsWith("/messages")) return [];
  if (pathname.endsWith("/model")) return { model: "" };
  if (pathname === "/api/v1/models")
    return {
      services: [],
      models: [],
      defaults: {},
      tiers: {},
      backups: {},
      failover: { triggers: [] },
    };
  if (pathname === "/api/v1/models/lifecycle") return { models: {} };
  if (pathname === "/api/v1/notifications") return [];
  if (pathname.endsWith("/knowledge-sources")) return { items: [] };
  if (/^\/api\/v1\/documents\/preview-report-[12]\/text$/.test(pathname))
    return { content: reportText };
  return undefined;
};

const server = await createServer({
  root,
  server: { host: "127.0.0.1", port: 4176, strictPort: true },
  plugins: [
    {
      name: "local-workbench-preview",
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          const { pathname } = new URL(req.url, "http://127.0.0.1");
          if (pathname !== "/api" && !pathname.startsWith("/api/"))
            return next();
          if (
            req.method === "GET" &&
            /^\/api\/v1\/documents\/preview-report-[12]\/content$/.test(
              pathname,
            )
          ) {
            res.writeHead(200, {
              "Content-Type": "text/markdown; charset=utf-8",
              "Content-Disposition": 'attachment; filename="preview-report.md"',
            });
            return res.end(reportText);
          }
          const response =
            req.method === "GET" ? contentFor(pathname) : undefined;
          const status =
            response !== undefined ? 200 : req.method === "GET" ? 404 : 403;
          res.writeHead(status, {
            "Content-Type": "application/json; charset=utf-8",
          });
          res.end(
            JSON.stringify(response ?? { message: "工作台示例仅供预览。" }),
          );
        });
      },
      transformIndexHtml() {
        return [
          {
            tag: "div",
            attrs: {
              style:
                "position:fixed;right:14px;bottom:10px;z-index:11;padding:4px 9px;border-radius:6px;background:#edf3e8;color:#526455;font:12px sans-serif;pointer-events:none",
            },
            children: "示例数据 · 隔离预览",
            injectTo: "body",
          },
        ];
      },
    },
  ],
});
await server.listen();
server.printUrls();
