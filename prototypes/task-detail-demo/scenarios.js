const spaces = {
  HIS: "医院基础信息系统",
  CIS: "临床信息系统",
  E2E: "端到端测试",
  OPS: "质量运营",
};

const flows = {
  requirement: { name: "需求测试（标准流程）", steps: ["需求评审", "测试分析", "测试设计"] },
  regression: { name: "集成回归与发布验收", steps: ["测试分析", "测试设计", "测试执行", "测试报告"] },
  extended: { name: "跨系统发布联合验收", steps: ["需求评审", "测试分析", "测试设计", "准备测试环境", "测试执行", "缺陷复盘", "复测与核对", "测试报告"] },
  report: { name: "测试结果汇总", steps: ["测试结果整理", "编写测试报告"] },
};

const skills = ["需求评审", "测试分析", "测试设计", "测试执行", "测试报告", "测试结果整理", "编写测试报告", "工作日报", "缺陷复盘", "准备测试环境", "复测与核对"];

const attachment = (name, body) => ({ name, body });
const artifact = (name, body, delivered = false, directory = "") => ({ name, body, delivered, directory });
const event = (at, title, body, step, action = "", visibility = action ? "attention" : "process") => ({ at, title, body, step, action, visibility });
const agent = (at, body) => ({ at, body, role: "agent" });
const user = (at, body) => ({ at, body, role: "user" });
const step = (state, outputs = [], note = "") => ({ state, outputs, note });

const inputs = {
  identity: attachment("身份证识别需求.md", "# 身份证识别\n支持历史 15 位身份证号码查询。登记时核对联动规则。"),
  prototype: attachment("登记页面原型说明.md", "# 页面原型\n患者登记包含证件类型、证件号码和校验结果。"),
  rules: attachment("测试规范摘要.md", "# 测试规范\n覆盖正常输入、历史数据、异常输入和跨系统同步。"),
  logs: attachment("回归结果摘要.csv", "模块,通过,失败\n登记,12,0\n收费,6,1"),
};

const documents = {
  review: artifact("需求评审结果.md", "# 需求评审结果\n\n- 已明确支持 15 位号码查询。\n- 待确认旧号码与 18 位号码是否允许并存。"),
  analysis: artifact("测试分析.md", "# 测试分析\n\n重点覆盖证件号码校验、历史数据迁移与跨系统身份映射。"),
  risks: artifact("风险清单.md", "# 风险清单\n\n- 证件位数转换可能影响历史患者匹配。\n- 重复登记需要业务确认。"),
  cases: artifact("测试用例.csv", "编号,场景,预期\nHIS-AA000-001,查询历史15位号码,返回匹配患者\nHIS-AA000-002,输入无效号码,提示并阻止提交", true, "任务目录／交付物"),
  report: artifact("发布验收报告.md", "# 发布验收报告\n\n- 执行 28 项，全部通过。\n- 附录提供待观察的线上指标。", true, "任务目录／交付物"),
  summary: artifact("测试结果汇总.md", "# 测试结果\n\n登记 12 项通过。收费 6 项通过，1 项待核对。"),
  daily: artifact("工作日报.md", "# 工作日报\n\n- 完成 HIS 历史号码兼容评审。\n- 明日跟进跨系统字段映射。", true, "任务目录／交付物"),
};

const tasks = [
  { id: "HIS-AA000", title: "新增 15 位身份证用户的身份识别与跨系统历史档案兼容检查", status: "review", kind: "关联任务", trigger: "人工启动", flow: "requirement",
    products: "HIS、患者主索引、区域医疗协同平台、门诊登记服务、患者档案历史迁移服务", projects: "浙江省中医院、北京大学人民医院、上海华东医院、患者档案一期升级项目、门诊迁移联合验收",
    description: "根据产品需求、页面原型和测试规范，完成历史身份证号码兼容评审、测试分析和测试设计。最终交付可执行的测试用例。",
    files: [inputs.identity, inputs.prototype, inputs.rules], relations: [["后置", "CIS-AA008"], ["并行", "E2E-AA013"], ["后置", "HIS-AA003"]],
    steps: [step("completed", [documents.review]), step("review", [documents.analysis, documents.risks], "待确认旧号码与 18 位号码是否允许并存。"), step("pending")],
    timeline: [event("09:05", "需求评审 · 执行中", "已读取任务描述和 3 份附件。", 0), event("09:12", "需求评审 · 已完成", "评审结果已传给测试分析。", 0), user("09:14", "优先确认旧患者档案，涉及多个项目，请把各项目的差异也列出来。"), agent("09:15", "我会结合测试分析结果，帮你核对历史患者匹配和项目差异。"), event("09:24", "测试分析 · 待确认", "已生成测试分析和风险清单。请确认新旧证件号码能否并存。", 1, "review"), user("09:28", "如果允许并存，测试设计还要补哪些场景？"), agent("09:29", "建议增加同一患者双证件匹配、冲突提示、接口历史号码查询三组场景。可以先在右侧查看风险清单。")] },
  { id: "HIS-AA001", title: "医保结算异常费用回归", status: "pending", kind: "独立任务", trigger: "人工启动", flow: "regression", products: "HIS", projects: "医保结算升级",
    description: "回归结算失败、重复提交和退费补偿场景，输出发布验收结果。", files: [inputs.rules],
    steps: [step("pending"), step("pending"), step("pending"), step("pending")],
    timeline: [event("10:00", "任务已创建", "可以先核对资料，再开始执行。"), user("10:02", "先跑受本次变更影响的用例。"), agent("10:03", "可优先覆盖异常金额、补偿重试和重复结算。")] },
  { id: "HIS-AA003", parentId: "HIS-AA000", title: "身份识别功能交付验收", status: "pending", kind: "关联任务", trigger: "前置完成后启动", flow: "report", products: "HIS", projects: "患者档案一期升级项目",
    description: "在评审与测试设计完成后，汇总证件识别变更的验收结果。", relations: [["前置", "HIS-AA000"], ["前置", "CIS-AA008"]],
    steps: [step("pending"), step("pending")], timeline: [event("09:10", "等待前置任务", "两项前置任务完成后可以开始。", undefined, "", "attention")] },
  { id: "CIS-AA008", parentId: "HIS-AA000", title: "临床接诊历史身份证映射验证", status: "pending", kind: "关联任务", trigger: "前置完成后启动", flow: "requirement", products: "CIS、HIS", projects: "临床接诊兼容项目",
    description: "消费跨系统共享需求约定，核对接诊和患者合并规则。", relations: [["前置", "HIS-AA000"], ["后置", "HIS-AA003"], ["并行", "E2E-AA013"]],
    steps: [step("pending"), step("pending"), step("pending")], timeline: [event("09:10", "等待前置任务", "需要 HIS 身份识别评审完成。", undefined, "", "attention"), agent("09:13", "你可以提前核对接诊规则，正式执行会等待前置任务。")] },
  { id: "CIS-AA010", title: "病历归档需求澄清", status: "completed", kind: "独立任务", trigger: "人工启动", skill: "需求评审", products: "CIS、电子病历", projects: "病历归档",
    description: "梳理超时归档和补录边界，列出需要产品确认的规则。", files: [inputs.prototype],
    steps: [step("completed", [documents.review])], timeline: [user("10:16", "请按哪些问题会影响上线来排序。"), event("10:30", "需求评审 · 已完成", "结果已生成，可预览、下载或交付。", 0, "", "result"), agent("10:32", "上线前优先明确归档超时和撤回后的处理规则。")] },
  { id: "E2E-AA013", title: "跨产品就诊链路回归", status: "running", kind: "关联任务", trigger: "人工启动", flow: "extended", products: "HIS、CIS、支付网关", projects: "联合发布验收",
    description: "验证挂号、接诊、收费和退费的完整路径。", files: [inputs.rules], relations: [["并行", "HIS-AA000"], ["并行", "CIS-AA008"]],
    steps: [step("completed", [documents.review]), step("completed", [documents.analysis]), step("completed", [documents.cases]), step("completed", [], "预发环境与测试账号已就绪。"), step("running", [], "已完成 12／28 项用例。"), step("pending"), step("pending"), step("pending")],
    timeline: [event("14:01", "测试分析 · 已完成", "确认 4 条关键路径。", 1), event("14:12", "测试设计 · 已完成", "已生成用例表，交由测试执行使用。", 2), event("14:18", "测试执行 · 执行中", "已完成 12／28 项用例。", 4), user("14:20", "收费和退费也在本轮回归里吗？"), agent("14:21", "都在本轮范围内。当前仍在执行，完成后可以在步骤下查看测试报告。")] },
  { id: "E2E-AA014", title: "支付接口发布前巡检", status: "paused", kind: "独立任务", trigger: "一次性预约 · 16:00", flow: "regression", products: "支付网关", projects: "接口稳定性专项",
    description: "按发布窗口提前执行支付接口巡检。", files: [inputs.rules],
    steps: [step("completed", [documents.analysis]), step("pending", [], "恢复后从测试设计继续。"), step("pending"), step("pending")],
    timeline: [event("16:00", "预约启动", "按计划开始运行。", 0), event("16:08", "测试分析 · 已完成", "关键接口已明确。", 0), event("16:10", "测试设计 · 已暂停", "可从当前步骤恢复。", 1, "resume")] },
  { id: "E2E-AA015", title: "收费回归缺陷复盘", status: "failed", kind: "独立任务", trigger: "人工启动", skill: "缺陷复盘", products: "HIS、支付网关", projects: "收费回归",
    description: "结合回归日志复盘收费失败的原因。", files: [inputs.logs],
    steps: [step("failed", [], "模型服务连接超时，复盘结果尚未生成。")],
    timeline: [event("15:12", "缺陷复盘 · 失败", "模型服务连接超时，复盘结果尚未生成。", 0, "", "attention"), user("15:13", "可以从缺陷复盘这一步重试吗？"), agent("15:14", "可以。恢复模型连接后，从缺陷复盘这一步重新执行。")] },
  { id: "OPS-AA005", title: "每日质量团队工作日报", status: "pending", kind: "独立任务", trigger: "周期 · 工作日 17:00", skill: "工作日报", products: "HIS、CIS", projects: "质量日常运营",
    nextRun: "等待下一工作日 17:00", description: "汇总当日执行进展、风险与明日计划，每次结果单独保存。",
    steps: [step("pending")], cycles: ["12-19 17:00 · 已关闭", "12-18 17:00 · 已关闭", "12-17 17:00 · 已关闭"],
    timeline: [event("17:05", "上一周期已关闭", "日报已交付。下次将在下一工作日 17:00 开始。", 0, "", "result")] },
  { id: "OPS-AA006", outcome: "completed", title: "门诊发布验收报告归档", status: "closed", kind: "独立任务", trigger: "人工启动", flow: "report", products: "HIS", projects: "门诊上线验收",
    description: "汇总发布验收过程和最终结论，形成归档报告。", files: [inputs.logs],
    steps: [step("completed", [documents.summary]), step("completed", [documents.report])],
    timeline: [event("11:35", "编写测试报告 · 已完成", "发布验收报告已生成。", 1, "", "result"), user("11:40", "报告内容已确认，保留报告和运行记录。"), event("11:41", "任务已关闭", "仍可查看结果或复制为新任务。", undefined, "", "result")] },
];


tasks.push(
  { id: "HIS-AA004", title: "身份识别上线验收主任务", status: "completed", kind: "关联任务", trigger: "人工启动", skill: "编写测试报告",
    description: "汇总身份识别上线前的样本复核和日志结论，形成上线验收报告。",
    relations: [["后置", "CIS-AA011"], ["并行", "E2E-AA016"]],
    steps: [step("completed", [documents.report])],
    timeline: [event("11:35", "主任务 · 已完成", "验收报告已保存，可在执行流程中查看。", 0, "", "result")] },
  { id: "CIS-AA011", parentId: "HIS-AA004", title: "门诊样本复核", status: "completed", kind: "关联任务", trigger: "人工启动", skill: "测试分析",
    description: "完成样本复核，结果已准备好，可以人工关闭。",
    relations: [["前置", "HIS-AA004"]],
    steps: [step("completed", [documents.analysis])], timeline: [] },
  { id: "E2E-AA016", parentId: "HIS-AA004", title: "支付网关日志复盘", status: "failed", kind: "关联任务", trigger: "人工启动", skill: "缺陷复盘",
    description: "模型连接失败。可以重新执行，也可以说明原因后人工关闭。",
    relations: [["并行", "HIS-AA004"]],
    steps: [step("failed", [], "模型服务连接失败。")],
    timeline: [event("11:22", "缺陷复盘 · 失败", "模型连接失败。", 0, "", "attention")] },
  { id: "HIS-AA005", title: "临床原型资料补充", status: "review", reviewKind: "materials", kind: "独立任务", trigger: "人工启动", flow: "requirement",
    description: "执行前发现缺少必要的页面原型。补齐后从当前步骤继续。",
    steps: [step("review", [], "缺少页面原型。"), step("pending"), step("pending")],
    timeline: [event("10:20", "需求评审 · 待确认", "请补充页面原型。", 0, "review")] },
  { id: "HIS-AA006", title: "退费规则整理", status: "completed", kind: "关联任务", trigger: "人工启动", skill: "需求评审",
    description: "从这项任务发起重跑，可以检查后置任务的安全暂停和接力。",
    steps: [step("completed", [documents.review])], timeline: [], relations: [["后置", "CIS-AA012"]] },
  { id: "CIS-AA012", title: "退费兼容回归", status: "running", kind: "关联任务", trigger: "前置完成后启动", skill: "测试分析",
    description: "正在使用前置任务的退费规则，完成后会放行后置任务。",
    steps: [step("running", [], "正在分析退费兼容场景。")], timeline: [],
    relations: [["前置", "HIS-AA006"], ["后置", "E2E-AA017"]] },
  { id: "E2E-AA017", title: "退费发布结论复核", status: "completed", kind: "关联任务", trigger: "前置完成后启动", skill: "测试报告",
    description: "复核已结束。前置链重跑时，旧结果转入历史并重新等待前置。",
    steps: [step("completed", [documents.report])], timeline: [], relations: [["前置", "CIS-AA012"]] },
);
